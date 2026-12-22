// Synchronization against an in-memory fake GitHub: no network access.
import * as cave from '../app/js/model.js';
import { branches, download, isRepo, publish, synchronize } from '../app/js/sync.js';
import { equal, rejects, test } from './harness.js';

const config = { repo: 'exemple/cave-data', token: 'fake-token' };
const wine = { name: 'Château Été', color: 'rouge' };
const cellarWith = (n) => { const c = cave.createCellar(1, 8); cave.addBottles(c, wine, n); return c; };

function fakeGitHub({ isPrivate = true, putStatus = null, repoStatus = 200 } = {}) {
  const hub = { file: null, copies: {}, copyStatus: 200, sha: 0, puts: 0, beforePut: null, headers: [] };
  const reply = (status, body = {}) => ({ ok: status < 300, status, json: async () => body });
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
  return status ? { ok: status < 300, status, json: async () => ({}) } : hub.request(url, options);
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
  equal(await codes((url) => !url.includes('/contents/')), ['token', 'forbidden', 'noRepo', 'forbidden', 'github 500']);
  equal(await codes((url, method) => url.includes('/contents/') && method === 'GET'), ['token', 'forbidden', null, 'forbidden', 'github 500']);
  equal(await codes((url, method) => method === 'PUT'), ['token', 'readOnly', 'readOnly', 'forbidden', 'github 500']);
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
  const reply = (status, body = {}) => ({ ok: status < 300, status, json: async () => body });
  hub.request = async (url, options) => {
    const [path, branch] = url.split('?ref=');
    const body = options.body ? JSON.parse(options.body) : null;
    if (path.includes('/git/matching-refs/')) return reply(200, [...hub.files.keys(), 'cave/Not valid'].map((b) => ({ ref: `refs/heads/${b}` })));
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
  equal(await branches(config, hub.request), ['cave/chalet', 'cave/chalet-2']);
  equal((await download(config, 'cave/chalet', hub.request)).cellar.id, chalet.cellar.id);
  equal(await download(config, 'cave/none', hub.request), null);
  equal(await publish(cave.createNamedCellar('Grange'), config, fakeBranches({ taken: 'cave/grange' }).request), 'cave/grange-2');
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
await test('a cellar is only written to its own branch', async () => {
  const hub = fakeBranches();
  const chalet = cave.createNamedCellar('Chalet');
  const branch = await publish(chalet, config, hub.request);
  cave.addBottles(chalet, { name: 'Vin', color: 'rouge' });
  const written = [];
  const request = async (url, options) => {
    if (options.method !== 'PUT') return hub.request(url, options);
    written.push(JSON.parse(options.body).branch);
    return { ok: true, status: 200, json: async () => ({}) };
  };
  await synchronize(chalet, config, request, undefined, branch);
  equal(written, ['cave/chalet']);
});
await test('publish: a read-only token is reported', async () => {
  const hub = fakeBranches();
  for (const refused of ['/git/trees', '/git/refs']) {
    const request = async (url, options) => (url.endsWith(refused) ? { ok: false, status: 403, json: async () => ({}) } : hub.request(url, options));
    await rejects(publish(cave.createNamedCellar('Chalet'), config, request), 'readOnly');
  }
});
