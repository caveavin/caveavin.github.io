// When synchronization runs, with a fake exchange.
import { AppError } from '../app/js/errors.js';
import { addBottles, merge, stock } from '../app/js/model.js';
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
