// The estimated drinking window, and the table it is converted from. The classified estates are public: the others are fictional.
import { estimate } from '../app/js/aging.js';
import { CLASSIFIED, DURATIONS } from '../app/js/agingtable.js';
import { equal, read, test } from './harness.js';

const years = (appellation, color = 'rouge', name = 'Domaine Fictif', producer = '') => estimate({ name, producer, appellation, color, vintage: 2020 });

await test('aging: the years follow the appellation, the color and the vintage', () => {
  equal(years('Saint-Joseph'), [2023, 2030]);
  equal(years('saint joseph'), [2023, 2030]);
  equal(years('AOC Saint-Joseph'), [2023, 2030]);
  equal(years('Saint-Joseph', 'blanc'), [2021, 2026]);
  equal(estimate({ name: 'Fictif', producer: '', appellation: 'Saint-Joseph', color: 'rouge', vintage: 2022 }), [2025, 2032]);
});
await test('aging: nothing is estimated without a vintage or a known appellation', () => {
  equal(estimate({ name: 'Fictif', producer: '', appellation: 'Saint-Joseph', color: 'rouge', vintage: null }), null);
  equal(years(''), null);
  equal(years('', 'bulles'), null);
  equal(years('Appellation Fictive'), null);
  equal(years('Saint-Joseph', 'autre'), null);
});
await test('aging: the most precise name wins', () => {
  equal(years('Gevrey-Chambertin'), [2024, 2030]);
  for (const name of ['Gevrey-Chambertin 1er Cru', 'Gevrey-Chambertin Premier Cru']) equal(years(name), [2025, 2034]);
  equal(years('Chambertin'), [2028, 2040]);
  equal(years('Chablis 1er Cru', 'blanc'), [2023, 2029]);
  equal(years('Puligny-Montrachet', 'blanc'), [2023, 2030]);
  equal(years('Côtes du Rhône Villages Fictif'), [2021, 2024]);
  equal(years('Beaujolais Villages Nouveau'), [2020, 2021]);
  equal(years('Montagne Saint-Émilion'), [2022, 2026]);
  equal(years('Jurançon Sec', 'blanc'), [2020, 2023]);
  equal(years('Champagne', 'bulles'), [2025, 2035]);
  equal(years("Crémant d'Alsace", 'bulles'), [2020, 2023]);
});
await test('aging: the vineyard of a premier cru can follow', () => {
  equal(years('Chablis Premier Cru Fourchaume', 'blanc'), [2023, 2029]);
  equal(years('Gevrey-Chambertin 1er Cru Les Cazetiers'), [2025, 2034]);
  equal(years('Meursault 1er Cru Charmes', 'blanc'), [2024, 2032]);
});
await test('aging: a foreign wine has no estimate', () => {
  for (const [name, color] of [['Prosecco', 'bulles'], ['Franciacorta', 'bulles'], ['Rioja', 'rose'], ['Rioja', 'rouge']]) equal([name, years(name, color)], [name, null]);
  equal([years('Avize', 'bulles'), years('Vertus 1er Cru', 'bulles'), years("Cabernet d'Anjou", 'rose')], [[2025, 2035], [2025, 2035], [2020, 2022]]);
  equal([years('Vouvray', 'bulles'), years('Côtes de Provence Sainte-Victoire', 'rose'), years('Vin de France', 'rose')], [[2020, 2023], [2020, 2022], [2020, 2022]]);
});
await test('aging: a classified estate is kept longer', () => {
  for (const [name, producer] of [['Château Palmer', ''], ['palmer', 'Château Palmer'], ['Margaux', 'Château Palmer'], ['Château Palmer 2020 Grand Cru Classé', ''], ['Château Palmer Margaux', ''], ['Château Palmer', 'Société Fictive']]) {
    equal([name, producer, years('Margaux', 'rouge', name, producer)], [name, producer, [2028, 2045]]);
  }
  equal(years('Margaux', 'rouge', 'Château Margaux'), [2032, 2060]);
  equal(years('Pauillac', 'rouge', 'Grand Vin de Château Latour'), [2032, 2060]);
  equal(years('Pauillac', 'rouge', 'Lafite', 'Château Lafite Rothschild'), [2032, 2060]);
  equal(years('Margaux', 'rouge', 'Château Malescot St-Exupéry'), [2028, 2045]);
  equal(years('Saint-Émilion Grand Cru', 'rouge', 'Château Pavie Saint-Émilion Grand Cru'), [2028, 2045]);
  equal(years('Saint-Émilion', 'rouge', 'Clos Saint-Martin'), [2026, 2038]);
  equal(years('Haut-Médoc', 'rouge', 'Château Cissac'), [2025, 2032]);
  equal(years('Sauternes', 'blanc', "Château d'Yquem"), [2030, 2070]);
});
await test('aging: a second wine, an appellation or a namesake is not a classified estate', () => {
  const usual = [2025, 2035];
  equal(years('Margaux', 'rouge', 'Alter Ego', 'Château Palmer'), usual);
  equal(years('Margaux', 'rouge', 'Alter Ego de Palmer'), usual);
  equal(years('Pauillac', 'rouge', 'Les Forts de Latour'), usual);
  equal(years('Margaux', 'rouge', 'Pavillon Rouge du Château Margaux'), usual);
  equal(years('Margaux', 'rouge', 'Margaux', 'Domaine Fictif'), usual);
  equal(years('Margaux', 'rouge', 'Margaux'), usual);
  equal(years('Pessac-Léognan', 'rouge', 'Château Les Carmes Haut-Brion'), usual);
  equal(years('Pomerol', 'rouge', 'Château Lagrange'), [2026, 2038]);
  equal(years('Saint-Émilion Grand Cru', 'rouge', 'D de Dassault', 'Château Dassault'), usual);
  equal(years('Margaux', 'rouge', 'Margaux du Château Margaux', 'Château Margaux'), usual);
  for (const name of ['Château du Moulin', 'Château Moulin Blanc']) equal([name, years('Haut-Médoc', 'rouge', name)], [name, [2024, 2030]]);
  for (const name of ['Château du Moulin Rouge', 'Château du Moulin Rouge Haut-Médoc 2020 Cru Bourgeois Supérieur']) equal([name, years('Haut-Médoc', 'rouge', name)], [name, [2025, 2032]]);
  // A classification never shortens the years of the appellation.
  equal([years('Margaux', 'rouge', 'Château La Fortune'), years('Saint-Estèphe', 'rouge', 'Château Tour des Termes')], [usual, usual]);
  equal(years('Côtes de Provence', 'rouge', 'La Croix', 'Domaine Fictif'), [2022, 2027]);
});
await test('aging: the module matches docs/aging.md', async () => {
  const page = await read('../docs/aging.md');
  const colors = { Red: 'rouge', White: 'blanc', Rosé: 'rose', Sparkling: 'bulles' };
  const rows = (header) => {
    const lines = page.split('\n');
    const start = lines.findIndex((line) => line.startsWith(header));
    const rest = lines.slice(start + 2);
    return rest.slice(0, rest.findIndex((line) => !line.startsWith('|'))).map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()));
  };
  equal(DURATIONS, rows('| Color | Appellations | From').map(([color, places, from, to]) => [color.split(', ').map((c) => colors[c]), [+from, +to], places.split(', ')]));
  const ranks = new Map(rows('| Classification | Color |').map(([name, color, from, to]) => [name, [colors[color], [+from, +to]]]));
  equal(CLASSIFIED, rows('| Classification | Appellations |').map(([name, places, estates]) => [...ranks.get(name), places.split(', '), estates.split(', ').map((estate) => estate.split(' or '))]));
});
