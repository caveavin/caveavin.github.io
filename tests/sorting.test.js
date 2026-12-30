// The order of the list of wines. Every wine is fictional.
import * as cave from './cave.js';
import { SORTS, sortWines } from '../app/js/sorting.js';
import { equal, test } from './harness.js';

const cellar = (...wines) => {
  const c = cave.createCellar();
  for (const [name, fields] of wines) cave.addBottles(c, { name, color: 'rouge', ...fields });
  return cave.wines(c);
};
const sorted = (views, sort) => sortWines(views, sort, 2026).map(({ key, wines }) => [key, wines.map(({ wine }) => [wine.name, wine.vintage].filter(Boolean).join(' '))]);

await test('sorting: by color first, then by appellation, name and vintage', () => {
  const views = cellar(['Sans', { color: 'autre' }], ['Zeste', { color: 'blanc', appellation: 'Chablis' }], ['Rubis'], ['Beta', { appellation: 'Madiran', vintage: 2019 }],
    ['Bulle', { color: 'bulles' }], ['bêta', { appellation: 'madiran', vintage: 2015 }], ['Zoé', { appellation: 'Bandol' }], ['Pétale', { color: 'rose' }]);
  const expected = [['rouge', ['Zoé', 'bêta 2015', 'Beta 2019', 'Rubis']], ['blanc', ['Zeste']], ['rose', ['Pétale']], ['bulles', ['Bulle']], ['autre', ['Sans']]];
  equal(sorted(views, 'color'), expected);
  equal([SORTS[0], sorted(views, 'unknown')], ['color', expected]); // saved by another version
  equal(sorted([], 'color'), []);
});
await test('sorting: the wines to drink first, by year, and those without a date last', () => {
  const views = cellar(['Inconnu', { drinkFrom: 2020 }], ['Garde', { drinkTo: 2035 }], ['Trois', { drinkTo: 2028, appellation: 'Tavel' }], ['Deux', { drinkTo: 2027 }], ['Un', { drinkTo: 2026 }],
    ['Passé', { drinkTo: 2025, appellation: 'Bandol' }], ['Oublié', { drinkTo: 2020 }], ['Autre', { drinkTo: 2028, appellation: 'Bandol' }]);
  equal(sorted(views, 'due'), [['overdue', ['Oublié', 'Passé']], ['now', ['Un']], ['next', ['Deux']], ['later', ['Autre', 'Trois', 'Garde']], ['unknown', ['Inconnu']]]);
});
await test('sorting: by appellation, whatever the capitals and accents, and those without one last', () => {
  const views = cellar(['Rien'], ['B', { appellation: 'Saint-Émilion' }], ['A', { appellation: 'saint-emilion' }], ['C', { appellation: 'Écueil' }], ['D', { appellation: 'Fixin' }]);
  equal(sorted(views, 'appellation'), [['Écueil', ['C']], ['Fixin', ['D']], ['saint-emilion', ['A', 'B']], ['', ['Rien']]]);
});
await test('sorting: by name, under its first letter', () => {
  const views = cellar(['Zoé'], ['élan', { vintage: 2020 }], ['Élan', { vintage: 2018 }], ['Eden'], ['1900'], ["« L'Autre »"]);
  equal(sorted(views, 'name'), [['#', ['1900', "« L'Autre »"]], ['E', ['Eden', 'Élan 2018', 'élan 2020']], ['Z', ['Zoé']]]);
});
