// Dans le navigateur : http://localhost:8000/tests/ — en ligne de commande : npm test
import * as cave from '../model.js';

const results = [];
const test = (name, fn) => {
  try { fn(); results.push(`OK     ${name}`); } catch (e) { results.push(`ÉCHEC  ${name} : ${e.message}`); }
};
const equal = (a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`); };
const throws = (fn) => { try { fn(); } catch { return; } throw new Error('aucune erreur levée'); };
const wine = { name: 'Château Test', color: 'rouge', vintage: '2019' };
const first = (c) => ({ shelfId: c.shelves[0].id, level: 0, slot: 0 });

test('cave initiale : 3 étagères de 4 × 10', () => equal(cave.freeSlots(cave.createCellar()).length, 120));
test('ajout de plusieurs bouteilles à la suite', () => {
  const c = cave.createCellar();
  cave.addBottles(c, wine, 12, first(c));
  equal(cave.stock(c).map((b) => cave.address(c, b.position)).slice(9), ['A-1-10', 'A-2-01', 'A-2-02']);
});
test('sans place, les bouteilles restent non rangées', () => {
  const c = cave.createCellar(1, 1);
  cave.addBottles(c, wine, 6, first(c));
  equal(cave.unplaced(c).length, 2);
});
test('nom obligatoire et quantité bornée', () => {
  const c = cave.createCellar();
  throws(() => cave.addBottles(c, { name: '  ' }));
  throws(() => cave.addBottles(c, wine, 0));
  equal(c.bottles.length, 0);
});
test('déplacer sur un emplacement occupé échange les places', () => {
  const c = cave.createCellar();
  const [a, b] = cave.addBottles(c, wine, 2, first(c));
  cave.moveBottle(c, a.id, b.position);
  equal([a.position.slot, b.position.slot], [1, 0]);
});
test('boire libère la case et alimente l’historique', () => {
  const c = cave.createCellar();
  const [a] = cave.addBottles(c, wine, 1, first(c));
  cave.drinkBottle(c, a.id, 4, 'Très bon');
  equal([cave.stock(c).length, cave.history(c)[0].rating, cave.freeSlots(c).length], [0, 4, 120]);
});
test('réduire un niveau occupé est refusé', () => {
  const c = cave.createCellar();
  cave.addBottles(c, wine, 10, first(c));
  throws(() => cave.resizeLevel(c, c.shelves[0].id, 0, 8));
  cave.resizeLevel(c, c.shelves[0].id, 1, 8);
  equal(c.shelves[0].levels, [10, 8, 10, 10]);
});
test('supprimer une étagère occupée est refusé', () => {
  const c = cave.createCellar();
  cave.addBottles(c, wine, 1, first(c));
  throws(() => cave.removeShelf(c, c.shelves[0].id));
  cave.removeShelf(c, c.shelves[1].id);
  equal([cave.shelves(c).map((s) => s.name), cave.addShelf(c).name], [['A', 'C'], 'B']);
});
test('recherche sans accents, par couleur et « à boire »', () => {
  const b = { ...wine, color: 'rouge', drinkTo: 2000 };
  equal([cave.matches(b, 'chateau 2019'), cave.matches(b, '', 'blanc'), cave.matches(b, '', '', true)], [true, false, true]);
});
test('sauvegarde relue, fichier invalide refusé', () => {
  const c = cave.createCellar();
  cave.addBottles(c, wine, 3, first(c));
  equal(cave.parseBackup(JSON.stringify(c)).bottles.length, 3);
  throws(() => cave.parseBackup('{"version":1}'));
  throws(() => cave.parseBackup('pas du json'));
});

const report = results.join('\n');
if (globalThis.document) {
  document.getElementById('out').textContent = report;
} else {
  console.log(report);
  if (results.some((line) => line.startsWith('ÉCHEC'))) process.exitCode = 1;
}
