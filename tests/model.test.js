// In the browser: http://localhost:8000/tests/ - on the command line: npm test
import * as cave from './cave.js';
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
await test('a bottle can have been drunk another day, corrected later', () => {
  const c = cave.createCellar(1, 8);
  const [a, b, untouched] = cave.addBottles(c, wine, 3);
  cave.drinkBottle(c, a.id, 4, '', '2026-02-28');
  cave.drinkBottle(c, b.id);
  equal(cave.history(c).map((x) => x.id), [b.id, a.id]);
  // Noon in UTC is the same day from America to Asia. Today keeps its time.
  equal([a.consumedAt, cave.localDay(new Date(b.consumedAt))], ['2026-02-28T12:00:00.000Z', cave.localDay()]);
  const { consumedAt, updatedAt } = b;
  cave.changeDrinkDate(c, b.id, cave.localDay());
  equal([b.consumedAt, b.updatedAt], [consumedAt, updatedAt]);
  const other = structuredClone(c);
  cave.changeDrinkDate(c, b.id, '2025-12-31');
  equal(cave.history(c).map((x) => [x.id, x.rating]), [[a.id, 4], [b.id, null]]);
  equal(cave.history(cave.merge(other, c)).map((x) => x.id), [a.id, b.id]);
  cave.changeDrinkDate(c, b.id, cave.localDay());
  equal(cave.history(c)[0].id, b.id);
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  for (const day of [cave.localDay(tomorrow), '2025-02-30', '0026-01-01', '', 'hier', '2025-1-1']) {
    throws(() => cave.changeDrinkDate(c, a.id, day), 'drinkDate');
    throws(() => cave.drinkBottle(c, untouched.id, 5, '', day), 'drinkDate');
  }
  equal([a.consumedAt, untouched.consumedAt, untouched.rating], ['2026-02-28T12:00:00.000Z', undefined, undefined]);
  throws(() => cave.changeDrinkDate(c, untouched.id, '2025-01-01'), 'noBottle');
});
await test('grape varieties: the main one first, kept with the wine', () => {
  const c = cave.createCellar(1, 8);
  const g = (...list) => list.map(([name, percent = null]) => ({ name, percent }));
  const saved = (...list) => { const state = cave.createCellar(1, 8); cave.addBottles(state, { name: 'X', color: 'rouge', grapes: g(...list) }); return state.wines[0].grapes?.map(({ name, percent }) => [name, percent]); };
  equal(saved(['Syrah'], ['Petit verdot', 12.5], ['Mourvèdre'], ['Merlot', 60], ['Étraire'], ['Cabernet  franc ', 12.5]),
    [['Merlot', 60], ['Cabernet franc', 12.5], ['Petit verdot', 12.5], ['Étraire', null], ['Mourvèdre', null], ['Syrah', null]]);
  equal(saved(['A', 33.3], ['B', 33.3], ['C', 33.4]).length, 3);
  equal([saved(), saved([' '])], [undefined, undefined]);
  throws(() => saved(['Merlot', 60], ['Syrah', 41]), 'grapesTotal');
  throws(() => saved(['Merlot'], ['MERLOT', 10]), 'grapesTwice');

  const [a, b] = cave.addBottles(c, { ...wine, grapes: g(['Grenache', 80], ['Syrah', 20]) }, 2);
  // Buying again without them keeps them, with others replaces them.
  cave.addBottles(c, wine);
  equal([c.wines.length, cave.stock(c)[2].grapes.length], [1, 2]);
  cave.addBottles(c, { ...wine, grapes: g(['Grenache']) });
  equal(cave.stock(c)[0].grapes, g(['Grenache']));
  // Nothing is sent if nothing changes. A price alone does not touch them.
  const { updatedAt } = c.wines[0];
  cave.updateWine(c, c.wines[0].id, { ...wine, grapes: g(['Grenache']) });
  cave.updateBottle(c, a.id, { price: 3 });
  equal([c.wines[0].updatedAt, c.wines[0].grapes.length], [updatedAt, 1]);
  // A bottle that becomes another wine takes them along.
  cave.updateBottle(c, b.id, { vintage: 2001 });
  equal(c.wines[1].grapes, c.wines[0].grapes);
  // Two wines brought together keep the known ones.
  cave.updateWine(c, c.wines[1].id, { ...wine, grapes: [] });
  equal(cave.stock(c).map((x) => x.grapes?.[0].name), ['Grenache', 'Grenache', 'Grenache', 'Grenache']);
  cave.updateWine(c, c.wines[0].id, { ...wine, grapes: [] });
  equal([c.wines[0].grapes, cave.filterChoices(c).grape], [null, []]);
  equal(cave.parseBackup(JSON.stringify(c)).wines.length, 2);
});
await test('town and food pairings: optional, shared by the bottles of a wine, and searched', () => {
  const c = cave.createCellar(1, 8);
  const [plain] = cave.addBottles(c, { ...wine, town: ' ', pairings: '' });
  equal(['town' in c.wines[0], 'pairings' in c.wines[0]], [false, false]);
  const { updatedAt } = c.wines[0];
  cave.updateBottle(c, plain.id, { price: 3 });
  equal(c.wines[0].updatedAt, updatedAt);
  // They do not make another wine, and complete the known one without erasing anything.
  cave.addBottles(c, { ...wine, town: ' Ville Fictive ' });
  cave.addBottles(c, { ...wine, pairings: 'Fromages affinés' });
  equal([c.wines.length, c.wines[0].town, c.wines[0].pairings], [1, 'Ville Fictive', 'Fromages affinés']);
  equal(cave.stock(c).map((b) => [b.town, 'town' in c.bottles[0]]), Array(3).fill(['Ville Fictive', false]));
  equal(['fromage', 'ville fictive', 'poisson'].map((query) => cave.stock(c).filter((b) => cave.matches(b, query)).length), [3, 3, 0]);
  equal(cave.parseBackup(JSON.stringify(cave.backup(c))).wines[0].town, 'Ville Fictive');
  cave.updateWine(c, c.wines[0].id, { ...wine, town: '', pairings: 'Gibier' });
  equal([c.wines[0].town, c.wines[0].pairings], [null, 'Gibier']);
});
await test('the alcohol content belongs to the wine, and the size to each bottle', () => {
  const c = cave.createCellar(1, 8);
  const [plain] = cave.addBottles(c, { ...wine, alcohol: '', size: '' });
  equal(['alcohol' in c.wines[0], 'size' in plain], [false, false]);
  const [magnum] = cave.addBottles(c, { ...wine, alcohol: '13.5', size: '150' });
  equal([c.wines.length, c.wines[0].alcohol, cave.stock(c).map((b) => [b.alcohol, b.size ?? null])], [1, 13.5, [[13.5, null], [13.5, 150]]]);
  // What is read on a label does not replace it, and an empty field does not erase it.
  cave.addBottles(c, { ...wine, alcohol: 14, size: 75 }, 1, null, ['alcohol', 'size']);
  cave.addBottles(c, wine);
  equal([c.wines[0].alcohol, c.bottles.map((b) => b.size ?? null)], [13.5, [null, 150, 75, null]]);
  // A new price is copied to the other bottles, but not a new size.
  cave.updateBottle(c, plain.id, { ...wine, alcohol: 13.5, size: 75, price: 30 }, true);
  equal(c.bottles.map((b) => [b.price, b.size ?? null]), [[30, 75], [30, 150], [30, 75], [30, null]]);
  cave.updateBottle(c, plain.id, { ...wine, alcohol: 13.5, size: 37.5, price: 30 });
  equal([plain.size, magnum.size], [37.5, 150]);
  const copy = cave.parseBackup(JSON.stringify(cave.backup(c)));
  equal([copy.wines[0].alcohol, copy.bottles[1].size], [13.5, 150]);
  // What makes no sense is not saved.
  const [odd] = cave.addBottles(c, { name: 'Autre', color: 'rouge', alcohol: 'x', size: '-3' });
  equal(['alcohol' in cave.findWine(c, odd.wineId), 'size' in odd], [false, false]);
});
await test('what is read on a label never replaces what is known of a wine', () => {
  const c = cave.createCellar(1, 8);
  const known = { ...wine, grapes: [{ name: 'Syrah', percent: 100 }], drinkFrom: 2028, drinkTo: 2035 };
  cave.addBottles(c, known);
  cave.addBottles(c, { ...wine, grapes: [{ name: 'Gamay' }], drinkTo: 2025, town: 'Fictive' }, 1, null, ['grapes', 'drinkFrom', 'drinkTo', 'town']);
  const [{ grapes, drinkFrom, drinkTo, town }] = c.wines;
  equal([grapes[0].name, drinkFrom, drinkTo, town], ['Syrah', 2028, 2035, 'Fictive']);
  // Typed by hand, it does. A window is never reversed.
  cave.addBottles(c, { ...wine, grapes: [{ name: 'Gamay' }], drinkTo: 2025 });
  equal([c.wines.length, c.wines[0].grapes[0].name, c.wines[0].drinkFrom, c.wines[0].drinkTo], [1, 'Gamay', null, 2025]);
});
await test('grape varieties: filter and search, whatever the capitals and accents', () => {
  const c = cave.createCellar(1, 8);
  const [a] = cave.addBottles(c, { ...wine, grapes: [{ name: 'Mourvèdre', percent: 10 }, { name: 'Syrah' }] });
  cave.addBottles(c, { name: 'Autre', color: 'rouge', grapes: [{ name: 'mourvedre' }] });
  const [gone] = cave.addBottles(c, { name: 'Bu', color: 'rouge', grapes: [{ name: 'Gamay' }] });
  cave.drinkBottle(c, gone.id);
  equal(cave.filterChoices(c).grape, [{ key: 'mourvedre', name: 'mourvedre' }, { key: 'syrah', name: 'Syrah' }]);
  const find = (query, grape) => cave.stock(c).filter((b) => cave.matches(b, query, { values: { grape: grape ? [grape] : [] } })).length;
  equal([find('', 'mourvedre'), find('', 'syrah'), find('', 'gamay'), find('MOURVEDRE', ''), find('', 'mour')], [2, 1, 0, 2, 0]);
  // Unexpected values from a file are ignored, and stay in the data.
  c.wines[0].grapes = [null, { name: 5 }, { name: ' ' }, { name: 'Syrah', percent: 'x' }];
  equal([cave.grapesOf(cave.stock(c)[0]), cave.parseBackup(JSON.stringify(c)).wines[0].grapes.length], [[{ name: 'Syrah', percent: null }], 4]);
  c.wines[0].grapes = 'Syrah';
  equal([cave.grapesOf(c.wines[0]), find('', 'syrah')], [[], 0]);
  equal(cave.stock(c).some((b) => b.id === a.id), true);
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
  equal([cave.matches(b, 'chateau 2019'), cave.matches(b, '', { values: { color: ['blanc'] } }), cave.matches(b, '', { due: true })], [true, false, true]);
});
await test('filters: the values in the cellar, once each whatever the capitals, accents and spaces', () => {
  const c = cave.createCellar(1, 8);
  equal(cave.filterChoices(c), { color: [], appellation: [], producer: [], vintage: [], grape: [], pairing: [], town: [] });
  cave.addBottles(c, { name: 'A', color: 'blanc', appellation: 'Côte Fictive', producer: 'Domaine  Exemple', vintage: 2019, town: 'Ville', pairings: 'Poisson et fromages' });
  cave.addBottles(c, { name: 'B', color: 'rouge', appellation: 'cote fictive', producer: 'domaine exemple', vintage: 2021, pairings: 'Agneau, poisson' });
  const [gone] = cave.addBottles(c, { name: 'C', color: 'rose', appellation: 'Bue', vintage: 2000 });
  cave.drinkBottle(c, gone.id);
  const choices = cave.filterChoices(c);
  equal(Object.keys(choices), cave.FILTERS);
  equal(cave.FILTERS.map((filter) => choices[filter].map(({ key }) => key)),
    [['rouge', 'blanc'], ['cote fictive'], ['domaine exemple'], ['2021', '2019'], [], ['agneau', 'fromages', 'poisson'], ['ville']]);
  equal(choices.pairing.map(({ name }) => name), ['Agneau', 'Fromages', 'Poisson']);
});
await test('filters: one value of each filter is enough, and every filter counts', () => {
  const c = cave.createCellar(1, 8);
  cave.addBottles(c, { name: 'A', color: 'blanc', appellation: 'Une', vintage: 2019, pairings: 'Poisson, fromage' });
  cave.addBottles(c, { name: 'B', color: 'rouge', appellation: 'Deux', vintage: 2019, town: 'Ville' });
  cave.addBottles(c, { name: 'C', color: 'rouge', appellation: '', vintage: null });
  const find = (values, query = '') => cave.stock(c).filter((b) => cave.matches(b, query, { values })).map(({ name }) => name).join('');
  equal([find({}), find({ appellation: [] }), find({ appellation: ['une'] }), find({ appellation: ['une', 'deux'] })], ['ABC', 'ABC', 'A', 'AB']);
  equal([find({ vintage: ['2019'], color: ['rouge'] }), find({ pairing: ['fromage'] }), find({ town: ['ville'], color: ['blanc'] })], ['B', 'A', '']);
  equal([find({ vintage: ['2019'] }, 'poisson'), find({ color: ['rouge'] }, 'poisson')], ['A', '']);
});
await test('food pairings are split into dishes', () => {
  const cases = {
    'Agneau rôti, gibier et fromages affinés.': ['Agneau rôti', 'Gibier', 'Fromages affinés'],
    "Avec de l'agneau ; les viandes rouges / du canard": ['Agneau', 'Viandes rouges', 'Canard'],
    'Red meat, game and cheese': ['Red meat', 'Game', 'Cheese'],
    'Fruits de mer (huîtres), etc.': ['Fruits de mer', 'Huîtres'],
    'Pot-au-feu - omelette': ['Pot-au-feu', 'Omelette'],
    'Laitue, étuvée de légumes': ['Laitue', 'Étuvée de légumes'],
    ' , 12 ; ': [],
  };
  for (const [text, expected] of Object.entries(cases)) equal(cave.dishes(text), expected);
  equal([cave.dishes(null), cave.dishes(undefined)], [[], []]);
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
await test('a drunk bottle has an occasion, apart from the impressions, corrected later', () => {
  const c = cave.createCellar(1, 8);
  const [a] = cave.addBottles(c, wine);
  cave.drinkBottle(c, a.id, 4, 'Bon', '2026-02-28', ' Noël ');
  equal([a.comment, a.occasion], ['Bon', 'Noël']);
  cave.changeDrinkDate(c, a.id, '2026-02-27');
  equal(a.occasion, 'Noël');
  cave.changeDrinkDate(c, a.id, '2026-02-27', 'Mariage');
  equal([a.comment, a.occasion, a.rating, a.consumedAt], ['Bon', 'Mariage', 4, '2026-02-27T12:00:00.000Z']);
});
await test('a given bottle leaves the cellar without counting as drunk', () => {
  const c = cave.createCellar(1, 8);
  const [a, b, untouched] = cave.addBottles(c, wine, 3, first(c));
  cave.giveBottle(c, a.id, ' Camille ', ' Anniversaire ', '2026-02-28');
  cave.drinkBottle(c, b.id, 4, 'Bon');
  const [{ stock, drunk, given }] = cave.wines(c);
  equal([stock.length, drunk.map((x) => x.id), given.map((x) => x.id), cave.averageRating(drunk).count], [1, [b.id], [a.id], 1]);
  equal([a.position, a.givenTo, a.occasion, a.rating, cave.history(c).length], [null, 'Camille', 'Anniversaire', null, 2]);
  cave.changeGift(c, a.id, '', 'Mariage', '2026-01-31');
  equal([a.givenTo, a.occasion, a.consumedAt, a.given], ['', 'Mariage', '2026-01-31T12:00:00.000Z', true]);
  throws(() => cave.changeGift(c, a.id, '', '', '2999-01-01'), 'drinkDate');
  throws(() => cave.giveBottle(c, untouched.id, '', '', '2999-01-01'), 'drinkDate');
  equal([a.occasion, untouched.given], ['Mariage', undefined]);
  throws(() => cave.changeGift(c, b.id, '', '', '2026-01-31'), 'noBottle');
  throws(() => cave.giveBottle(c, a.id), 'alreadyDrunk');
  // A wine with nothing but a given bottle is still shown and exported.
  for (const x of [b, untouched]) cave.deleteBottle(c, x.id);
  equal([cave.wines(c).length, cave.parseBackup(JSON.stringify(cave.backup(c))).bottles[0].given], [1, true]);
});
await test('two devices give the same id to the same new wine, whatever else they hold', () => {
  const [a, b] = ['Autre vin', 'Encore un autre'].map((name) => {
    const c = cave.createCellar(1, 8);
    cave.addBottles(c, { ...wine, name });
    const [bottle] = cave.addBottles(c, wine);
    return bottle.wineId;
  });
  equal(a, b);
});
await test('a day is the one of the device, and today keeps the time', () => {
  equal([cave.localDay(new Date(2026, 0, 5)), cave.localDay(new Date(2026, 11, 31, 23, 59))], ['2026-01-05', '2026-12-31']);
  const c = cave.createCellar(1, 8);
  const [a] = cave.addBottles(c, wine);
  const before = new Date().toISOString();
  cave.drinkBottle(c, a.id, null, '', cave.localDay());
  equal(a.consumedAt >= before && a.consumedAt <= new Date().toISOString(), true);
});
await test('what is read on a label never replaces half of a known drinking window', () => {
  for (const known of [{ drinkFrom: 2024 }, { drinkTo: 2030 }]) {
    const c = cave.createCellar(1, 8);
    const [a] = cave.addBottles(c, { ...wine, ...known });
    cave.addBottles(c, { ...wine, drinkFrom: 2025, drinkTo: 2028, alcohol: 13 }, 1, null, ['drinkFrom', 'drinkTo', 'alcohol']);
    const [{ drinkFrom, drinkTo, alcohol }] = c.wines.filter((w) => w.id === a.wineId);
    equal([known, drinkFrom, drinkTo, alcohol], [known, known.drinkFrom ?? null, known.drinkTo ?? null, 13]);
  }
});
await test('an impossible alcohol content is left out', () => {
  const alcohol = (value) => { const c = cave.createCellar(1, 8); cave.addBottles(c, { ...wine, alcohol: value }); return c.wines[0].alcohol ?? null; };
  equal([-1, 0, 13.5, 100, 101].map(alcohol), [null, 0, 13.5, 100, null]);
});
const evening = { name: 'Vin du restaurant', color: 'blanc', vintage: '2020', price: '38', day: '2026-02-28', place: ' Chez Fictif ', occasion: ' Anniversaire ', rating: '4', comment: ' Très frais ' };
await test('a bottle drunk elsewhere is in the journal, but not in the cellar', () => {
  const c = cave.createCellar();
  const [mine] = cave.addBottles(c, wine);
  cave.drinkBottle(c, mine.id, 2);
  const b = cave.addOutside(c, evening);
  equal([cave.stock(c).length, cave.unplaced(c).length, cave.history(c).map((x) => x.name)], [0, 0, ['Château Test', 'Vin du restaurant']]);
  equal([b.outside, b.place, b.occasion, b.rating, b.comment, b.consumedAt, b.price, b.position], [true, 'Chez Fictif', 'Anniversaire', 4, 'Très frais', '2026-02-28T12:00:00.000Z', 38, null]);
  equal(cave.wines(c).map((v) => [v.wine.name, v.drunk.length, v.outside.length]), [['Château Test', 1, 0], ['Vin du restaurant', 0, 1]]);
  // The same wine, also in the cellar: one wine, counted apart.
  cave.addOutside(c, { ...wine, day: cave.localDay() });
  equal(cave.wines(c).map((v) => [v.drunk.length, v.outside.length]), [[1, 1], [0, 1]]);
  equal(cave.history(c).find((x) => x.outside && x.name === 'Château Test').rating, null);
  // It cannot be put back where it never was. Nothing is kept of what is refused.
  throws(() => cave.putBack(c, b.id), 'noBottle');
  for (const day of ['', '2999-01-01', '2026-02-30']) throws(() => cave.addOutside(cave.createCellar(), { ...evening, day }), 'drinkDate');
  throws(() => cave.addOutside(c, { ...evening, name: ' ' }), 'nameRequired');
  cave.deleteBottle(c, b.id);
  equal(cave.wines(c).length, 1);
});
await test('correcting a bottle drunk elsewhere leaves the cellar alone, unless asked', () => {
  const c = cave.createCellar();
  const [mine] = cave.addBottles(c, { ...wine, price: '10', notes: 'Cave' });
  const b = cave.addOutside(c, { ...evening, ...wine, price: '38' });
  equal(b.wineId, mine.wineId);
  // Another vintage, for this one only: it gets a wine of its own.
  cave.changeOutside(c, b.id, { ...evening, ...wine, vintage: '2018', place: 'Ailleurs', rating: '', day: '2026-03-01' });
  const seen = () => cave.history(c)[0];
  equal([seen().vintage, seen().place, seen().rating, seen().consumedAt, cave.stock(c)[0].vintage], [2018, 'Ailleurs', null, '2026-03-01T12:00:00.000Z', 2019]);
  cave.changeOutside(c, b.id, { ...evening, ...wine });
  // For all the bottles: the wine is corrected, but the price and the notes of each side stay.
  cave.changeOutside(c, b.id, { ...evening, ...wine, producer: 'Domaine Fictif', price: '45', notes: 'Carte' }, true);
  equal([cave.stock(c)[0].producer, cave.stock(c)[0].price, cave.stock(c)[0].notes, seen().price], ['Domaine Fictif', 10, 'Cave', 45]);
  cave.updateBottle(c, mine.id, { price: '12', notes: 'Offre' }, true);
  equal([seen().price, seen().notes, cave.stock(c)[0].price], [45, 'Carte', 12]);
  const before = b.updatedAt;
  cave.changeOutside(c, b.id, { ...seen(), day: '2026-02-28' });
  equal(b.updatedAt, before); // nothing changed, nothing to send
  throws(() => cave.changeOutside(c, mine.id, evening), 'noBottle');
});
await test('a wine drunk elsewhere is by the glass when there is less than in the smallest bottle', () => {
  const c = cave.createCellar();
  const glass = (size) => cave.isGlass(cave.addOutside(c, { ...evening, size }));
  equal([cave.GLASS, '5', '18.6', '18.7', 20, 75, '', 0].map(glass), [true, true, true, false, false, false, false, false]);
  // A small bottle of the cellar is not a glass, even once drunk.
  const [mine] = cave.addBottles(c, { ...wine, size: 10 });
  cave.drinkBottle(c, mine.id);
  equal(cave.isGlass(mine), false);
});
await test('the wines of the same day, place and occasion make an outing', () => {
  const c = cave.createCellar();
  const visit = { ...evening, place: 'Domaine Fictif', occasion: 'Visite' };
  const a = cave.addOutside(c, visit);
  const other = cave.addOutside(c, { ...visit, name: 'Autre jour', day: '2026-02-27' });
  const b = cave.addOutside(c, { ...visit, name: 'Deuxième', place: ' domaine  fictif', occasion: 'VISITE' });
  // One's own bottle, brought there. The one given away, or drunk at home, is not of the outing.
  const [mine, given, home] = cave.addBottles(c, wine, 3);
  cave.drinkBottle(c, mine.id, null, '', evening.day, 'Visite', { place: 'Domaine Fictif' });
  cave.giveBottle(c, given.id, 'Camille', 'Visite', evening.day);
  cave.drinkBottle(c, home.id, null, '', evening.day, 'Visite');
  const seen = () => [...cave.outings(c).values()].map((o) => [o.day, o.place, o.occasion, o.bottles.map((x) => x.id)]);
  equal(seen(), [['2026-02-27', 'Domaine Fictif', 'Visite', [other.id]], ['2026-02-28', 'Domaine Fictif', 'Visite', [a.id, b.id, mine.id]]]);
  // In the journal, they are together. A single wine stays among the others, and a search only leaves what it found.
  const parts = (keep = () => true) => cave.byOuting(c, cave.history(c).filter(keep)).map(({ outing, bottles }) => [outing?.bottles.length ?? 0, bottles.map((x) => x.id)]);
  equal(parts(), [[3, [a.id, b.id, mine.id]], [0, [given.id, home.id, other.id]]]);
  equal(parts((x) => x.id === b.id), [[3, [b.id]]]);
  equal(parts((x) => x.id !== a.id && x.id !== given.id), [[3, [b.id, mine.id]], [0, [home.id, other.id]]]);
  cave.deleteBottle(c, b.id);
  cave.deleteBottle(c, mine.id);
  equal(parts(), [[0, [a.id, given.id, home.id, other.id]]]);
});
await test('an outing is corrected for all its wines, and for them only', () => {
  const c = cave.createCellar();
  const [a, b] = ['Un', 'Deux'].map((name) => cave.addOutside(c, { ...evening, name }));
  const other = cave.addOutside(c, { ...evening, occasion: 'Autre' });
  const key = cave.outingKey(a);
  const before = [a, b, other].map((x) => x.updatedAt);
  cave.changeOuting(c, key, { day: evening.day, place: 'Chez Fictif', occasion: 'Anniversaire' });
  equal([a, b, other].map((x) => x.updatedAt), before); // nothing changed, nothing to send
  cave.changeOuting(c, key, { day: '2026-03-01', place: ' Ailleurs ', occasion: '' });
  equal([a, b].map((x) => [x.consumedAt, x.place, x.occasion, x.rating, x.comment, x.outside]), Array(2).fill(['2026-03-01T12:00:00.000Z', 'Ailleurs', '', 4, 'Très frais', true]));
  equal([other.place, other.occasion, other.updatedAt], ['Chez Fictif', 'Autre', before[2]]);
  throws(() => cave.changeOuting(c, key, evening), 'noOuting'); // it is another one now
  throws(() => cave.changeOuting(c, cave.outingKey(a), { ...evening, day: '2999-01-01' }), 'drinkDate');
});
const dinner = { day: '2026-03-07', place: ' Chez Camille ', occasion: ' Dîner ' };
await test('a bottle taken along leaves its slot, and is neither in the cellar nor in the journal', () => {
  const c = cave.createCellar(1, 8);
  const [a, b] = cave.addBottles(c, wine, 2, first(c));
  cave.takeAlong(c, a.id, dinner);
  equal([a.position, a.away, a.consumedAt], [null, { day: '2026-03-07', place: 'Chez Camille', occasion: 'Dîner' }, undefined]);
  equal([cave.stock(c).map((x) => x.id), cave.unplaced(c).length, cave.history(c).length, cave.away(c).map((x) => [x.id, x.name])], [[b.id], 0, 0, [[a.id, 'Château Test']]]);
  equal(cave.wines(c).map((v) => [v.stock.length, v.away.length, v.drunk.length]), [[1, 1, 0]]);
  // Its slot is free for another one.
  cave.moveBottle(c, b.id, first(c));
  equal([cave.stock(c)[0].position, cave.away(c).length], [first(c), 1]);
  // The same meal again changes nothing, so that nothing is sent.
  const before = a.updatedAt;
  cave.takeAlong(c, a.id, dinner);
  equal(a.updatedAt, before);
  cave.takeAlong(c, a.id);
  equal([a.updatedAt > before, cave.awayFor(cave.away(c)[0])], [true, { day: '', place: '', occasion: '' }]);
  for (const day of ['2026-02-30', 'demain', '2026-3-7']) throws(() => cave.takeAlong(c, a.id, { day }), 'mealDate');
  cave.takeAlong(c, a.id, { day: '2999-01-01' }); // a meal to come
  cave.drinkBottle(c, b.id);
  throws(() => cave.takeAlong(c, b.id, dinner), 'alreadyDrunk');
  // A wine whose only bottle is away is still known.
  cave.deleteBottle(c, b.id);
  equal(cave.wines(c).map((v) => [v.stock.length, v.away.length]), [[0, 1]]);
  cave.deleteBottle(c, a.id);
  equal([cave.away(c).length, cave.wines(c).length], [0, 0]);
});
await test('a bottle taken along is then drunk, given or brought back', () => {
  const c = cave.createCellar(1, 8);
  const [a, b, d] = cave.addBottles(c, wine, 3, first(c));
  for (const { id } of [a, b, d]) cave.takeAlong(c, id, dinner);
  cave.drinkBottle(c, a.id, 5, 'Parfait', '2026-03-07', 'Dîner', { place: ' Chez Camille ' });
  equal([a.away, a.place, a.occasion, a.rating, a.consumedAt, cave.isOutside(a)], [undefined, 'Chez Camille', 'Dîner', 5, '2026-03-07T12:00:00.000Z', false]);
  cave.giveBottle(c, b.id, 'Camille', 'Dîner', '2026-03-07');
  equal([b.away, b.place, b.given], [undefined, undefined, true]);
  equal(cave.wines(c).map((v) => [v.stock.length, v.away.length, v.drunk.length, v.given.length, v.outside.length]), [[0, 1, 1, 1, 0]]);
  cave.putBack(c, d.id);
  equal([d.away, d.position, cave.unplaced(c).map((x) => x.id)], [undefined, null, [d.id]]);
  throws(() => cave.putBack(c, d.id), 'noBottle');
  // Recorded as drunk by mistake: nothing is left of the meal.
  cave.putBack(c, a.id);
  equal([a.place, a.away, cave.unplaced(c).length], [undefined, undefined, 2]);
});
await test('the day of the meal is suggested once it has come, and the next meal is first', () => {
  const c = cave.createCellar();
  const [a, b, d] = cave.addBottles(c, wine, 3);
  equal(cave.leavingDay(a), cave.localDay());
  cave.takeAlong(c, a.id);
  cave.takeAlong(c, b.id, { day: '2999-01-01' });
  cave.takeAlong(c, d.id, dinner);
  equal([a, b, d].map(cave.leavingDay), [cave.localDay(), cave.localDay(), '2026-03-07']);
  equal(cave.away(c).map((x) => x.id), [d.id, b.id, a.id]);
  // Whatever a file holds, it is only text.
  for (const away of ['x', { day: 3, place: {}, occasion: null }, { day: '2026-02-30' }]) equal(cave.awayFor({ away }), { day: '', place: '', occasion: '' });
});
await test('the dishes eaten with a bottle are told and corrected, without changing the advice for its wine', () => {
  const c = cave.createCellar();
  const [a, b] = cave.addBottles(c, { ...wine, pairings: 'Fromages' }, 2);
  cave.drinkBottle(c, a.id, 3, 'Bon', '2026-02-28', 'Noël', { dishes: ' Gigot, gratin ' });
  equal([a.dishes, 'place' in a, cave.history(c)[0].pairings], ['Gigot, gratin', false, 'Fromages']);
  const told = { day: '2026-02-28', occasion: 'Noël', rating: '3', comment: 'Bon', dishes: 'Gigot, gratin', place: '' };
  const before = a.updatedAt;
  cave.changeDrink(c, a.id, told);
  equal(a.updatedAt, before); // nothing changed, nothing to send
  cave.changeDrink(c, a.id, { ...told, day: '2026-03-01', occasion: '', rating: '5', comment: ' Très bon ', dishes: ' Agneau ', place: ' Au jardin ' });
  equal([a.consumedAt, a.occasion, a.rating, a.comment, a.dishes, a.place, cave.isOutside(a)], ['2026-03-01T12:00:00.000Z', '', 5, 'Très bon', 'Agneau', 'Au jardin', false]);
  cave.changeDrink(c, a.id, { ...told, rating: '' });
  equal([a.rating, a.dishes], [null, 'Gigot, gratin']);
  throws(() => cave.changeDrink(c, b.id, told), 'noBottle'); // still in the cellar
  cave.putBack(c, a.id);
  equal([a.dishes, a.place], [undefined, undefined]);
  // An earlier version, which puts it back, leaves the dishes in it: they are not those of the next meal, nor of a gift.
  a.dishes = 'Agneau';
  cave.giveBottle(c, a.id, 'Camille');
  equal(a.dishes, undefined);
  throws(() => cave.changeDrink(c, a.id, told), 'noBottle');
  // Drunk elsewhere.
  const o = cave.addOutside(c, { ...evening, dishes: ' Huîtres ' });
  equal(o.dishes, 'Huîtres');
  cave.changeOutside(c, o.id, { ...evening, dishes: 'Sole' });
  equal([o.dishes, cave.parseBackup(JSON.stringify(cave.backup(c))).bottles.find((x) => x.id === o.id).dishes], ['Sole', 'Sole']);
});
await test('the screen takes the color filtered, if there is only one', () => {
  equal([{}, { values: {} }, { values: { color: [] } }, { values: { color: ['blanc'], town: ['x'] } }, { values: { color: ['blanc', 'rouge'] } }].map(cave.filteredColor), ['', '', '', 'blanc', '']);
});
await test('the journal is searched and filtered by the wine and by what was told of the bottle', () => {
  const c = cave.createCellar();
  const [a, b, d] = cave.addBottles(c, wine, 3);
  cave.drinkBottle(c, a.id, 4, 'Très bon', '2024-12-25', 'Noël', { place: 'Chez Camille', dishes: 'Gigot, gratin' });
  cave.giveBottle(c, b.id, 'Camille', 'Anniversaire', '2025-03-01');
  Object.assign(b, { place: 'Ailleurs', dishes: 'Sole' }); // left by an earlier version: never shown
  cave.addOutside(c, { ...evening, day: '2025-06-01', dishes: 'Huîtres' });
  const find = (query, values = {}) => cave.history(c).filter((x) => cave.matchesGone(x, query, { values }, x.consumedAt.slice(0, 4))).map((x) => (x.given ? 'given' : x.outside ? 'outside' : 'drunk'));
  equal(['', 'camille', 'gigot', 'noel 2024', 'tres frais', 'chateau test', 'sole', 'ailleurs', 'camille 2023'].map((q) => find(q)),
    [['outside', 'given', 'drunk'], ['given', 'drunk'], ['drunk'], ['drunk'], ['outside'], ['given', 'drunk'], [], [], []]);
  const choices = cave.filterChoices(c, true);
  equal(['outcome', 'rating', 'year', 'place', 'occasion', 'dish', 'recipient', 'color'].map((filter) => choices[filter].map(({ name }) => name)),
    [['drunk', 'given', 'outside'], ['4'], ['2025', '2024'], ['Chez Camille', 'Chez Fictif'], ['Anniversaire', 'Noël'], ['Gigot', 'Gratin', 'Huîtres'], ['Camille'], ['rouge', 'blanc']]);
  equal(find('', { outcome: ['given'] }), ['given']);
  equal(find('', { outcome: ['given', 'outside'], year: ['2025'] }), ['outside', 'given']);
  equal([find('', { rating: ['4'] }), find('', { dish: ['gratin'] }), find('camille', { rating: ['4'] }), find('', { rating: [] }).length], [['outside', 'drunk'], ['drunk'], ['drunk'], 3]);
  // What was told of a bottle does not help to find its wine in the cellar, nor the other way round.
  equal([cave.matches(cave.history(c)[2], 'gigot'), cave.filterChoices(c).year, cave.filterChoices(c).color.length, cave.stock(c).map((x) => x.id)], [false, undefined, 1, [d.id]]);
});
await test('a bottle taken along is kept by backups and merges, and an earlier version can place it', () => {
  const c = cave.createCellar(1, 8);
  const [a, b] = cave.addBottles(c, wine, 2, first(c));
  const other = structuredClone(c);
  cave.takeAlong(c, a.id, dinner);
  for (const state of [cave.merge(c, other), cave.merge(other, c), cave.parseBackup(JSON.stringify(cave.backup(c)))]) {
    equal([state.version, cave.away(state).map((x) => cave.awayFor(x).place), cave.stock(state).length], [2, ['Chez Camille'], 1]);
  }
  // An earlier version only sees an unplaced bottle, and leaves "away" in it.
  a.position = first(c);
  equal([cave.away(c).length, cave.stock(c).length], [0, 2]);
  cave.moveBottle(c, a.id, null);
  equal([a.away, cave.unplaced(c).length], [undefined, 1]);
  // The same when another bottle takes its slot, by a move or by a merge.
  Object.assign(a, { away: dinner, position: first(c) });
  cave.moveBottle(c, b.id, null);
  cave.moveBottle(c, b.id, first(c));
  equal([a.away, a.position], [undefined, null]);
  Object.assign(a, { away: dinner, position: first(c), updatedAt: '2020-01-01T00:00:00.000Z' });
  cave.repair(c);
  equal([a.away, cave.unplaced(c).map((x) => x.id)], [undefined, [a.id]]);
});
await test('a bottle drunk elsewhere is kept by backups, merges, and versions that do not know it', () => {
  const c = cave.createCellar();
  const b = cave.addOutside(c, evening);
  cave.setPhoto(c, b.wineId, 'front', 'a'.repeat(64));
  const other = structuredClone(c);
  cave.addOutside(other, { ...evening, name: 'Autre vin', place: 'Chez Camille' });
  cave.addOutside(c, { ...evening, name: 'Troisième vin' });
  for (const state of [cave.merge(c, other), cave.merge(other, c)]) equal(cave.history(state).map((x) => x.place).sort(), ['Chez Camille', 'Chez Fictif', 'Chez Fictif']);
  const saved = cave.parseBackup(JSON.stringify(cave.backup(c)));
  equal([saved.version, saved.bottles.filter(cave.isOutside).length, saved.photos.length, [...cave.usedPhotos(saved)].length], [2, 2, 1, 1]);
  // An earlier version puts it in the cellar: it is one of its bottles, then drunk as such.
  delete b.consumedAt;
  equal([cave.stock(c).length, cave.wines(c)[0].outside.length], [1, 0]);
  cave.drinkBottle(c, b.id);
  equal([b.outside, b.place, cave.wines(c)[0].drunk.length], [undefined, undefined, 1]);
});
await test('a bottle drunk or given by mistake comes back, unplaced, on every device', () => {
  const c = cave.createCellar(1, 8);
  const [a, b] = cave.addBottles(c, { ...wine, price: 12 }, 2, first(c));
  const before = structuredClone(c.bottles);
  cave.drinkBottle(c, a.id, 4, 'Bon', cave.localDay(), 'Noël');
  cave.giveBottle(c, b.id, 'Camille', 'Mariage');
  const other = structuredClone(c);
  const gone = a.updatedAt;
  for (const x of [a, b]) cave.putBack(c, x.id);
  equal(a.updatedAt > gone, true); // more recent than the change it undoes, even within the same millisecond
  equal(c.bottles.map((x) => ({ ...x, updatedAt: '' })), before.map((x) => ({ ...x, position: null, updatedAt: '' })));
  for (const merged of [cave.merge(other, c), cave.merge(c, other)]) equal([cave.stock(merged).length, cave.history(merged).length], [2, 0]);
  throws(() => cave.putBack(c, a.id), 'noBottle');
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
    equal([c.bottles.length, c.wines.length, c.bottles[0].price], [4, 4, 12.5]);
    const { producer, appellation, notes, vintage, drinkFrom, drinkTo, color } = cave.stock(c)[0];
    equal([producer, appellation, notes, vintage, drinkFrom, drinkTo, color],
      ['Domaine Exemple', 'Appellation test', 'Été, « guillemets »', 2019, 2024, 2030, 'rouge']);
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
  equal([cave.stock(m)[0].name, cave.stock(m)[0].cepage, m.achats.length], ['Modifié', 'Merlot', 2]);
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

await test('every change is dated after what it replaces, and wins the merge', () => {
  const late = '2999-01-01T00:00:00.000Z'; // the other phone's clock is ahead
  const changes = {
    update: ([a], c) => { cave.updateBottle(c, a.id, { ...wine, name: 'Corrigé' }); return [a]; },
    move: ([a], c) => { cave.moveBottle(c, a.id, { ...first(c), slot: 5 }); return [a]; },
    unplace: ([a], c) => { cave.moveBottle(c, a.id, null); return [a]; },
    swap: ([a, b], c) => { cave.moveBottle(c, a.id, b.position); return [a, b]; },
    drink: ([a], c) => { cave.drinkBottle(c, a.id); return [a]; },
    give: ([a], c) => { cave.giveBottle(c, a.id); return [a]; },
    putBack: ([a], c) => { cave.drinkBottle(c, a.id); cave.putBack(c, a.id); return [a]; },
    delete: ([a], c) => { cave.deleteBottle(c, a.id); return [a]; },
    resize: (_, c) => { cave.resizeLevel(c, c.shelves[0].id, 1, 6); return [c.shelves[0]]; },
    removeShelf: (_, c) => { cave.removeShelf(c, c.shelves[1].id); return [c.shelves[1]]; },
  };
  for (const [name, change] of Object.entries(changes)) {
    const c = cave.createCellar(2, 8);
    const bottles = cave.addBottles(c, wine, 2, first(c));
    for (const item of [...c.shelves, ...c.bottles]) item.updatedAt = late;
    const stale = structuredClone(c);
    const changed = change(bottles, c);
    equal([name, changed.every((item) => item.updatedAt > late)], [name, true]);
    const expected = cave.canonical(cave.merge(c, c));
    equal([name, cave.canonical(cave.merge(c, stale)) === expected, cave.canonical(cave.merge(stale, c)) === expected], [name, true, true]);
  }
});
await test('merge: the last bottle placed keeps the slot, a slot that does not exist is left', () => {
  const at = (id, updatedAt, slot = 0) => ({ wineId: 'w', id, updatedAt, position: { shelfId: 'initiale-0', level: 0, slot } });
  const placed = (...bottles) => {
    const c = { ...cave.createCellar(1, 8), wines: [{ ...wine, id: 'w', updatedAt: bottles[0].updatedAt }], bottles };
    return cave.stock(cave.merge(c, c)).filter((b) => b.position).map((b) => b.id);
  };
  const [old, recent] = ['2026-01-01T00:00:00.000Z', '2026-01-02T00:00:00.000Z'];
  equal(placed(at('a', old), at('b', recent)), ['b']);
  equal(placed(at('b', old), at('a', old)), ['a']);
  equal(placed(at('a', old, 7), at('b', old, 8), at('c', old, -1)), ['a']);
});
await test('every kind of damage in a backup is rejected', () => {
  const c = cave.createCellar(1, 8);
  c.shelves[0].levels = [1, cave.MAX_CAPACITY, 8, 8];
  const [bottle] = cave.addBottles(c, wine, 1, first(c));
  cave.drinkBottle(c, cave.addBottles(c, wine)[0].id);
  const load = (damage) => { const copy = structuredClone(c); damage(copy); return cave.parseBackup(JSON.stringify(copy)); };
  equal(load(() => {}).bottles[0].id, bottle.id);
  const damages = [
    (d) => { d.shelves = {}; }, (d) => { d.bottles = null; }, (d) => { d.shelves[0] = null; }, (d) => { d.bottles[0] = null; },
    ...['', 7, undefined].flatMap((id) => [(d) => { d.shelves[0].id = id; }, (d) => { d.bottles[0].id = id; }, (d) => { d.bottles[0].position.shelfId = id; }]),
    ...['2026-01-01', 'hier', '2026-99-01T00:00:00.000Z', 5].flatMap((date) => [
      (d) => { d.shelves[0].updatedAt = date; }, (d) => { d.bottles[0].updatedAt = date; }, (d) => { d.bottles[1].consumedAt = date; }]),
    (d) => { d.shelves[0].name = 1; }, (d) => { d.wines[0].name = null; }, (d) => { d.wines[0].color = 'vert'; },
    (d) => { d.wines = undefined; }, (d) => { d.wines = []; }, (d) => { d.wines[0] = null; }, (d) => { d.wines[0].id = ''; }, (d) => { d.wines[0].updatedAt = 'hier'; },
    (d) => { d.wines[0].drinkFrom = 'tôt'; }, (d) => { d.wines[0].drinkTo = 'tard'; }, (d) => { d.bottles[1].wineId = 'x'; },
    (d) => { d.shelves[0].levels = 8; },
    ...[0, cave.MAX_CAPACITY + 1, 2.5, '8'].map((n) => (d) => { d.shelves[0].levels[2] = n; }),
    (d) => { d.bottles[0].position.level = '0'; }, (d) => { d.bottles[0].position.slot = 0.5; },
    (d) => { d.bottles[0].price = '12'; }, (d) => { d.wines[0].vintage = 'vieux'; },
  ];
  for (const damage of damages) throws(() => load(damage), 'invalidBackup');
});
await test('limits: quantity, capacity and slots', () => {
  const c = cave.createCellar(1, 8);
  equal(cave.addBottles(c, wine, 100).length, 100);
  for (const n of [101, 1.5, -1]) throws(() => cave.addBottles(c, wine, n), 'quantity');
  const shelfId = c.shelves[0].id;
  for (const n of [1, cave.MAX_CAPACITY, 8]) cave.resizeLevel(c, shelfId, 0, n);
  for (const n of [cave.MAX_CAPACITY + 1, 2.5]) throws(() => cave.resizeLevel(c, shelfId, 0, n), 'capacity');
  const [{ id }] = c.bottles;
  for (const wrong of [{ slot: 8 }, { slot: -1 }, { level: cave.LEVELS }]) throws(() => cave.moveBottle(c, id, { ...first(c), ...wrong }), 'noSlot');
  throws(() => cave.moveBottle(c, id, { ...first(c), shelfId: 'x' }), 'noShelf');
  throws(() => cave.moveBottle(c, 'x', null), 'noBottle');
  cave.moveBottle(c, id, first(c));
  cave.moveBottle(c, id, { ...first(c), slot: 7 });
  throws(() => cave.resizeLevel(c, shelfId, 0, 7), 'levelInUse');
  equal(cave.address(c, c.bottles[0].position), 'A-1-08');
  equal(cave.address(c, { ...first(c), shelfId: 'x' }), null);
});
await test('a wine is found by the words of its name, estate, appellation or vintage', () => {
  const known = { name: 'Côte Fictive', producer: 'Domaine Imaginaire', appellation: 'Sancerre', vintage: 2019 };
  equal(['', 'cote', 'IMAGINAIRE 2019', 'sancerre fict', 'cote 2020', 'merlot'].map((query) => cave.isNamed(known, query)), [true, true, true, true, false, false]);
  equal(cave.isNamed({ ...known, vintage: null }, 'null'), false);
});
await test('drink soon: until the end of next year', () => {
  equal([2029, 2030, 2031, 2032, null].map((drinkTo) => cave.isDue({ drinkTo }, 2030)), [true, true, true, false, false]);
  const b = { ...wine, drinkTo: null };
  equal([cave.matches(b, ''), cave.matches(b, '', { due: true }), cave.matches(b, '', { values: { color: ['rouge'] } }), cave.matches(b, 'test absent')], [true, false, true, false]);
});
await test('typed values are cleaned', () => {
  const c = cave.createCellar(1, 8);
  const [{ id }] = cave.addBottles(c, { name: ' Vin ', vintage: '2019', price: '12.5', drinkFrom: '', drinkTo: 'bientôt', color: 'vert' });
  const [b] = cave.stock(c);
  equal([b.name, b.vintage, b.price, b.drinkFrom, b.drinkTo, b.color, b.notes], ['Vin', 2019, 12.5, null, null, 'autre', '']);
  cave.updateBottle(c, id, { name: 'Vin', price: null, vintage: '0' });
  equal([cave.stock(c)[0].price, cave.stock(c)[0].vintage], [null, 0]);
});
await test('free slots start from the chosen one, history from the latest', () => {
  const c = cave.createCellar(1, 2);
  equal(cave.freeSlots(c, { ...first(c), level: 3, slot: 1 }).slice(0, 2).map((p) => cave.address(c, p)), ['A-4-02', 'A-1-01']);
  const [a, b] = cave.addBottles(c, wine, 2);
  cave.drinkBottle(c, a.id);
  cave.drinkBottle(c, b.id);
  a.consumedAt = '2026-01-01T00:00:00.000Z';
  b.consumedAt = '2026-01-02T00:00:00.000Z';
  equal(cave.history(c).map((x) => x.id), [b.id, a.id]);
  c.bottles.reverse();
  equal(cave.history(c).map((x) => x.id), [b.id, a.id]);
  equal(cave.createCellar(28).shelves.slice(25).map((s) => s.name), ['Z', 'E27', 'E28']);
});
await test('an invalid rating is ignored, and stays in the data', () => {
  equal([1, 5, 0, 6, -1, 2.5, 1e9, '3', null, undefined].map((rating) => cave.stars({ rating })), [1, 5, 0, 0, 0, 0, 0, 0, 0, 0]);
  const c = cave.createCellar(1, 8);
  const [b] = cave.addBottles(c, wine);
  cave.drinkBottle(c, b.id, 4);
  b.rating = -1;
  equal(cave.parseBackup(JSON.stringify(c)).bottles[0].rating, -1);
});
await test('named cellars: name, branch name and identity', () => {
  equal(['Maison de campagne', 'Été 2030 !', '  ', '🍷'].map(cave.slug), ['maison-de-campagne', 'ete-2030', 'cave', 'cave']);
  throws(() => cave.createNamedCellar('  '), 'cellarName');
  const c = cave.createNamedCellar('  Chalet   du lac ');
  equal([c.cellar.name, c.shelves.length, cave.parseBackup(JSON.stringify(c)).cellar.name], ['Chalet du lac', 1, 'Chalet du lac']);
  for (const cellar of [null, {}, { ...c.cellar, name: 2 }, { ...c.cellar, updatedAt: 'x' }]) {
    throws(() => cave.parseBackup(JSON.stringify({ ...c, cellar })), 'invalidBackup');
  }
  const other = cave.createNamedCellar('Autre');
  equal([cave.adopt(other, c).cellar.name, cave.adopt(other, cave.createCellar()).cellar], ['Chalet du lac', undefined]);
});
await test('merge: the latest name of a cellar wins, a deletion is kept', () => {
  const a = cave.createCellar(1, 8);
  const b = structuredClone(a);
  cave.renameCellar(a, 'Ancien');
  a.cellar.updatedAt = '2026-01-01T00:00:00.000Z';
  cave.renameCellar(b, 'Récent');
  equal([cave.merge(a, b).cellar.name, cave.merge(b, a).cellar.name], ['Récent', 'Récent']);
  const c = structuredClone(b);
  cave.deleteCellar(c);
  equal([Boolean(cave.merge(c, b).cellar.deletedAt), Boolean(cave.merge(b, c).cellar.deletedAt)], [true, true]);
});
await test('replacing by a file made by hand hides no bottle', () => {
  const file = cave.createCellar(1, 8);
  const [a, b, c] = cave.addBottles(file, wine, 3, first(file));
  b.position = { ...a.position }; // the same slot twice
  c.position = { shelfId: 'unknown', level: 0, slot: 0 };
  const state = cave.adopt(cave.parseBackup(JSON.stringify(file)), cave.createCellar(1, 8));
  const onMap = cave.freeSlots(cave.createCellar(1, 8)).length - cave.freeSlots(state).length;
  equal([cave.stock(state).length, onMap, cave.unplaced(state).length], [3, 1, 2]);
});
await test('replacing by a consistent file changes nothing in it', () => {
  const file = cave.createCellar(2, 8);
  for (let i = 0; i < 4; i++) cave.addBottles(file, { ...wine, name: `Vin ${4 - i}` }, 3, i ? null : first(file));
  const before = JSON.stringify(file);
  const state = cave.adopt(cave.parseBackup(before), cave.createCellar(1, 8));
  equal([state.bottles, state.wines, state.shelves], [file.bottles, file.wines, file.shelves]);
  equal(JSON.stringify(file), before);
});
await test('the bottle of each slot', () => {
  const state = cave.createCellar(2, 8);
  const [a, b] = cave.addBottles(state, wine, 2, first(state));
  cave.drinkBottle(state, b.id);
  const bottleAt = cave.bottleFinder(state);
  equal([bottleAt(first(state)).name, bottleAt({ ...first(state), slot: 1 }), bottleAt({ ...first(state), shelfId: state.shelves[1].id })], [wine.name, undefined, undefined]);
  equal(bottleAt(first(state)).id, a.id);
});
await test('a drinking window cannot end before it starts', () => {
  const state = cave.createCellar(1, 8);
  throws(() => cave.addBottles(state, { ...wine, drinkFrom: 2035, drinkTo: 2030 }), 'drinkWindow');
  const [bottle] = cave.addBottles(state, { ...wine, drinkFrom: '2030', drinkTo: '2030' });
  throws(() => cave.updateBottle(state, bottle.id, { ...wine, drinkFrom: '2030', drinkTo: '2029' }), 'drinkWindow');
  cave.updateBottle(state, bottle.id, { ...wine, drinkFrom: '', drinkTo: '2029' });
  equal([state.wines[0].drinkFrom, state.wines[0].drinkTo], [null, 2029]);
  const [other] = cave.addBottles(state, wine);
  // Data already saved this way by an earlier version is still accepted.
  Object.assign(state.wines[0], { drinkFrom: 2035, drinkTo: 2030 });
  equal(cave.stock(cave.parseBackup(JSON.stringify(state))).length, 2);
  // One of its bottles can be changed alone, as the years are then not given. They are checked again once they are.
  cave.updateBottle(state, bottle.id, { price: '12' });
  equal([cave.stock(state).map((b) => b.price), state.wines[0].drinkFrom], [[12, null], 2035]);
  throws(() => cave.updateBottle(state, other.id, { price: '12', drinkFrom: '2035', drinkTo: '2030' }), 'drinkWindow');
  throws(() => cave.updateBottle(state, other.id, { price: '12', drinkFrom: '2040' }), 'drinkWindow');
});
await test('export: no deleted bottle or shelf, but consumed bottles and unknown sections are kept', () => {
  const state = { ...cave.createCellar(2, 8), purchases: [{ id: 'p1' }] };
  cave.addBottles(state, { name: 'Gardée', color: 'rouge' }, 3);
  cave.deleteBottle(state, state.bottles[0].id);
  cave.drinkBottle(state, state.bottles[1].id, 4, 'Bon');
  cave.removeShelf(state, state.shelves[1].id);
  const before = JSON.stringify(state);
  const file = cave.parseBackup(JSON.stringify(cave.backup(state)));
  equal([file.shelves.length, file.bottles.length, cave.history(file).length, file.purchases], [1, 2, 1, [{ id: 'p1' }]]);
  equal(JSON.stringify(file).includes('deletedAt'), false);
  equal(JSON.stringify(state), before);
  // Merged where the deletion is known, the file does not bring the bottle back.
  equal(cave.stock(cave.merge(file, state)).length, 1);
});
await test('wishlist: add, edit and remove, with the values checked', () => {
  const state = cave.createCellar(1, 8);
  equal([cave.wishes(state), 'wishes' in state], [[], false]);
  const wish = cave.addWish(state, { name: ' Rêve ', color: 'blanc', price: '20', where: ' Caviste ', quantity: '6', drinkTo: '2030' });
  equal([wish.name, wish.price, wish.where, wish.quantity, 'drinkTo' in wish], ['Rêve', 20, 'Caviste', 6, false]);
  throws(() => cave.addWish(state, { name: '', quantity: 1 }), 'nameRequired');
  throws(() => cave.addWish(state, { name: 'X', quantity: 0 }), 'quantity');
  const { updatedAt } = wish;
  cave.updateWish(state, wish.id, { name: 'Rêve bleu', quantity: 2 });
  equal([cave.wishes(state)[0].name, cave.wishes(state)[0].quantity, cave.wishes(state)[0].updatedAt > updatedAt], ['Rêve bleu', 2, true]);
  cave.deleteWish(state, wish.id);
  equal([cave.wishes(state).length, state.wishes.length], [0, 1]);
  throws(() => cave.findWish(state, wish.id), 'noWish');
});
await test('wishlist: merged wine by wine, and a removal wins over an older copy', () => {
  const a = cave.createCellar(1, 8);
  equal('wishes' in cave.merge(a, structuredClone(a)), false);
  const wish = cave.addWish(a, { name: 'A', quantity: 1 });
  const b = structuredClone(a);
  cave.addWish(b, { name: 'B', quantity: 1 });
  cave.deleteWish(a, wish.id);
  for (const merged of [cave.merge(a, b), cave.merge(b, a)]) equal(cave.wishes(merged).map((w) => w.name), ['B']);
  // A device that has never seen the list does not erase it.
  const without = cave.createCellar(1, 8);
  for (const merged of [cave.merge(without, b), cave.merge(b, without)]) equal(cave.wishes(merged).length, 2);
});
await test('wishlist: exported without the removed wines, and imported in the first cellar only', () => {
  const state = cave.createCellar(1, 8);
  cave.deleteWish(state, cave.addWish(state, { name: 'Retiré', quantity: 1 }).id);
  cave.addWish(state, { name: 'Gardé', quantity: 1 });
  const file = cave.parseBackup(JSON.stringify(cave.backup(state)));
  equal(file.wishes.map((w) => w.name), ['Gardé']);
  const named = { ...cave.createCellar(1, 8), cellar: { id: 'main', name: 'Maison', updatedAt: '2026-12-01T10:00:00.000Z' } };
  equal(cave.wishes(cave.adopt(file, cave.createCellar(1, 8))).length, 1);
  equal(cave.wishes(cave.adopt(file, named)).length, 1);
  equal('wishes' in cave.adopt(file, cave.createNamedCellar('Chalet')), false);
  // A backup made before the list existed does not erase it.
  equal(cave.wishes(cave.adopt(cave.createCellar(1, 8), state)).length, 1);
});
await test('wishlist: a damaged list is rejected', () => {
  const state = cave.createCellar(1, 8);
  cave.addWish(state, { name: 'A', quantity: 1 });
  for (const change of [{ id: '' }, { name: 3 }, { color: 'bleu' }, { updatedAt: 'hier' }, { price: 'cher' }, { quantity: 'six' }]) {
    throws(() => cave.parseBackup(JSON.stringify({ ...state, wishes: [{ ...state.wishes[0], ...change }] })), 'invalidBackup');
  }
  throws(() => cave.parseBackup(JSON.stringify({ ...state, wishes: {} })), 'invalidBackup');
});
await test('bottles of a wine: corrected together, consumed ones included', () => {
  const state = cave.createCellar(1, 8);
  const lot = { name: 'Côte', color: 'rouge', vintage: 2020, producer: 'Domaine', price: 10, notes: 'Lot 1' };
  const [a, b] = cave.addBottles(state, lot, 2, { shelfId: state.shelves[0].id, level: 0, slot: 0 });
  const [later] = cave.addBottles(state, { ...lot, name: 'cote ', price: 15, notes: 'Lot 2' });
  const [other] = cave.addBottles(state, { ...lot, vintage: 2021 });
  const [gone] = cave.addBottles(state, lot);
  cave.deleteBottle(state, gone.id);
  cave.drinkBottle(state, b.id, 4, 'Bon');
  equal([state.wines.length, cave.identical(state, a.id).map((x) => x.id)], [2, [b.id, later.id]]);
  const untouched = JSON.stringify([other, gone, later]);
  const position = { ...a.position };
  const shown = (id) => { const x = [...cave.stock(state), ...cave.history(state)].find((y) => y.id === id); return [x.name, x.drinkTo, x.price, x.notes]; };

  cave.updateBottle(state, a.id, { ...lot, name: 'Côte Fictive', drinkTo: '2030' }, true);
  equal([a, b, later].map((x) => shown(x.id)),
    [['Côte Fictive', 2030, 10, 'Lot 1'], ['Côte Fictive', 2030, 10, 'Lot 1'], ['Côte Fictive', 2030, 15, 'Lot 2']]);
  equal([a.position, b.rating, b.comment, Boolean(b.consumedAt), later.position], [position, 4, 'Bon', true, null]);
  equal(JSON.stringify([other, gone, later]) === untouched, true);

  // A new price is copied to all, notes that were not changed are kept.
  const same = { ...lot, name: 'Côte Fictive' };
  cave.updateBottle(state, a.id, { ...same, price: 12, drinkTo: '' }, true);
  equal([a, b, later].map((x) => shown(x.id).slice(1)), [[null, 12, 'Lot 1'], [null, 12, 'Lot 1'], [null, 12, 'Lot 2']]);
  const before = JSON.stringify(state);
  cave.updateBottle(state, a.id, { ...same, price: 12 }, true);
  equal(JSON.stringify(state), before);
  cave.updateBottle(state, a.id, { ...same, price: 12, notes: 'Étiquette abîmée' });
  equal([shown(a.id)[3], shown(later.id)[3]], ['Étiquette abîmée', 'Lot 2']);
  // Nothing changes at all when a value is refused.
  const all = JSON.stringify(state);
  throws(() => cave.updateBottle(state, a.id, { ...lot, name: '' }, true), 'nameRequired');
  equal(JSON.stringify(state), all);
});
await test('one bottle changed alone leaves its wine for another one', () => {
  const state = cave.createCellar(1, 8);
  const [a, b, c] = cave.addBottles(state, { ...wine, drinkTo: 2030 }, 3);
  const [known] = cave.addBottles(state, { ...wine, vintage: 2021 });
  cave.updateBottle(state, a.id, { ...wine, vintage: 2021 });
  cave.updateBottle(state, b.id, { ...wine, vintage: 2022 });
  equal([a.wineId === known.wineId, state.wines.length], [true, 3]);
  equal(cave.stock(state).map((x) => [x.vintage, x.drinkTo]), [[2021, 2030], [2022, 2030], [2019, 2030], [2021, 2030]]);
  // The last bottle of a wine corrects the wine itself.
  cave.updateBottle(state, c.id, { ...wine, vintage: 2018 });
  equal([state.wines.length, cave.stock(state)[2].vintage], [3, 2018]);
  // The old name is free again: a new wine cannot take the id of the one that was renamed.
  const [again] = cave.addBottles(state, wine);
  equal([again.wineId !== c.wineId, cave.stock(state).at(-1).vintage, cave.stock(state)[2].vintage], [true, 2019, 2018]);
});
await test('a wine: edited, brought together with its twin, listed and rated', () => {
  const state = cave.createCellar(1, 8);
  const [a, b] = cave.addBottles(state, { ...wine, drinkTo: 2030 }, 2);
  const [typo] = cave.addBottles(state, { ...wine, name: 'Chateau Tets' });
  cave.updateWine(state, a.wineId, { ...wine, drinkTo: 2030, notes: 'Carafer' });
  cave.updateWine(state, typo.wineId, { ...wine, name: 'CHATEAU TEST', notes: 'Offert' });
  equal([typo.wineId, cave.wines(state).length], [a.wineId, 1]);
  equal([cave.stock(state)[2].wineNotes, cave.stock(state)[2].drinkTo], ['Carafer\nOffert', 2030]);
  equal([cave.matches(cave.stock(state)[0], 'carafer'), cave.matches(cave.stock(state)[0], 'xyz')], [true, false]);
  throws(() => cave.updateWine(state, 'x', wine), 'noBottle');

  equal(cave.averageRating(cave.history(state)), null);
  cave.drinkBottle(state, a.id, 5);
  cave.drinkBottle(state, b.id, 4);
  cave.drinkBottle(state, typo.id);
  const [{ stock, drunk }] = cave.wines(state);
  equal([stock.length, drunk.length, cave.averageRating(drunk)], [0, 3, { value: 4.5, count: 2 }]);
  // Without any bottle, the wine is not shown, nor exported, but it is still known.
  for (const x of [a, b, typo]) cave.deleteBottle(state, x.id);
  equal([cave.wines(state), cave.backup(state).wines, state.wines.length], [[], [], 2]);
});

// Format 1, as saved by the versions up to 0.10.
const v1 = (...bottles) => JSON.stringify({ version: 1, shelves: cave.createCellar(1, 8).shelves, bottles: bottles.map((b, i) => ({
  id: `b${i}`, name: 'Côte', producer: '', appellation: '', notes: '', vintage: 2019, price: null, drinkFrom: null, drinkTo: null, color: 'rouge', position: null,
  updatedAt: '2026-12-01T10:00:00.000Z', ...b })) });
await test('format 1 to 2: bottles of the same wine are grouped, the most recent details win', () => {
  const state = cave.parseBackup(v1(
    { drinkTo: 2028, price: 10, cepage: 'Merlot' },
    { name: 'cote', drinkTo: 2030, price: 12, updatedAt: '2026-12-02T10:00:00.000Z' },
    { name: 'COTE', updatedAt: '2026-12-03T10:00:00.000Z', consumedAt: '2026-12-03T10:00:00.000Z', rating: 3 },
    { name: 'Côté', drinkTo: 2050, updatedAt: '2026-12-04T10:00:00.000Z', deletedAt: '2026-12-04T10:00:00.000Z' },
    { vintage: 2020 }, { producer: 'Côte/2019' }));
  equal(cave.wines(state).map((w) => [w.wine.name, w.wine.vintage, w.wine.drinkTo, w.stock.length, w.drunk.length]),
    [['COTE', 2019, 2030, 2, 1], ['Côte', 2020, null, 1, 0], ['Côte', 2019, null, 1, 0]]);
  equal(cave.stock(state).slice(0, 2).map((b) => [b.price, b.cepage ?? null]), [[10, 'Merlot'], [12, null]]);
  equal(['name' in state.bottles[0], 'drinkTo' in state.bottles[0]], [false, false]);
  for (const damaged of [{ version: 1, shelves: [] }, { version: 1, shelves: [], bottles: [null] }, { version: 1, shelves: [], bottles: [{ id: 'b', name: 'x' }] }]) {
    throws(() => cave.parseBackup(JSON.stringify(damaged)), 'invalidBackup');
  }
});
await test('format 1 to 2: devices migrating separately agree, and a later change wins', () => {
  const phone = cave.parseBackup(v1({}, {}));
  cave.updateWine(phone, phone.bottles[0].wineId, { name: 'Corrigé', color: 'rouge', vintage: 2019 });
  // Not updated yet, this device moved a bottle and added one, at a later date than the correction.
  const late = cave.parseBackup(v1({}, { updatedAt: '2998-01-01T00:00:00.000Z', price: 9 }, { id: 'new' }));
  for (const merged of [cave.merge(phone, late), cave.merge(late, phone)]) {
    equal([cave.wines(merged).length, cave.stock(merged).map((b) => [b.id, b.name, b.price])],
      [1, [['b0', 'Corrigé', null], ['b1', 'Corrigé', 9], ['new', 'Corrigé', null]]]);
  }
  equal(cave.canonical(cave.merge(phone, late)), cave.canonical(cave.merge(late, phone)));
  // An old backup imported later finds its wine too.
  equal(cave.wines(cave.merge(cave.parseBackup(v1({}, {}, {})), phone)).length, 1);
});

const [FILE_A, FILE_B] = ['a'.repeat(64), 'b'.repeat(64)];
const withPhoto = () => {
  const state = cave.createCellar(1, 8);
  const [{ id, wineId }] = cave.addBottles(state, { name: 'Vin fictif', color: 'rouge' }, 1);
  cave.setPhoto(state, wineId, 'front', FILE_A);
  return { state, id, wineId };
};
await test('photos: added, replaced and deleted, one by side', () => {
  const { state, wineId } = withPhoto();
  cave.setPhoto(state, wineId, 'back', FILE_B);
  equal(cave.SIDES.map((side) => cave.photoOf(state, wineId, side)), [FILE_A, FILE_B]);
  const { updatedAt } = state.photos[0];
  cave.setPhoto(state, wineId, 'front', FILE_A); // nothing changes, nothing to send
  equal(state.photos[0].updatedAt, updatedAt);
  cave.setPhoto(state, wineId, 'front', FILE_B);
  equal([cave.photoOf(state, wineId, 'front'), state.photos[0].updatedAt > updatedAt, state.photos.length], [FILE_B, true, 2]);
  cave.setPhoto(state, wineId, 'front', null);
  equal([cave.photoOf(state, wineId, 'front'), 'file' in state.photos[0], Boolean(state.photos[0].deletedAt)], [null, false, true]);
  cave.setPhoto(state, wineId, 'front', FILE_A);
  equal([cave.photoOf(state, wineId, 'front'), 'deletedAt' in state.photos[0]], [FILE_A, false]);
  throws(() => cave.setPhoto(state, 'unknown', 'front', FILE_A), 'noBottle');
});
await test('photos: a later change of the wine elsewhere does not bring back a deleted one', () => {
  const { state, wineId } = withPhoto();
  const other = structuredClone(state);
  cave.setPhoto(state, wineId, 'front', null);
  cave.setPhoto(other, wineId, 'back', FILE_B);
  cave.updateWine(other, wineId, { name: 'Vin fictif', color: 'rouge', notes: 'Later' });
  for (const merged of [cave.merge(state, other), cave.merge(other, state)]) {
    equal([cave.photoOf(merged, wineId, 'front'), cave.photoOf(merged, wineId, 'back'), merged.wines[0].notes], [null, FILE_B, 'Later']);
  }
  equal('photos' in cave.merge(cave.createCellar(1, 8), cave.createCellar(1, 8)), false);
});
await test('photos: used as long as the wine has a bottle, even consumed', () => {
  const { state, id } = withPhoto();
  equal([...cave.usedPhotos(state)], [FILE_A]);
  cave.drinkBottle(state, id, 0, '');
  equal([...cave.usedPhotos(state)], [FILE_A]);
  cave.deleteBottle(state, id);
  equal([[...cave.usedPhotos(state)], cave.backup(state).photos], [[], []]);
  equal([...cave.usedPhotos(cave.createCellar(1, 8))], []);
});
await test('photos: two wines brought together keep one of each side', () => {
  const { state, id, wineId } = withPhoto();
  const twin = cave.addBottles(state, { name: 'Autre', color: 'rouge' }, 1)[0].wineId;
  cave.setPhoto(state, wineId, 'back', FILE_A);
  cave.setPhoto(state, twin, 'back', FILE_B);
  cave.updateWine(state, wineId, { name: 'Autre', color: 'rouge' });
  equal([state.bottles.find((b) => b.id === id).wineId, cave.photoOf(state, twin, 'front'), cave.photoOf(state, twin, 'back')], [twin, FILE_A, FILE_B]);
});
await test('photos: a file name that is not one is ignored, a damaged section is refused', () => {
  const { state, wineId } = withPhoto();
  for (const file of ['../cave', `${FILE_A}/x`, 5, null]) {
    state.photos[0].file = file;
    equal([cave.photoOf(state, wineId, 'front'), cave.usedPhotos(state).size], [null, 0]);
  }
  equal(cave.parseBackup(JSON.stringify(state)).photos.length, 1);
  for (const photos of ['x', [null], [{ id: 'a' }], [{ ...state.photos[0], updatedAt: 'x' }], [{ ...state.photos[0], wineId: 1 }]]) {
    throws(() => cave.parseBackup(JSON.stringify({ ...state, photos })), 'invalidBackup');
  }
});
await test('photos: an earlier backup, without any, does not lose those of its wines', () => {
  const { state } = withPhoto();
  const { photos, ...earlier } = cave.backup(state);
  equal([photos.length, [...cave.usedPhotos(cave.adopt(earlier, state))]], [1, [FILE_A]]);
  equal(cave.adopt({ ...earlier, photos: [] }, state).photos, []);
});
