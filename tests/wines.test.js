// Suggesting wines from a list. The wines and estates of these tests are fictional.
import { readWines, suggest } from '../app/js/wines.js';
import { equal, read, test } from './harness.js';

const list = readWines(`# Comment
Château Imaginaire
\tMargaux\t\trouge
\tMargaux\tLe Second d'Imaginaire\trouge
Château Margaux Fictif
\tMargaux\t\trouge
Domaine de la Chouette
\tSancerre\t\tblanc
\tSancerre\t\trouge
\tSancerre 1er Cru\tLes Trois Hiboux\tblanc
Domaine Remy Inventé
\tVin de France\tCuvee Fictive\t
`);
const label = (lines) => lines.map((line) => (typeof line === 'string' ? { text: line, size: 20 } : { text: line[0], size: line[1] }));
const found = (lines, color) => suggest(list, label(lines), color).map(({ name, producer, appellation, color: c }) => [name, producer, appellation, c].join('|'));

await test('suggestions: the wine of the estate first, then its others', () => {
  equal(found(['CHATEAU IMAGINAIRE', 'MARGAUX', '2015']), ['Château Imaginaire|Château Imaginaire|Margaux|rouge', "Le Second d'Imaginaire|Château Imaginaire|Margaux|rouge"]);
  equal(found(['Domaine de la Chouette', 'Les Trois Hiboux'])[0], 'Les Trois Hiboux|Domaine de la Chouette|Sancerre 1er Cru|blanc');
  equal(found(['Domaine de la Chouette', 'Sancerre'], 'rouge')[0], 'Domaine de la Chouette|Domaine de la Chouette|Sancerre|rouge');
});
await test('suggestions: misread letters, and an estate inside a longer line', () => {
  equal(found(['CHATEAU IMAGIMAIRE'])[0], 'Château Imaginaire|Château Imaginaire|Margaux|rouge');
  equal(found(['Domaine de la Chouettc', 'Los Trois Hiboux'])[0], 'Les Trois Hiboux|Domaine de la Chouette|Sancerre 1er Cru|blanc');
  equal(found(['Vignobles Dupont propriétaire au Château Imaginaire'])[0], 'Château Imaginaire|Château Imaginaire|Margaux|rouge');
});
await test('suggestions: a name on several lines, a second wine by its own name, large letters first', () => {
  equal(found(['DOMAINE', 'DE LA', 'CHOUETTE'], 'blanc')[0], 'Domaine de la Chouette|Domaine de la Chouette|Sancerre|blanc');
  equal(found(['TROIS HIBOUS', 'Sancerre 1er Cru']), ['Les Trois Hiboux|Domaine de la Chouette|Sancerre 1er Cru|blanc']);
  equal(found([['Domaine de la Chouette', 10], ['CHATEAU IMAGINAIRE', 80]])[0].split('|')[0], 'Château Imaginaire');
});
await test('suggestions: nothing for an unknown estate, an appellation or a color alone', () => {
  for (const lines of [[], [''], ['Domaine Inconnu', 'Sancerre'], ['MARGAUX'], ['Rouge', '2015'], ['Château']]) equal(found(lines), []);
});
await test('suggestions: the accents of the text are kept', () => {
  equal(found(['Domaine Rémy Inventé', 'CUVÉE FICTIVE']), ['Cuvée Fictive|Domaine Rémy Inventé|Vin de France|']);
});
await test('the published list is complete, readable and names its source', async () => {
  const text = await read('../app/wines.txt');
  equal([/Liv-ex/, /licenses\/by\/4\.0/, /Changes:/].map((part) => part.test(text.slice(0, 500))), [true, true, true]);
  const { estates } = readWines(text);
  const wines = estates.flatMap((estate) => estate.wines);
  equal([estates.length > 10000, wines.length > 50000, estates.every((estate) => estate.name && estate.wines.length)], [true, true, true]);
  equal([...new Set(wines.map(({ color }) => color))].sort(), ['', 'blanc', 'bulles', 'rose', 'rouge']);
});
