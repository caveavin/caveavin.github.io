// Synchronization against an in-memory fake GitHub: no network access.
import * as cave from '../app/model.js';
import { isRepo, synchronize } from '../app/sync.js';
import { equal, rejects, report, test } from './harness.js';

const config = { repo: 'exemple/cave-data', token: 'jeton-fictif' };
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
  await rejects(synchronize(cellarWith(1), config, hub.request), 'public');
  equal(hub.puts, 0);
});
await test('unreadable or newer remote file: never overwritten', async () => {
  for (const [content, message] of [['pas du json', 'illisible'], [`{"version":${cave.FORMAT + 1},"shelves":[],"bottles":[]}`, 'à jour']]) {
    const hub = fakeGitHub();
    hub.file = btoa(content);
    await rejects(synchronize(cellarWith(1), config, hub.request), message);
    equal(hub.puts, 0);
  }
});
await test('clear messages on rejection or network failure', async () => {
  const run = (options) => synchronize(cellarWith(1), config, fakeGitHub(options).request);
  await rejects(run({ repoStatus: 401 }), 'Jeton refusé');
  await rejects(run({ repoStatus: 404 }), 'introuvable');
  await rejects(run({ putStatus: 403 }), 'écrire');
  await rejects(run({ putStatus: 409 }), 'en même temps');
  await rejects(synchronize(cellarWith(1), config, async () => { throw new TypeError(); }), 'injoignable');
});
await test('the token only goes to api.github.com', async () => {
  const hub = fakeGitHub();
  await synchronize(cellarWith(1), config, hub.request);
  equal([...new Set(hub.headers.map(String))], ['https://api.github.com,Bearer jeton-fictif']);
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
  await rejects(synchronize(other, config, refused.request, parse), 'écrire');
  equal(refused.file.replace(/\s/g, ''), original);
});

report('sync');
