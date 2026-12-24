// When synchronization runs, with a fake exchange.
import { AppError } from '../app/js/errors.js';
import { addBottles, canonical, createNamedCellar, merge, slug, stock } from './cave.js';
import { createStore } from '../app/js/store.js';
import { createSyncer } from '../app/js/syncer.js';
import { equal, test } from './harness.js';

const wine = { name: 'Fictional wine', color: 'rouge' };
const config = { repo: 'example/cave-data', token: 'fake-token' };
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

function setUp(synchronize) {
  const items = new Map();
  const storage = { getItem: (k) => items.get(k) ?? null, setItem: (k, v) => items.set(k, v), removeItem: (k) => items.delete(k) };
  const store = createStore(storage);
  return { items, store, syncer: createSyncer({ store, storage, synchronize, delay: 1 }) };
}

await test('syncer: nothing happens until it is set up', async () => {
  let calls = 0;
  const { store, syncer } = setUp(async (state) => { calls++; return state; });
  store.change((state) => addBottles(state, wine));
  await syncer.run();
  await wait(20);
  equal(calls, 0);
});
await test('syncer: data of a newer app on this device is not mixed with anything', async () => {
  let calls = 0;
  const { items, store, syncer } = setUp(async (state) => { calls++; return state; });
  items.set('cave-a-vin', JSON.stringify({ ...store.state, version: 99 }));
  store.reload();
  await syncer.configure(config);
  equal([store.blocked, calls, JSON.parse(items.get('cave-a-vin')).version], [true, 0, 99]);
});
await test('syncer: a user change triggers it, a received change does not', async () => {
  let calls = 0;
  const { store, syncer } = setUp(async (state) => {
    calls++;
    const other = structuredClone(state);
    if (calls === 1) addBottles(other, wine);
    return other;
  });
  await syncer.configure(config);
  await wait(20);
  equal([calls, stock(store.state).length], [1, 1]);
  store.change((state) => addBottles(state, wine));
  await wait(20);
  equal([calls, stock(store.state).length], [2, 2]);
});
await test('syncer: a change made during the exchange is kept, then sent', async () => {
  const sent = [];
  const { store, syncer } = setUp(async (state) => {
    const copy = structuredClone(state);
    sent.push(stock(copy).length);
    await wait(10);
    return merge(copy, copy);
  });
  const running = syncer.configure(config);
  store.change((state) => addBottles(state, wine));
  await running;
  await wait(40);
  equal([stock(store.state).length, sent], [1, [0, 1]]);
});
await test('syncer: an error is kept until the next success', async () => {
  let fail = true;
  const { syncer } = setUp(async (state) => { if (fail) throw new AppError('unreachable'); return state; });
  await syncer.configure(config);
  equal([syncer.error.code, syncer.last, syncer.running], ['unreachable', null, false]);
  fail = false;
  await syncer.run();
  equal([syncer.error, syncer.last instanceof Date], [null, true]);
});
await test('syncer: stopping erases the token and ignores a pending result', async () => {
  const { items, store, syncer } = setUp(async (state) => { await wait(10); const other = structuredClone(state); addBottles(other, wine); return other; });
  const running = syncer.configure(config);
  syncer.stop();
  await running;
  equal([syncer.config, syncer.last, stock(store.state).length, [...items.values()].join().includes('fake-token')], [null, null, 0, false]);
});
await test('syncer: the start, the end and the stop are announced', async () => {
  const { syncer } = setUp(async (state) => state);
  const seen = [];
  syncer.subscribe(() => seen.push(syncer.running));
  await syncer.configure(config);
  equal(seen, [true, false]);
  syncer.stop();
  equal([seen.length, syncer.last], [3, null]);
});
await test('syncer: one exchange at a time, and close changes are grouped', async () => {
  let active = 0;
  let most = 0;
  let calls = 0;
  const { store, syncer } = setUp(async (state) => { calls++; most = Math.max(most, ++active); await wait(5); active--; return state; });
  await Promise.all([syncer.configure(config), syncer.run(), syncer.run()]);
  await wait(30);
  equal([most, calls], [1, 2]);
  for (let i = 0; i < 3; i++) store.change((state) => addBottles(state, wine));
  await wait(30);
  equal([most, calls], [1, 3]);
});
await test('syncer: a cellar erased during the exchanges leaves nothing behind', async () => {
  // The shared file of the first cellar holds a bottle: it must not end up in a copy of the erased cellar.
  const { items, store, syncer } = setUp(async (state) => { await wait(10); const shared = structuredClone(state); addBottles(shared, wine); return shared; });
  store.create('Chalet');
  const chalet = store.current;
  const running = syncer.configure(config);
  store.remove();
  await running;
  await wait(40);
  equal([store.ids(), items.has(`cave-a-vin:${chalet}`), syncer.error], [['main'], false, null]);
});

// Several cellars: a fake repository holding one file per branch (null is the default branch).
function repository() {
  const hub = { files: new Map(), down: new Set(), during: null, published: 0, downloads: 0 };
  hub.synchronize = async (state, _config, _request, _parse, branch = null) => {
    if (hub.down.has(branch)) throw new AppError('unreadableShared', 'cave.json');
    if (branch && !hub.files.has(branch)) throw new AppError('noCellar');
    if (branch && hub.files.get(branch).cellar.id !== state.cellar.id) throw new AppError('noCellar');
    const result = hub.files.has(branch) ? merge(state, hub.files.get(branch)) : structuredClone(state);
    hub.files.set(branch, structuredClone(result));
    await hub.during?.(branch);
    return result;
  };
  hub.remote = {
    publish: async (state) => {
      const branch = `cave/${slug(state.cellar.name)}`;
      hub.published++;
      hub.files.set(branch, structuredClone(state));
      return branch;
    },
    branches: async () => [...hub.files].filter(([name]) => name).map(([name, state]) => ({ name, sha: canonical(state) })),
    download: async (_config, branch) => {
      hub.downloads++;
      if (hub.down.has(branch)) throw new AppError('unreadableShared', 'cave.json');
      return structuredClone(hub.files.get(branch));
    },
  };
  hub.device = () => {
    const items = new Map();
    const storage = { getItem: (k) => items.get(k) ?? null, setItem: (k, v) => items.set(k, v), removeItem: (k) => items.delete(k) };
    const store = createStore(storage);
    const syncer = createSyncer({ store, storage, synchronize: hub.synchronize, remote: hub.remote, delay: 100000 });
    timers.push(syncer);
    const sync = async (repo = config.repo) => { storage.setItem('cave-a-vin-synchro', JSON.stringify({ ...config, repo })); await syncer.run(); };
    return { store, syncer, sync };
  };
  return hub;
}
const timers = []; // a pending timer would keep Node.js running after the tests
const names = (device) => device.store.cellars().map((c) => c.name);

await test('several cellars: published once, found by the other device, kept apart', async () => {
  const hub = repository();
  const [a, b] = [hub.device(), hub.device()];
  a.store.create('Chalet');
  a.store.change((state) => addBottles(state, wine));
  await a.sync();
  await a.sync();
  await b.sync();
  await b.sync();
  equal([hub.published, names(b), b.store.ids().length, stock(b.store.state).length], [1, [null, 'Chalet'], 2, 0]);
  equal(a.syncer.error, null);
});
await test('several cellars: a change made while a deletion arrives is sent before the copy is erased', async () => {
  const hub = repository();
  const [a, b] = [hub.device(), hub.device()];
  a.store.create('Chalet');
  const chalet = a.store.current;
  await a.sync();
  await b.sync();
  b.store.select(chalet);
  a.store.remove();
  await a.sync();
  equal([a.store.ids(), names(a)], [['main'], [null]]);
  hub.during = async (branch) => { if (branch) { hub.during = null; b.store.change((state) => addBottles(state, wine)); } };
  await b.sync();
  equal(b.store.ids().length, 2);
  await b.sync();
  equal([b.store.ids(), b.store.current, stock(hub.files.get('cave/chalet')).length], [['main'], 'main', 1]);
  await b.sync();
  equal([b.store.ids(), names(b)], [['main'], [null]]);
});
await test('several cellars: a missing branch keeps the copy, a failure does not hold back the others', async () => {
  const hub = repository();
  const a = hub.device();
  a.store.create('Chalet');
  a.store.create('Grange');
  await a.sync();
  hub.files.delete('cave/chalet');
  hub.down.add(null);
  await a.sync();
  equal([a.syncer.error.code, a.store.ids().length, hub.files.has('cave/chalet')], ['unreadableShared', 3, false]);
  hub.down.clear();
  await a.sync();
  equal(a.syncer.error.code, 'noCellar');
  // Deleting it then clears the device.
  a.store.select(a.store.ids()[1]);
  a.store.remove();
  await a.sync();
  equal([a.syncer.error, names(a), a.store.ids().length], [null, [null, 'Grange'], 2]);
});
await test('several cellars: a deleted one is not downloaded again, a new one with the same name is', async () => {
  const hub = repository();
  const [a, b] = [hub.device(), hub.device()];
  a.store.create('Chalet');
  await a.sync();
  await b.sync();
  a.store.remove();
  for (const device of [a, b, a, b]) await device.sync();
  const { downloads } = hub;
  for (const device of [a, b]) await device.sync();
  equal([names(a), names(b), hub.downloads], [[null], [null], downloads]);
  // The branch is erased on GitHub, then its name is used again.
  hub.files.delete('cave/chalet');
  a.store.create('Chalet');
  a.store.change((state) => addBottles(state, wine));
  for (const device of [a, b, b]) await device.sync();
  equal([names(b), stock(b.store.stateOf(b.store.ids()[1])).length], [[null, 'Chalet'], 1]);
});
await test('several cellars: a device that still has the old one does not mix it with the new one', async () => {
  const hub = repository();
  const [a, b] = [hub.device(), hub.device()];
  a.store.create('Chalet');
  await a.sync();
  await b.sync();
  a.store.remove();
  await a.sync();
  hub.files.delete('cave/chalet');
  a.store.create('Chalet');
  await a.sync();
  const [, old] = b.store.ids();
  b.store.changeIn(old, (state) => addBottles(state, wine));
  await b.sync();
  equal([names(b), b.syncer.error.code, stock(hub.files.get('cave/chalet')).length], [[null, 'Chalet', 'Chalet'], 'noCellar', 0]);
  b.store.select(old);
  b.store.remove();
  await b.sync();
  equal([names(b), b.syncer.error, b.store.ids().includes(old), Boolean(hub.files.get('cave/chalet').cellar.deletedAt)], [[null, 'Chalet'], null, false, false]);
});
await test('several cellars: one that fails does not hide the new ones', async () => {
  const hub = repository();
  const a = hub.device();
  a.store.create('Chalet');
  await a.sync();
  hub.files.set('cave/abime', createNamedCellar('Abîmé'));
  hub.files.set('cave/grange', createNamedCellar('Grange'));
  hub.down.add(null).add('cave/chalet').add('cave/abime');
  await a.sync();
  equal([names(a), a.syncer.error.code], [[null, 'Chalet', 'Grange'], 'unreadableShared']);
});
await test('several cellars: shared again in another repository', async () => {
  const hub = repository();
  const a = hub.device();
  a.store.create('Chalet');
  await a.sync();
  await a.sync('example/other-data');
  equal([hub.published, a.store.entry(a.store.current).repo], [2, 'example/other-data']);
});
await test('several cellars: nothing is recorded once synchronization is stopped', async () => {
  const hub = repository();
  const [a, b] = [hub.device(), hub.device()];
  a.store.create('Chalet');
  const { publish, download } = hub.remote;
  hub.remote.publish = async (state) => { const branch = await publish(state); a.syncer.stop(); return branch; };
  await a.sync();
  equal([a.store.entry(a.store.current).branch, a.syncer.error], [undefined, null]);
  hub.remote.download = async (...args) => { const state = await download(...args); b.syncer.stop(); return state; };
  await b.sync();
  equal([b.store.ids(), b.syncer.error], [['main'], null]);
});
await test('several cellars: without network, the other cellars are not tried', async () => {
  const hub = repository();
  const a = hub.device();
  a.store.create('Chalet');
  hub.during = () => { throw new AppError('unreachable'); };
  await a.sync();
  equal([a.syncer.error.code, hub.published], ['unreachable', 0]);
});

await test('several cellars: nothing more is tried once GitHub refuses everything', async () => {
  for (const code of ['token', 'tooManyRequests', 'publicRepo']) {
    const hub = repository();
    const a = hub.device();
    a.store.create('Chalet');
    hub.during = () => { throw new AppError(code); };
    await a.sync();
    equal([a.syncer.error.code, hub.published], [code, 0]);
  }
});

timers.forEach((syncer) => syncer.stop());

await test('syncer: an unexpected error does not keep it running for ever', async () => {
  let damaged = false;
  const { store, syncer } = setUp(async (state) => state);
  const { ids } = store;
  store.ids = () => { if (damaged) throw new Error('unexpected'); return ids(); };
  damaged = true;
  await syncer.configure(config);
  equal([syncer.running, syncer.error.message], [false, 'unexpected']);
  damaged = false;
  await syncer.run();
  equal([syncer.running, syncer.error], [false, null]);
});
await test('syncer: a cellar that becomes unreadable does not hold back the photos of the others', async () => {
  const items = new Map();
  const storage = { getItem: (k) => items.get(k) ?? null, setItem: (k, v) => items.set(k, v), removeItem: (k) => items.delete(k) };
  const store = createStore(storage);
  store.create('Chalet');
  const chalet = store.current;
  store.select('main');
  const sent = [];
  const syncer = createSyncer({
    store, storage, delay: 100000, synchronize: async (state) => state,
    remote: { publish: async () => 'cave/chalet', download: async () => null, branches: async () => { items.set(`cave-a-vin:${chalet}`, 'damaged'); return []; } },
    photos: async (_state, _config, branch) => { sent.push(branch); },
  });
  await syncer.configure(config);
  equal([sent, syncer.running, syncer.error.code], [[null], false, 'unreadableCellar']);
  syncer.stop();
});
await test('syncer: damaged settings are like none', async () => {
  const { items, syncer } = setUp(async (state) => state);
  items.set('cave-a-vin-synchro', '{damaged');
  await syncer.run();
  equal([syncer.config, syncer.error], [null, null]);
});

await test('syncer: the photos follow the cellar, and give way to a new change', async () => {
  const items = new Map();
  const storage = { getItem: (k) => items.get(k) ?? null, setItem: (k, v) => items.set(k, v), removeItem: (k) => items.delete(k) };
  const store = createStore(storage);
  const steps = [];
  const syncer = createSyncer({
    store, storage, delay: 1,
    synchronize: async (state) => { steps.push('cellar'); return state; },
    photos: async (state, _config, branch, stop) => {
      equal(branch, null);
      steps.push(`photos ${stock(state).length} ${stop()}`);
      if (steps.length > 2) return;
      store.change((s) => addBottles(s, wine));
      await wait(20);
      steps.push(`stop ${stop()}`);
    },
  });
  await syncer.configure(config);
  await wait(30);
  equal(steps, ['cellar', 'photos 0 false', 'stop true', 'cellar', 'photos 1 false']);
});
await test('syncer: the photos of a cellar that failed are left alone, their own failure is reported', async () => {
  let failing = true;
  let calls = 0;
  const items = new Map();
  const storage = { getItem: (k) => items.get(k) ?? null, setItem: (k, v) => items.set(k, v), removeItem: (k) => items.delete(k) };
  const syncer = createSyncer({
    store: createStore(storage), storage, delay: 1,
    synchronize: async (state) => { if (failing) throw new AppError('busy'); return state; },
    photos: async () => { calls++; throw new AppError('readOnly'); },
  });
  await syncer.configure(config);
  equal([calls, syncer.error.code], [0, 'busy']);
  failing = false;
  await syncer.run();
  equal([calls, syncer.error.code], [1, 'readOnly']);
});
