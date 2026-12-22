// In the browser: http://localhost:8000/tests/ - on the command line: npm test
import * as cave from '../app/js/model.js';
import { equal, read, test, throws } from './harness.js';

const wine = { name: 'Château Test', color: 'rouge', vintage: '2019' };
const first = (c) => ({ shelfId: c.shelves[0].id, level: 0, slot: 0 });

await test('initial cellar: 3 shelves of 4 × 10', () => equal(cave.freeSlots(cave.createCellar()).length, 120));
await test('adding several bottles in a row', () => {
  const c = cave.createCellar();
  cave.addBottles(c, wine, 12, first(c));
  equal(cave.stock(c).map((b) => cave.address(c, b.position)).slice(9), ['A-1-10', 'A-2-01', 'A-2-02']);
});
await test('bottles stay unplaced when space runs out', () => {
  const c = cave.createCellar(1, 1);
  cave.addBottles(c, wine, 6, first(c));
  equal(cave.unplaced(c).length, 2);
});
await test('name is required and quantity is bounded', () => {
  const c = cave.createCellar();
  throws(() => cave.addBottles(c, { name: '  ' }), 'nameRequired');
  throws(() => cave.addBottles(c, wine, 0), 'quantity');
  equal(c.bottles.length, 0);
});
await test('moving to an occupied slot swaps the bottles', () => {
  const c = cave.createCellar();
  const [a, b] = cave.addBottles(c, wine, 2, first(c));
  cave.moveBottle(c, a.id, b.position);
  equal([a.position.slot, b.position.slot], [1, 0]);
});
await test('drinking frees the slot and fills the history', () => {
  const c = cave.createCellar();
  const [a] = cave.addBottles(c, wine, 1, first(c));
  cave.drinkBottle(c, a.id, 4, 'Très bon');
  equal([cave.stock(c).length, cave.history(c)[0].rating, cave.freeSlots(c).length], [0, 4, 120]);
});
await test('shrinking an occupied level is rejected', () => {
  const c = cave.createCellar();
  cave.addBottles(c, wine, 10, first(c));
  throws(() => cave.resizeLevel(c, c.shelves[0].id, 0, 8), 'levelInUse');
  throws(() => cave.resizeLevel(c, c.shelves[0].id, 0, 0), 'capacity');
  cave.resizeLevel(c, c.shelves[0].id, 1, 8);
  equal(c.shelves[0].levels, [10, 8, 10, 10]);
});
await test('removing an occupied shelf is rejected', () => {
  const c = cave.createCellar();
  cave.addBottles(c, wine, 1, first(c));
  throws(() => cave.removeShelf(c, c.shelves[0].id), 'shelfInUse');
  cave.removeShelf(c, c.shelves[1].id);
  equal([cave.shelves(c).map((s) => s.name), cave.addShelf(c).name], [['A', 'C'], 'B']);
});
await test('search without accents, by color and by due date', () => {
  const b = { ...wine, color: 'rouge', drinkTo: 2000 };
  equal([cave.matches(b, 'chateau 2019'), cave.matches(b, '', 'blanc'), cave.matches(b, '', '', true)], [true, false, true]);
});
await test('backup is read back, invalid file is rejected', () => {
  const c = cave.createCellar();
  cave.addBottles(c, wine, 3, first(c));
  equal(cave.parseBackup(JSON.stringify(c)).bottles.length, 3);
  throws(() => cave.parseBackup('{"version":1}'), 'invalidBackup');
  throws(() => cave.parseBackup('not json'), 'invalidBackup');
});

await test('merge: additions on both sides, same result in both directions', () => {
  const a = cave.createCellar(1, 8);
  const b = structuredClone(a);
  cave.addBottles(a, wine, 1, first(a));
  cave.addBottles(b, wine, 1, { ...first(b), level: 1 });
  equal(cave.stock(cave.merge(a, b)).length, 2);
  equal(cave.canonical(cave.merge(a, b)), cave.canonical(cave.merge(b, a)));
});
await test('merge: same slot chosen twice, no bottle lost', () => {
  const a = cave.createCellar(1, 8);
  const b = structuredClone(a);
  cave.addBottles(a, wine, 1, first(a));
  cave.addBottles(b, wine, 1, first(b));
  const m = cave.merge(a, b);
  equal([cave.stock(m).length, cave.unplaced(m).length], [2, 1]);
  equal(cave.canonical(m), cave.canonical(cave.merge(b, a)));
  equal(cave.canonical(cave.merge(m, a)), cave.canonical(m));
});
await test('merge: a drunk or deleted bottle does not come back', () => {
  const a = cave.createCellar(1, 8);
  const [x, y] = cave.addBottles(a, wine, 2, first(a));
  const b = structuredClone(a);
  cave.drinkBottle(b, x.id);
  cave.deleteBottle(b, y.id);
  equal(cave.stock(cave.merge(a, b)).length, 0);
  throws(() => cave.moveBottle(b, x.id, null), 'alreadyDrunk');
});
await test('merge: shelf removed or shrunk, bottles become unplaced', () => {
  const a = cave.createCellar(2, 8);
  const b = structuredClone(a);
  cave.addBottles(a, wine, 1, { shelfId: a.shelves[1].id, level: 0, slot: 0 });
  cave.addBottles(a, wine, 1, { shelfId: a.shelves[0].id, level: 0, slot: 7 });
  cave.removeShelf(b, b.shelves[1].id);
  cave.resizeLevel(b, b.shelves[0].id, 0, 6);
  equal(cave.unplaced(cave.merge(a, b)).length, 2);
});
await test('merge: two shelves with the same name are told apart', () => {
  const a = cave.createCellar(1, 8);
  const b = structuredClone(a);
  cave.addShelf(a);
  cave.addShelf(b);
  equal(cave.shelves(cave.merge(a, b)).map((s) => s.name), ['A', 'B', 'C']);
});
await test('a local change stays the most recent despite a slow clock', () => {
  const a = cave.createCellar(1, 8);
  const [x] = cave.addBottles(a, wine);
  x.updatedAt = '2999-01-01T00:00:00.000Z';
  const b = structuredClone(a);
  cave.updateBottle(b, x.id, { ...wine, name: 'Corrigé' });
  equal(cave.stock(cave.merge(a, b))[0].name, 'Corrigé');
});

await test('every past format is still readable, without loss', async () => {
  for (let version = 1; version <= cave.FORMAT; version++) {
    const c = cave.parseBackup(await read(`formats/v${version}.json`));
    equal(c.version, cave.FORMAT);
    equal(cave.stock(c).map((b) => [b.name, cave.address(c, b.position)]), [['Vin fictif b1', 'A-1-08'], ['Vin fictif b2', null]]);
    equal(cave.history(c).map((b) => [b.rating, b.comment]), [[4, 'Très bon']]);
    equal([c.bottles.length, c.bottles[0].vintage, c.bottles[0].price], [4, 2019, 12.5]);
  }
});
await test('unknown fields and sections survive reading, editing and merging', () => {
  const c = cave.createCellar(1, 8);
  const [x] = cave.addBottles(c, wine);
  Object.assign(x, { cepage: 'Merlot' });
  c.achats = [{ id: 'a1' }];
  const d = cave.parseBackup(JSON.stringify(c));
  cave.updateBottle(d, x.id, { ...wine, name: 'Modifié' });
  const m = cave.merge(d, { ...structuredClone(c), achats: [{ id: 'a1' }, { id: 'a2' }] });
  equal([m.bottles[0].name, m.bottles[0].cepage, m.achats.length], ['Modifié', 'Merlot', 2]);
  equal(cave.merge(d, cave.createCellar(1, 8)).achats.length, 1);
});
await test('newer format rejected with a specific reason, absurd format invalid', () => {
  const reason = (version) => { try { cave.parseBackup(JSON.stringify({ version, shelves: [], bottles: [] })); } catch (e) { return e.code; } return null; };
  equal([cave.FORMAT + 1, 0, '1', null].map(reason), ['newerData', 'invalidBackup', 'invalidBackup', 'invalidBackup']);
});
await test('migrations run in order and leave the original untouched', () => {
  const data = { version: 1, liste: ['x'] };
  const steps = { 1: (d) => { d.liste.push('un'); return d; }, 2: (d) => { d.liste.push('deux'); return d; } };
  equal(cave.migrate(data, steps, 3), { version: 3, liste: ['x', 'un', 'deux'] });
  equal(data.liste, ['x']);
});
