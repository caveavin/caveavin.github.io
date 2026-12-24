// Saving on the device, with an in-memory storage.
import { addBottles, addWish, createCellar, FORMAT, stock, wishes } from './cave.js';
import { createStore } from '../app/js/store.js';
import { equal, test, throws } from './harness.js';
import { memory } from './memory.js';

const KEY = 'cave-a-vin';
const wine = { name: 'Fictional wine', color: 'rouge' };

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
  storage.fill();
  throws(() => store.change((state) => addBottles(state, wine)), 'storageFull');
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
  equal([store.ids(), storage.getItem(`${KEY}:${barn}`)], [['main'], null]);
});
await test('store: a deleted cellar is remembered with the content of its branch', () => {
  const store = createStore(memory());
  const branch = (sha, name = 'cave/grange') => ({ name, sha });
  store.ignore('a/b', branch('1'));
  store.ignore('a/b', branch('5', 'cave/grange-2'));
  const known = () => [['a/b', branch('1')], ['a/b', branch('2')], ['a/c', branch('1')], ['a/b', branch('5', 'cave/grange-2')]].map(([repo, one]) => store.isIgnored(repo, one));
  equal(known(), [true, false, false, true]);
  store.ignore('a/b', branch('2'));
  equal(known(), [false, true, false, true]);
});
await test('store: what older versions remembered, a name alone, does not hide a new cellar', () => {
  const store = createStore(memory({ [`${KEY}-caves`]: '{"current":"main","others":[],"ignored":["a/b#cave/grange"]}' }));
  equal(store.isIgnored('a/b', { name: 'cave/grange', sha: '1' }), false);
});
await test('store: a damaged list of cellars is kept aside, and the first cellar is shown', () => {
  for (const damaged of ['{oops', '[]', 'null', '{"others":{}}']) {
    const storage = memory({ [`${KEY}-caves`]: damaged });
    const store = createStore(storage);
    equal([store.problem.code, store.blocked, store.ids(), storage.getItem(`${KEY}-caves-illisible`)], ['unreadableList', false, ['main'], damaged]);
    store.create('Chalet');
    store.reload();
    equal([store.problem, store.cellars().length], [null, 2]);
  }
});
await test('store: a damaged list is made again from the cellars saved on the device', () => {
  const storage = memory();
  const first = createStore(storage);
  const ids = ['Chalet', 'Grange', 'Abri'].map((name) => {
    first.create(name);
    first.change((state) => addBottles(state, wine, 2));
    return first.current;
  });
  // Copies are not cellars. One that cannot be read is listed too.
  storage.setItem(`${KEY}:${ids[0]}-v1`, '{}');
  storage.setItem(`${KEY}:${ids[1]}-illisible`, 'damaged');
  storage.setItem(`${KEY}:${ids[2]}`, 'damaged');
  storage.setItem(`${KEY}-caves`, '{oops');
  const store = createStore(storage);
  equal([store.problem.code, store.current, store.ids()], ['unreadableList', 'main', ['main', ...ids]]);
  equal([store.cellars().map((c) => c.name), stock(store.stateOf(ids[1])).length], [[null, 'Chalet', 'Grange', null], 2]);
  // Whatever is saved next, none is forgotten, even once the app is opened again.
  store.create('Nouvelle');
  const again = createStore(storage);
  equal([again.problem, again.ids().slice(0, 4)], [null, ['main', ...ids]]);
});
await test('store: a damaged list that could not be copied is not replaced', () => {
  const storage = memory({ [`${KEY}-caves`]: '{oops' });
  storage.fill(`${KEY}-caves-illisible`);
  const store = createStore(storage);
  equal([store.problem.code, store.blocked], ['storageFull', true]);
  for (const work of [() => store.create('Chalet'), () => store.select('main'), () => store.ignore('a/b', { name: 'cave/grange', sha: '1' })]) throws(work, 'storageFull');
  equal([store.ids(), storage.getItem(`${KEY}-caves`)], [['main'], '{oops']);
  // With room again, the copy is made first.
  storage.fill(false);
  store.create('Chalet');
  equal([store.problem, store.ids().length, storage.getItem(`${KEY}-caves-illisible`)], [null, 2, '{oops']);
});
await test('store: a cellar that cannot be displayed for lack of room changes nothing', () => {
  const storage = memory();
  const store = createStore(storage);
  store.create('Chalet');
  const chalet = store.current;
  storage.fill(`${KEY}-caves`);
  throws(() => store.select('main'), 'storageFull');
  storage.fill(false);
  store.change((state) => addBottles(state, wine));
  equal([store.current, stock(store.stateOf('main')).length, stock(createStore(storage).state).length], [chalet, 0, 1]);
});
await test('store: a cellar that cannot be read keeps its identifier when it is renamed', () => {
  const storage = memory();
  const store = createStore(storage);
  store.create('Chalet');
  const chalet = store.current;
  storage.setItem(`${KEY}:${chalet}`, 'damaged');
  store.reload();
  store.rename('Refuge');
  equal([store.state.cellar.id, store.cellars().map((c) => c.name)], [chalet, [null, 'Refuge']]);
  store.select('main');
  store.rename('Maison');
  equal(store.state.cellar.id, 'main');
});
await test('store: with a full storage, the app starts and no original is lost', () => {
  const old = JSON.stringify({ version: 1, shelves: [], bottles: [{ id: 'b', name: 'Vin', color: 'rouge', updatedAt: '2026-12-01T10:00:00.000Z' }] });
  for (const [saved, shown, copy] of [[old, 1, `${KEY}-v1`], ['damaged', 0, `${KEY}-illisible`]]) {
    const storage = memory({ [KEY]: saved });
    storage.fill();
    const store = createStore(storage);
    equal([store.problem.code, store.blocked, stock(store.state).length], ['storageFull', true, shown]);
    storage.fill(false); // without the copy, nothing is written even if there is room again
    throws(() => store.change((state) => addBottles(state, wine)), 'storageFull');
    equal(storage.getItem(KEY), saved);
    store.reload();
    store.change((state) => addBottles(state, wine));
    equal([storage.getItem(copy), stock(createStore(storage).state).length], [saved, shown + 1]);
  }
});
await test('store: a cellar is added as a whole or not at all', () => {
  const storage = memory();
  storage.fill(`${KEY}-caves`);
  const store = createStore(storage);
  throws(() => store.create('Chalet'), 'storageFull');
  equal([store.current, store.ids(), storage.items.size], ['main', ['main'], 0]);
});
await test('store: another cellar that cannot be read is named as such, and left as it is', () => {
  const storage = memory();
  const store = createStore(storage);
  store.create('Chalet');
  const chalet = store.current;
  store.select('main');
  storage.setItem(`${KEY}:${chalet}`, 'damaged');
  equal(store.cellars().map(({ name, unreadable }) => [name, unreadable]), [[null, false], [null, true]]);
  throws(() => store.changeIn(chalet, (state) => addBottles(state, wine)), 'unreadableCellar');
  equal(storage.getItem(`${KEY}:${chalet}`), 'damaged');
  storage.setItem(`${KEY}:${chalet}`, JSON.stringify({ ...createCellar(1, 8), version: FORMAT + 1 }));
  throws(() => store.stateOf(chalet), 'newerData');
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
