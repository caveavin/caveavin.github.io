// Synchronization against an in-memory fake GitHub: no network access.
import * as cave from './cave.js';
import { fingerprint } from '../app/js/album.js';
import { branches, download, isRepo, publish, synchronize, synchronizePhotos } from '../app/js/sync.js';
import { equal, rejects, test } from './harness.js';

const config = { repo: 'exemple/cave-data', token: 'fake-token' };
const wine = { name: 'Château Été', color: 'rouge' };
const reply = (status, body = {}, headers = {}) => ({ ok: status < 300, status, headers: new Headers(headers), json: async () => body });
const cellarWith = (n) => { const c = cave.createCellar(1, 8); cave.addBottles(c, wine, n); return c; };

function fakeGitHub({ isPrivate = true, putStatus = null, repoStatus = 200 } = {}) {
  const hub = { file: null, copies: {}, copyStatus: 200, sha: 0, puts: 0, beforePut: null, headers: [] };
  hub.request = async (url, options) => {
    hub.headers.push([new URL(url).origin, options.headers.Authorization]);
    if (!url.includes('/contents/')) return reply(repoStatus, { private: isPrivate });
    const copy = url.match(/cave-v\d+\.json$/)?.[0];
    if (copy && options.method !== 'PUT') return hub.copies[copy] ? reply(200, { content: hub.copies[copy] }) : reply(404);
    if (copy) {
      if (hub.copies[copy]) return reply(422);
      if (hub.copyStatus < 300) hub.copies[copy] = JSON.parse(options.body).content;
      return reply(hub.copyStatus);
    }
    if (options.method !== 'PUT') return hub.file ? reply(200, { content: hub.file, sha: String(hub.sha) }) : reply(404);
    await hub.beforePut?.();
    if (putStatus) return reply(putStatus);
    const body = JSON.parse(options.body);
    if (hub.file && !body.sha) return reply(422);
    if (hub.file && body.sha !== String(hub.sha)) return reply(409);
    hub.file = body.content.replace(/.{60}/g, '$&\n'); // GitHub wraps base64 into lines
    hub.sha++;
    hub.puts++;
    return reply(200);
  };
  return hub;
}

await test('first upload, then download on a second device', async () => {
  const hub = fakeGitHub();
  await synchronize(cellarWith(2), config, hub.request);
  const other = await synchronize(cave.createCellar(1, 8), config, hub.request);
  equal(cave.stock(other).map((b) => b.name), ['Château Été', 'Château Été']);
  equal(hub.puts, 1);
});
await test('nothing to send: no needless commit', async () => {
  const hub = fakeGitHub();
  const state = await synchronize(cellarWith(1), config, hub.request);
  await synchronize(state, config, hub.request);
  equal(hub.puts, 1);
});
await test('concurrent write: read again, merge and retry', async () => {
  for (const initial of [0, 1]) {
    const hub = fakeGitHub();
    if (initial) await synchronize(cellarWith(1), config, hub.request);
    hub.beforePut = async () => { hub.beforePut = null; await synchronize(cellarWith(1), config, hub.request); };
    const state = await synchronize(cellarWith(1), config, hub.request);
    equal(cave.stock(state).length, 2 + initial);
  }
});
await test('public repository rejected, nothing is sent', async () => {
  const hub = fakeGitHub({ isPrivate: false });
  await rejects(synchronize(cellarWith(1), config, hub.request), 'publicRepo');
  equal(hub.puts, 0);
});
await test('unreadable or newer remote file: never overwritten', async () => {
  for (const [content, code] of [['not json', 'unreadableShared'], [`{"version":${cave.FORMAT + 1},"shelves":[],"bottles":[]}`, 'newerShared']]) {
    const hub = fakeGitHub();
    hub.file = btoa(content);
    await rejects(synchronize(cellarWith(1), config, hub.request), code);
    equal(hub.puts, 0);
  }
});
await test('precise error codes on rejection or network failure', async () => {
  const run = (options) => synchronize(cellarWith(1), config, fakeGitHub(options).request);
  await rejects(run({ repoStatus: 401 }), 'token');
  await rejects(run({ repoStatus: 404 }), 'noRepo');
  await rejects(run({ putStatus: 403 }), 'readOnly');
  await rejects(run({ putStatus: 409 }), 'busy');
  await rejects(synchronize(cellarWith(1), config, async () => { throw new TypeError(); }), 'unreachable');
});
await test('the token only goes to api.github.com', async () => {
  const hub = fakeGitHub();
  await synchronize(cellarWith(1), config, hub.request);
  equal([...new Set(hub.headers.map(String))], ['https://api.github.com,Bearer fake-token']);
  equal(['a/b', 'a/..', 'a/b/c', '../b', 'a/b?x'].map(isRepo), [true, false, false, false, false]);
});

await test('section added by a newer app: never erased', async () => {
  const hub = fakeGitHub();
  hub.file = btoa(JSON.stringify({ ...cave.createCellar(1, 8), achats: [{ id: 'a1' }] }));
  equal((await synchronize(cellarWith(1), config, hub.request)).achats, [{ id: 'a1' }]);
  equal([hub.puts, JSON.parse(atob(hub.file)).achats], [1, [{ id: 'a1' }]]);
});
await test('migration: untouched copy of the old format, only once, before the upload', async () => {
  // Simulates a future app whose format is one step ahead.
  const next = cave.FORMAT + 1;
  const parse = (text) => { const d = JSON.parse(text); return d.version === next ? d : { ...cave.parseBackup(text), version: next }; };
  const name = `cave-v${cave.FORMAT}.json`;
  const start = async () => {
    const hub = fakeGitHub();
    await synchronize(cellarWith(1), config, hub.request);
    return [hub, hub.file.replace(/\s/g, ''), { ...cellarWith(1), version: next }];
  };
  const [hub, before, state] = await start();
  const converted = await synchronize(state, config, hub.request, parse);
  equal([hub.copies[name] === before, JSON.parse(atob(hub.file)).version, cave.stock(converted).length], [true, next, 2]);
  await synchronize({ ...cave.merge(converted, cellarWith(1)) }, config, hub.request, parse);
  equal([Object.keys(hub.copies), hub.copies[name] === before], [[name], true]);

  const [refused, original, other] = await start();
  refused.copyStatus = 403;
  await rejects(synchronize(other, config, refused.request, parse), 'readOnly');
  equal(refused.file.replace(/\s/g, ''), original);
});

// Answers some requests differently: "answer" returns a status, or nothing to let the request through.
const intercept = (hub, answer) => async (url, options) => {
  const status = answer(url, options.method ?? 'GET');
  return status ? reply(status) : hub.request(url, options);
};

await test('wrong repository name: no request at all', async () => {
  const hub = fakeGitHub();
  await rejects(synchronize(cellarWith(1), { ...config, repo: '../x' }, hub.request), 'repoFormat');
  equal(hub.headers.length, 0);
});
await test('every GitHub error has its code, at every step', async () => {
  const codes = async (step) => {
    const seen = [];
    for (const status of [401, 403, 404, 429, 500]) {
      const request = intercept(fakeGitHub(), (url, method) => (step(url, method) ? status : 0));
      try { await synchronize(cellarWith(1), config, request); seen.push(null); } catch (error) { seen.push([error.code, ...error.details].join(' ')); }
    }
    return seen;
  };
  equal(await codes((url) => !url.includes('/contents/')), ['token', 'forbidden', 'noRepo', 'tooManyRequests', 'github 500']);
  equal(await codes((url, method) => url.includes('/contents/') && method === 'GET'), ['token', 'forbidden', null, 'tooManyRequests', 'github 500']);
  equal(await codes((url, method) => method === 'PUT'), ['token', 'readOnly', 'readOnly', 'tooManyRequests', 'github 500']);
});
await test('a limited number of requests is not a refused token', async () => {
  for (const headers of [{ 'Retry-After': '60' }, { 'X-RateLimit-Remaining': '0' }]) {
    const hub = fakeGitHub();
    await rejects(synchronize(cellarWith(1), config, async (url, options) => (options.method === 'PUT' ? reply(403, {}, headers) : hub.request(url, options))), 'tooManyRequests');
  }
  const hub = fakeGitHub();
  await rejects(synchronize(cellarWith(1), config, async (url, options) => (options.method === 'PUT' ? reply(403, {}, { 'X-RateLimit-Remaining': '4999' }) : hub.request(url, options))), 'readOnly');
});
await test('a file larger than what GitHub gives back is neither sent nor taken for a damaged one', async () => {
  const hub = fakeGitHub();
  const large = cellarWith(1);
  large.bottles[0].notes = 'x'.repeat(1_000_000);
  await rejects(synchronize(large, config, hub.request), 'sharedTooLarge');
  equal(hub.puts, 0);
  hub.file = 'x';
  await rejects(synchronize(cellarWith(1), config, async (url, options) => (url.includes('/contents/') ? reply(200, { content: '', encoding: 'none', sha: '1' }) : hub.request(url, options))), 'sharedTooLarge');
});
await test('the connection can be lost at any time, and no request waits for ever', async () => {
  const lost = { ...reply(200), json: async () => { throw new TypeError('network error'); } };
  await rejects(synchronize(cellarWith(1), config, async () => lost), 'unreachable');
  const hub = fakeGitHub();
  hub.file = 'x';
  await rejects(synchronize(cellarWith(1), config, async (url, options) => (url.includes('/contents/') ? lost : hub.request(url, options))), 'unreachable');
  const signals = [];
  await synchronize(cellarWith(1), config, async (url, options) => { signals.push(options.signal instanceof AbortSignal); return fakeGitHub().request(url, options); });
  equal(signals, [true, true, true]);
});
await test('a damaged file is named with its branch', async () => {
  const hub = fakeBranches();
  hub.files.set('cave/chalet', btoa('damaged'));
  try { await download(config, 'cave/chalet', hub.request); equal('nothing', 'an error'); } catch (error) { equal([error.code, ...error.details], ['unreadableShared', 'cave.json (cave/chalet)']); }
});
await test('a busy file is tried four times', async () => {
  for (const status of [409, 422]) {
    let tries = 0;
    const request = intercept(fakeGitHub(), (url, method) => { if (method === 'PUT') { tries++; return status; } return 0; });
    await rejects(synchronize(cellarWith(1), config, request), 'busy');
    equal(tries, 4);
  }
});
await test('migration: never sent if the copy cannot be checked, continues if the other phone made it', async () => {
  const next = cave.FORMAT + 1;
  const parse = (text) => { const d = JSON.parse(text); return d.version === next ? d : { ...cave.parseBackup(text), version: next }; };
  const name = `cave-v${cave.FORMAT}.json`;
  const run = async (answer) => {
    const hub = fakeGitHub();
    await synchronize(cellarWith(1), config, hub.request);
    const copies = [];
    const request = intercept(hub, (url, method) => { if (!url.endsWith(name)) return 0; copies.push(method); return answer(hub, method, copies.length); });
    let code = null;
    try { await synchronize({ ...cellarWith(1), version: next }, config, request, parse); } catch (error) { code = error.code; }
    return [code, copies.join(), JSON.parse(atob(hub.file)).version];
  };
  equal(await run(() => 500), ['github', 'GET', cave.FORMAT]);
  equal(await run((hub, method) => (method === 'PUT' ? 422 : 404)), ['github', 'GET,PUT,GET', cave.FORMAT]);
  // The other phone creates the copy between the check and the upload.
  equal(await run((hub, method, n) => { if (n === 2) hub.copies[name] = 'copy'; return 0; }), [null, 'GET,PUT,GET', next]);
  equal(await run((hub) => { hub.copies[name] = 'copy'; return 0; }), [null, 'GET', next]);
});

// Branches, as the GitHub API shows them.
function fakeBranches({ isPrivate = true, taken = null } = {}) {
  const hub = { files: new Map(), trees: [], commits: [], writes: 0 };
  hub.request = async (url, options) => {
    const [path, branch] = url.split('?ref=');
    const body = options.body ? JSON.parse(options.body) : null;
    if (path.includes('/git/matching-refs/')) return reply(200, [...hub.files.keys(), 'cave/Not valid'].map((b) => ({ ref: `refs/heads/${b}`, object: { sha: `commit of ${b}` } })));
    if (options.method === 'POST') hub.writes++;
    if (path.endsWith('/git/trees')) return reply(201, { sha: String(hub.trees.push(body.tree[0].content) - 1) });
    if (path.endsWith('/git/commits')) { equal(body.parents, []); return reply(201, { sha: String(hub.commits.push(body.tree) - 1) }); }
    if (path.endsWith('/git/refs')) {
      const name = body.ref.replace('refs/heads/', '');
      if (name === taken) return reply(422);
      hub.files.set(name, btoa(hub.trees[hub.commits[body.sha]]));
      return reply(201);
    }
    if (!path.includes('/contents/')) return reply(200, { private: isPrivate });
    return hub.files.has(branch) ? reply(200, { content: hub.files.get(branch), sha: '1' }) : reply(404);
  };
  return hub;
}

await test('publish: its own branch, reused by the same cellar, numbered for another one', async () => {
  const hub = fakeBranches();
  const chalet = cave.createNamedCellar('Chalet');
  equal([await publish(chalet, config, hub.request), await publish(chalet, config, hub.request), hub.files.size], ['cave/chalet', 'cave/chalet', 1]);
  equal(await publish(cave.createNamedCellar('Chalet'), config, hub.request), 'cave/chalet-2');
  equal(await branches(config, hub.request), ['cave/chalet', 'cave/chalet-2'].map((name) => ({ name, sha: `commit of ${name}` })));
  equal((await download(config, 'cave/chalet', hub.request)).cellar.id, chalet.cellar.id);
  equal(await download(config, 'cave/none', hub.request), null);
  equal(await publish(cave.createNamedCellar('Grange'), config, fakeBranches({ taken: 'cave/grange' }).request), 'cave/grange-2');
});
await test('publish: a branch that cannot be read is left alone, one from a newer app is not guessed', async () => {
  const hub = fakeBranches();
  hub.files.set('cave/chalet', btoa('damaged'));
  equal([await publish(cave.createNamedCellar('Chalet'), config, hub.request), hub.files.get('cave/chalet')], ['cave/chalet-2', btoa('damaged')]);
  hub.files.set('cave/grange', btoa(JSON.stringify({ ...cave.createNamedCellar('Grange'), version: cave.FORMAT + 1 })));
  await rejects(publish(cave.createNamedCellar('Grange'), config, hub.request), 'newerShared');
  equal(hub.files.size, 3);
});
await test('publish: nothing is written to a public repository', async () => {
  const hub = fakeBranches({ isPrivate: false });
  await rejects(publish(cave.createNamedCellar('Chalet'), config, hub.request), 'publicRepo');
  equal(hub.writes, 0);
});
await test('a cellar whose branch disappeared is not created again', async () => {
  const hub = fakeGitHub();
  await rejects(synchronize(cellarWith(1), config, hub.request, undefined, 'cave/gone'), 'noCellar');
  equal(hub.puts, 0);
});
await test('a branch that another cellar took is not merged with this one', async () => {
  // The old "Chalet" was erased on GitHub, and a new one got the same branch. Nothing of one goes to the other.
  const hub = fakeBranches();
  const [old, recent] = [cave.createNamedCellar('Chalet'), cave.createNamedCellar('Chalet')];
  const branch = await publish(recent, config, hub.request);
  cave.addBottles(old, wine);
  const written = [];
  const request = async (url, options) => { if (options.method === 'PUT') written.push(url); return hub.request(url, options); };
  await rejects(synchronize(old, config, request, undefined, branch), 'noCellar');
  cave.deleteCellar(old);
  await rejects(synchronize(old, config, request, undefined, branch), 'noCellar');
  equal(written, []);
  await synchronize(recent, config, request, undefined, branch);
});
await test('a cellar is only written to its own branch', async () => {
  const hub = fakeBranches();
  const chalet = cave.createNamedCellar('Chalet');
  const branch = await publish(chalet, config, hub.request);
  cave.addBottles(chalet, { name: 'Vin', color: 'rouge' });
  const written = [];
  const request = async (url, options) => {
    if (options.method !== 'PUT') return hub.request(url, options);
    written.push(JSON.parse(options.body).branch);
    return reply(200);
  };
  await synchronize(chalet, config, request, undefined, branch);
  equal(written, ['cave/chalet']);
});
await test('the list of the branches: only those of cellars, and a failure is reported', async () => {
  const answer = (status, refs) => async (url) => (url.endsWith(config.repo) ? reply(200, { private: true }) : reply(status, refs));
  const refs = ['cave/chalet', 'cave/a/b', 'cave/É'].map((name, i) => ({ ref: `refs/heads/${name}`, object: { sha: `s${i}` } }));
  equal(await branches(config, answer(200, refs)), [{ name: 'cave/chalet', sha: 's0' }]);
  await rejects(branches(config, answer(500, {})), 'github');
});
await test('publish: a read-only token is reported', async () => {
  const hub = fakeBranches();
  for (const refused of ['/git/trees', '/git/refs']) {
    const request = async (url, options) => (url.endsWith(refused) ? reply(403) : hub.request(url, options));
    await rejects(publish(cave.createNamedCellar('Chalet'), config, request), 'readOnly');
  }
});

// Photos: a repository with a folder, and albums in memory.
const bytesOf = (text) => new TextEncoder().encode(text).buffer;
const [PHOTO_A, PHOTO_B] = [await fingerprint(bytesOf('photo A')), await fingerprint(bytesOf('photo B'))];
function memoryAlbum(...texts) {
  const photos = new Map();
  const album = {
    photos,
    ids: async () => [...photos.keys()],
    get: async (id) => photos.get(id),
    add: async (bytes, expected) => {
      const id = await fingerprint(bytes);
      if (expected && id !== expected) return null;
      photos.set(id, bytes);
      return id;
    },
  };
  return Promise.all(texts.map((text) => album.add(bytesOf(text)))).then(() => album);
}
function photoHub(state) {
  const hub = { state, files: new Map(), log: [], status: null, isPrivate: true, onList: null };
  hub.request = async (url, { method = 'GET', body }) => {
    const path = url.split('/contents/')[1]?.split('?')[0];
    if (!path) return reply(200, { private: hub.isPrivate });
    if (path === 'cave.json') return reply(200, { content: btoa(unescape(encodeURIComponent(JSON.stringify(hub.state)))), sha: '1' });
    if (path === 'photos') {
      const list = [...hub.files.keys()].map((name) => ({ name, sha: `sha-${name}` }));
      await hub.onList?.();
      return hub.files.size ? reply(200, list) : reply(404);
    }
    const name = path.replace('photos/', '');
    if (method === 'GET') return hub.files.has(name) ? reply(200, { content: hub.files.get(name) }) : reply(404);
    hub.log.push(`${method} ${name.slice(0, 64) === PHOTO_A ? 'A' : 'B'}`);
    const status = hub.status?.();
    if (status) return reply(status);
    const sent = JSON.parse(body);
    if (method === 'PUT') {
      if (hub.files.has(name)) return reply(422);
      hub.files.set(name, sent.content);
    } else {
      equal(sent.sha, `sha-${name}`);
      hub.files.delete(name);
    }
    return reply(200);
  };
  hub.exchange = (own, album, stop) => synchronizePhotos(own, album, config, null, stop, hub.request);
  return hub;
}
function photographed(...files) {
  const state = cellarWith(1);
  files.forEach((file, i) => cave.setPhoto(state, state.wines[0].id, cave.SIDES[i], file));
  return state;
}

await test('photos: sent once, received by the other device', async () => {
  const state = photographed(PHOTO_A, PHOTO_B);
  const hub = photoHub(state);
  const [first, second] = [await memoryAlbum('photo A', 'photo B'), await memoryAlbum()];
  await hub.exchange(state, first);
  await hub.exchange(state, first);
  await hub.exchange(state, second);
  equal(hub.log, ['PUT A', 'PUT B']);
  equal([...second.photos].map(([id, bytes]) => [id, new TextDecoder().decode(bytes)]), [[PHOTO_A, 'photo A'], [PHOTO_B, 'photo B']]);
});
await test('photos: nothing is asked without any, nothing is sent to a public repository', async () => {
  let asked = 0;
  await synchronizePhotos(cellarWith(1), await memoryAlbum(), config, null, () => false, async () => { asked++; });
  equal(asked, 0);
  const hub = photoHub(photographed(PHOTO_A));
  hub.isPrivate = false;
  await rejects(hub.exchange(hub.state, await memoryAlbum('photo A')), 'publicRepo');
  equal(hub.log, []);
});
await test('photos: a deleted or replaced one is erased from the repository', async () => {
  const state = photographed(PHOTO_A);
  const hub = photoHub(state);
  const album = await memoryAlbum('photo A', 'photo B');
  await hub.exchange(state, album);
  hub.files.set('README.md', ''); // not a photo of the app: left alone
  cave.setPhoto(state, state.wines[0].id, 'front', PHOTO_B);
  await hub.exchange(state, album);
  cave.setPhoto(state, state.wines[0].id, 'front', null);
  await hub.exchange(state, album);
  equal([hub.log, [...hub.files.keys()]], [['PUT A', 'PUT B', 'DELETE A', 'DELETE B'], ['README.md']]);
});
await test('photos: one that another device has just added is never taken for a deleted one', async () => {
  const old = photographed(PHOTO_A);
  cave.setPhoto(old, old.wines[0].id, 'front', null);
  const hub = photoHub(old);
  hub.files.set(`${PHOTO_B}.jpg`, btoa('photo B'));
  // The cellar of the other device arrived after this one was synchronized.
  hub.state = structuredClone(old);
  cave.setPhoto(hub.state, old.wines[0].id, 'back', PHOTO_B);
  await hub.exchange(old, await memoryAlbum());
  equal([hub.log, hub.files.size], [[], 1]);
});
await test('photos: erased while its use comes back, it is sent again by a device that has it', async () => {
  const state = photographed(PHOTO_A);
  const hub = photoHub(state);
  await hub.exchange(state, await memoryAlbum('photo A'));
  hub.files.clear();
  await hub.exchange(state, await memoryAlbum()); // this one never had it: no failure
  await hub.exchange(state, await memoryAlbum('photo A'));
  equal([hub.log, hub.files.size], [['PUT A', 'PUT A'], 1]);
});
await test('photos: an altered file is refused', async () => {
  const hub = photoHub(photographed(PHOTO_A));
  hub.files.set(`${PHOTO_A}.jpg`, btoa('something else'));
  const album = await memoryAlbum();
  await hub.exchange(hub.state, album);
  equal(album.photos.size, 0);
});
await test('photos: a change of the cellar interrupts them, the rest follows', async () => {
  const state = photographed(PHOTO_A, PHOTO_B);
  const hub = photoHub(state);
  const album = await memoryAlbum('photo A', 'photo B');
  await hub.exchange(state, album, () => hub.log.length > 0);
  equal(hub.log, ['PUT A']);
  await hub.exchange(state, album);
  equal(hub.log, ['PUT A', 'PUT B']);
});
await test('photos: those of another cellar stay on its branch', async () => {
  const state = photographed(PHOTO_A);
  const hub = photoHub(state);
  const asked = [];
  const request = (url, options) => {
    const { method = 'GET', body } = options;
    if (url.includes('/contents/')) asked.push([method, method === 'GET' ? new URL(url).searchParams.get('ref') : JSON.parse(body).branch]);
    return hub.request(url, options);
  };
  const exchange = async (...texts) => synchronizePhotos(state, await memoryAlbum(...texts), config, 'cave/chalet', () => false, request);
  await exchange('photo A');
  await exchange();
  cave.setPhoto(state, state.wines[0].id, 'front', null);
  await exchange();
  equal(asked.map(([, branch]) => branch).every((branch) => branch === 'cave/chalet'), true);
  equal(asked.filter(([method]) => method !== 'GET').map(([method]) => method), ['PUT', 'DELETE']);
});
await test('photos: a problem while reading them is reported, and erases nothing', async () => {
  const state = photographed(PHOTO_A);
  const failing = async (part, status) => {
    const hub = photoHub(state);
    hub.files.set(`${PHOTO_A}.jpg`, btoa('photo A')).set(`${PHOTO_B}.jpg`, btoa('photo B'));
    const request = (url, options) => (url.includes('/contents/') && url.split('?')[0].endsWith(part) ? reply(status) : hub.request(url, options));
    let code = null;
    try { await synchronizePhotos(state, await memoryAlbum(), config, null, () => false, request); } catch (error) { code = error.code ?? error.message; }
    return [code, hub.log];
  };
  equal(await failing('/photos', 500), ['github', []]);
  equal(await failing(`${PHOTO_A}.jpg`, 500), ['github', []]);
  equal(await failing(`${PHOTO_A}.jpg`, 404), [null, ['DELETE B']]); // erased meanwhile: the others are still handled
  equal(await failing('/cave.json', 404), [null, []]); // without the shared cellar, nothing tells what is still used
});
await test('photos: a busy repository is tried again, a refusal is reported', async () => {
  const state = photographed(PHOTO_A);
  const hub = photoHub(state);
  const album = await memoryAlbum('photo A');
  const answers = [409, 409];
  hub.status = () => answers.shift();
  await hub.exchange(state, album);
  equal([hub.log.length, hub.files.size], [3, 1]);
  hub.files.clear();
  hub.status = () => 409;
  await rejects(hub.exchange(state, album), 'busy');
  hub.status = () => 403;
  await rejects(hub.exchange(state, album), 'readOnly');
  hub.status = null;
  await hub.exchange(state, album);
  cave.setPhoto(state, state.wines[0].id, 'front', null);
  hub.status = () => 409; // erasing can wait
  await hub.exchange(state, album);
  hub.status = () => 403;
  await rejects(hub.exchange(state, album), 'readOnly');
});
