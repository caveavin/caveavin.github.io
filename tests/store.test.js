// Saving on the device, with an in-memory storage.
import { addBottles, addWish, createCellar, FORMAT, stock, wishes } from '../app/js/model.js';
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
await test('store: each cellar has its own bottles, and the choice is remembered', () => {
  const storage = memory();
  const store = createStore(storage);
  store.change((state) => addBottles(state, wine, 2));
  store.create('Chalet');
  equal([stock(store.state).length, store.cellars().map((c) => c.name)], [0, [null, 'Chalet']]);
  store.change((state) => addBottles(state, wine));
  throws(() => store.create(' chalet '), 'cellarExists');
  const chalet = store.current;
  const reopened = createStore(storage);
  equal([reopened.current, stock(reopened.state).length, stock(reopened.stateOf('main')).length], [chalet, 1, 2]);
  reopened.select('main');
  reopened.rename('Maison');
  throws(() => reopened.rename('Chalet'), 'cellarExists');
  equal(reopened.cellars().map((c) => c.name), ['Maison', 'Chalet']);
});
await test('store: an unshared cellar is erased, a shared one is only marked, the first one stays', () => {
  const storage = memory();
  const store = createStore(storage);
  store.remove();
  store.create('Chalet');
  const chalet = store.current;
  store.remove();
  equal([store.current, store.ids(), storage.getItem(`${KEY}:${chalet}`)], ['main', ['main'], null]);
  store.create('Grange');
  const barn = store.current;
  store.publish(barn, 'a/b', 'cave/grange');
  store.remove();
  equal([store.current, store.ids(), store.cellars().length, Boolean(store.stateOf(barn).cellar.deletedAt)], ['main', ['main', barn], 1, true]);
  store.forget(barn);
  equal([store.ids(), store.isIgnored('a/b', 'cave/grange'), storage.getItem(`${KEY}:${barn}`)], [['main'], true, null]);
});
await test('store: the screen is told about every change of cellar', () => {
  const storage = memory();
  const store = createStore(storage);
  const origins = [];
  store.subscribe((origin) => origins.push(origin));
  store.create('Chalet');
  const chalet = store.current;
  store.select('main');
  store.select('unknown');
  store.replaceIn(chalet, store.stateOf(chalet), 'sync');
  store.forget(chalet);
  equal([origins, store.current], [['reload', 'user', 'reload', 'sync', 'sync'], 'main']);
});
await test('store: a cellar removed in another tab gives way to the first one', () => {
  const storage = memory();
  const [a, b] = [createStore(storage), createStore(storage)];
  a.create('Chalet');
  b.reload();
  b.select(a.current);
  a.remove();
  b.reload();
  equal([b.current, b.ids()], ['main', ['main']]);
});
await test('store: a cellar that is not displayed can be changed', () => {
  const storage = memory();
  const store = createStore(storage);
  store.create('Chalet');
  const chalet = store.current;
  const origins = [];
  store.subscribe((origin) => origins.push(origin));
  store.changeIn('main', (state) => addWish(state, { name: 'Envie', quantity: 1 }));
  equal([store.current, wishes(store.state).length, wishes(store.stateOf('main')).length, origins], [chalet, 0, 1, ['user']]);
  const before = storage.getItem(KEY);
  throws(() => store.changeIn('main', (state) => { state.wishes = []; addWish(state, { name: '' }); }), 'nameRequired');
  equal(storage.getItem(KEY), before);
  store.changeIn(chalet, (state) => addBottles(state, { name: 'Vin' }));
  equal([store.state.bottles.length, store.isSavedUnder(KEY)], [1, true]);
});
await test('store: a cellar that is not displayed is copied before its format changes', () => {
  const storage = memory();
  const old = JSON.stringify({ version: 1, shelves: [], bottles: [{ id: 'b', name: 'Vin', color: 'rouge', updatedAt: '2026-12-01T10:00:00.000Z' }] });
  const store = createStore(storage);
  store.create('Chalet');
  storage.setItem(KEY, old);
  store.changeIn('main', (state) => addWish(state, { name: 'Envie', quantity: 1 }));
  equal([storage.getItem(`${KEY}-v1`) === old, JSON.parse(storage.getItem(KEY)).version, stock(store.stateOf('main'))[0].name], [true, FORMAT, 'Vin']);
  // Same thing when the change comes from synchronization, and the copy is not replaced afterwards.
  storage.setItem(KEY, old);
  store.replaceIn('main', store.stateOf('main'), 'sync');
  store.replaceIn('main', createCellar(1, 8), 'sync');
  equal([storage.getItem(`${KEY}-v1`) === old, storage.getItem(`${KEY}-v${FORMAT}`)], [true, null]);
});
