// Saving on the device, with an in-memory storage.
import { addBottles, createCellar, FORMAT, stock } from '../app/js/model.js';
import { createStore } from '../app/js/store.js';
import { equal, test, throws } from './harness.js';

const KEY = 'cave-a-vin';
const wine = { name: 'Fictional wine', color: 'rouge' };

function memory(initial = {}) {
  const items = new Map(Object.entries(initial));
  return { items, full: false, getItem: (k) => items.get(k) ?? null, setItem(k, v) { if (this.full) throw new Error('storage full'); items.set(k, v); }, removeItem: (k) => items.delete(k) };
}

await test('store: a change is saved, announced and read back', () => {
  const storage = memory();
  const store = createStore(storage);
  const seen = [];
  store.subscribe((origin) => seen.push(origin));
  store.change((state) => addBottles(state, wine, 2));
  store.replace(structuredClone(store.state), 'sync');
  equal([seen, stock(createStore(storage).state).length], [['user', 'sync'], 2]);
});
await test('store: a failed change leaves nothing behind', () => {
  const storage = memory();
  const store = createStore(storage);
  store.change((state) => addBottles(state, wine));
  const before = storage.getItem(KEY);
  throws(() => store.change((state) => { addBottles(state, wine); addBottles(state, wine, 0); }), 'quantity');
  storage.full = true;
  throws(() => store.change((state) => addBottles(state, wine)), undefined);
  equal([stock(store.state).length, storage.getItem(KEY) === before], [1, true]);
});
await test('store: data from a newer app is never overwritten', () => {
  const saved = JSON.stringify({ ...createCellar(1, 8), version: FORMAT + 1 });
  const storage = memory({ [KEY]: saved });
  const store = createStore(storage);
  throws(() => store.change((state) => addBottles(state, wine)), 'newerData');
  throws(() => store.replace(createCellar(1, 8), 'user'), 'newerData');
  equal([store.blocked, storage.getItem(KEY) === saved], [true, true]);
});
await test('store: unreadable data is kept aside', () => {
  const storage = memory({ [KEY]: 'damaged' });
  const store = createStore(storage);
  equal([store.problem.code, store.blocked, storage.getItem(`${KEY}-illisible`)], ['unreadableLocal', false, 'damaged']);
  store.change((state) => addBottles(state, wine));
  store.reload();
  equal([store.problem, stock(store.state).length], [null, 1]);
});
await test('store: reading again is announced, and makes no needless copy', () => {
  const storage = memory();
  const store = createStore(storage);
  store.change((state) => addBottles(state, wine));
  const other = createStore(storage);
  const seen = [];
  store.subscribe((origin) => seen.push(origin));
  other.change((state) => addBottles(state, wine));
  store.reload();
  equal([seen, stock(store.state).length, [...storage.items.keys()]], [['reload'], 2, [KEY]]);
  equal([KEY, `${KEY}-synchro`, null].map(store.isSavedUnder), [true, false, false]);
});
