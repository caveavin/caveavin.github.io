// Synchronisation face à un faux GitHub en mémoire : aucun accès au réseau.
import * as cave from '../model.js';
import { isRepo, synchronize } from '../sync.js';
import { equal, rejects, report, test } from './harness.js';

const config = { repo: 'exemple/cave-data', token: 'jeton-fictif' };
const wine = { name: 'Château Été', color: 'rouge' };
const cellarWith = (n) => { const c = cave.createCellar(1, 8); cave.addBottles(c, wine, n); return c; };

function fakeGitHub({ isPrivate = true, putStatus = null, repoStatus = 200 } = {}) {
  const hub = { file: null, sha: 0, puts: 0, beforePut: null, headers: [] };
  const reply = (status, body = {}) => ({ ok: status < 300, status, json: async () => body });
  hub.request = async (url, options) => {
    hub.headers.push([new URL(url).origin, options.headers.Authorization]);
    if (!url.includes('/contents/')) return reply(repoStatus, { private: isPrivate });
    if (options.method !== 'PUT') return hub.file ? reply(200, { content: hub.file, sha: String(hub.sha) }) : reply(404);
    await hub.beforePut?.();
    if (putStatus) return reply(putStatus);
    const body = JSON.parse(options.body);
    if (hub.file && !body.sha) return reply(422);
    if (hub.file && body.sha !== String(hub.sha)) return reply(409);
    hub.file = body.content.replace(/.{60}/g, '$&\n'); // GitHub coupe le base64 en lignes
    hub.sha++;
    hub.puts++;
    return reply(200);
  };
  return hub;
}

await test('premier envoi puis réception sur un second appareil', async () => {
  const hub = fakeGitHub();
  await synchronize(cellarWith(2), config, hub.request);
  const other = await synchronize(cave.createCellar(1, 8), config, hub.request);
  equal(cave.stock(other).map((b) => b.name), ['Château Été', 'Château Été']);
  equal(hub.puts, 1);
});
await test('rien à envoyer : aucun commit inutile', async () => {
  const hub = fakeGitHub();
  const state = await synchronize(cellarWith(1), config, hub.request);
  await synchronize(state, config, hub.request);
  equal(hub.puts, 1);
});
await test('écriture simultanée : relecture, fusion et nouvel essai', async () => {
  for (const initial of [0, 1]) {
    const hub = fakeGitHub();
    if (initial) await synchronize(cellarWith(1), config, hub.request);
    hub.beforePut = async () => { hub.beforePut = null; await synchronize(cellarWith(1), config, hub.request); };
    const state = await synchronize(cellarWith(1), config, hub.request);
    equal(cave.stock(state).length, 2 + initial);
  }
});
await test('dépôt public refusé, rien n’est envoyé', async () => {
  const hub = fakeGitHub({ isPrivate: false });
  await rejects(synchronize(cellarWith(1), config, hub.request), 'public');
  equal(hub.puts, 0);
});
await test('fichier distant illisible ou plus récent : jamais écrasé', async () => {
  for (const content of ['pas du json', '{"version":2,"shelves":[],"bottles":[]}']) {
    const hub = fakeGitHub();
    hub.file = btoa(content);
    await rejects(synchronize(cellarWith(1), config, hub.request), 'illisible');
    equal(hub.puts, 0);
  }
});
await test('messages clairs en cas de refus ou de coupure', async () => {
  const run = (options) => synchronize(cellarWith(1), config, fakeGitHub(options).request);
  await rejects(run({ repoStatus: 401 }), 'Jeton refusé');
  await rejects(run({ repoStatus: 404 }), 'introuvable');
  await rejects(run({ putStatus: 403 }), 'écrire');
  await rejects(run({ putStatus: 409 }), 'en même temps');
  await rejects(synchronize(cellarWith(1), config, async () => { throw new TypeError(); }), 'injoignable');
});
await test('le jeton ne part que vers api.github.com', async () => {
  const hub = fakeGitHub();
  await synchronize(cellarWith(1), config, hub.request);
  equal([...new Set(hub.headers.map(String))], ['https://api.github.com,Bearer jeton-fictif']);
  equal(['a/b', 'a/..', 'a/b/c', '../b', 'a/b?x'].map(isRepo), [true, false, false, false, false]);
});

report('sync');
