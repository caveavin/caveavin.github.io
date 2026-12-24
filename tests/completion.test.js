// What the labels fill in a form and take back, with a form that is only a list of values.
import { createCompletion } from '../app/js/completion.js';
import { missing, readDetails, saysMore } from '../app/js/details.js';
import { equal, test } from './harness.js';

const lines = (...texts) => texts.map((text, i) => ({ text, size: 60 - i }));
const FRONT = lines('DOMAINE FICTIF', 'CHABLIS', '2020', '13% vol', '75 cl');
const BACK = lines('Cépages : Syrah 60 %, Grenache 40 %', 'A boire dans les 5 ans', 'Accords : agneau, fromages');

function form(initial = {}) {
  const values = { color: 'rouge', ...initial };
  let grapes = [];
  const labels = createCompletion({
    value: (name) => String(values[name] ?? ''),
    fill: (given) => { for (const [name, value] of Object.entries(given)) values[name] = String(value); },
    grapes: () => grapes,
    showGrapes: (next) => { grapes = next.map(({ name, percent }) => ({ name, percent })); },
  });
  return { values, labels, names: () => grapes.map(({ name }) => name), choose: (next) => { grapes = next; } };
}

await test('completion: the front label gives the wine and its details, and says whether it filled something', () => {
  const { values, labels } = form();
  equal(labels.front(FRONT, true), true);
  equal([values.name, values.appellation, values.vintage, values.color, values.alcohol, values.size], ['Domaine Fictif', 'Chablis', '2020', 'blanc', '13', '75']);
  equal(form().labels.front(lines('???'), true), false);
  // In the wishlist, only what identifies the wine is asked for.
  const wish = form();
  wish.labels.front(FRONT, false);
  equal([wish.values.appellation, wish.values.alcohol], ['Chablis', undefined]);
});
await test('completion: another photo takes back what the previous one filled in, not what was typed', () => {
  const { values, labels } = form({ producer: 'Avant', vintage: '1999' });
  labels.front(FRONT, true);
  values.name = 'Corrigé';
  values.alcohol = '12.5';
  labels.front(lines('TAVEL'), true);
  equal([values.name, values.vintage, values.appellation, values.color, values.alcohol, values.size], ['Tavel', '1999', 'Tavel', 'rose', '12.5', '']);
});
await test('completion: the back label adds the details, and a drinking window follows the vintage', () => {
  const { values, labels, names } = form();
  equal(labels.back(BACK), { filled: true, undated: true });
  equal([names(), values.pairings, values.drinkTo], [['Syrah', 'Grenache noir'], 'Agneau, fromages', undefined]);
  values.vintage = '2020';
  labels.again();
  equal(values.drinkTo, '2025');
  values.vintage = '2021';
  labels.again();
  equal(values.drinkTo, '2026');
  // Without the back label, what it said goes away.
  equal([labels.back([]), names(), values.drinkTo, values.pairings], [{ filled: false, undated: false }, [], '', '']);
});
await test('completion: what was corrected or erased by hand stays so until another photo', () => {
  const { values, labels, names, choose } = form({ vintage: '2020' });
  labels.back(BACK);
  values.drinkTo = '2030';
  values.pairings = '';
  choose([]);
  equal(labels.untouched(), []);
  values.vintage = '2021';
  labels.again();
  equal([values.drinkTo, values.pairings, names()], ['2030', '', []]);
  labels.back(BACK);
  equal([values.drinkTo, values.pairings, names().length], ['2030', 'Agneau, fromages', 2]);
});
await test('completion: both years of a window go together', () => {
  const { values, labels } = form({ vintage: '2020' });
  labels.back(lines('A boire entre 2024 et 2030'));
  equal([values.drinkFrom, values.drinkTo, labels.untouched()], ['2024', '2030', ['drinkFrom', 'drinkTo']]);
  values.drinkFrom = '2025';
  equal(labels.untouched(), []);
});
await test('completion: a chosen wine replaces what was read, and the labels complete it', () => {
  const { values, labels, names } = form({ vintage: '2020' });
  labels.front(lines('75 cl'), true);
  labels.back(BACK);
  labels.known({ name: 'Connu', vintage: '2018', pairings: 'gibier', town: '', alcohol: '', drinkFrom: '', drinkTo: '' }, { grapes: [{ name: 'Merlot', percent: 100 }] });
  equal([values.name, names(), values.pairings, values.drinkTo, values.size], ['Connu', ['Merlot'], 'gibier', '2023', '75']);
  equal(labels.untouched().includes('pairings'), false); // known of the wine, not read
});
await test('completion: another photo takes back a suggestion', () => {
  const { values, labels } = form({ producer: '' });
  labels.front(FRONT, true);
  labels.suggested({ name: 'Suggéré', producer: 'Maison', appellation: 'Chablis' });
  equal([values.name, values.producer, values.vintage], ['Suggéré', 'Maison', '2020']);
  labels.front(lines('TAVEL'), true);
  equal([values.name, values.producer, values.vintage], ['Tavel', '', '']);
});
await test('details: only what is missing is added', () => {
  const found = readDetails(BACK, { vintage: 2020 });
  equal(Object.keys(missing({ drinkFrom: null, drinkTo: null }, found)), ['grapes', 'drinkFrom', 'drinkTo', 'pairings']);
  equal(missing({ drinkFrom: 2022, drinkTo: null, pairings: 'gibier', grapes: [{ name: 'Merlot' }] }, found), {});
});
await test('details: the alcohol content and the size alone are not much', () => {
  equal([lines('13% vol', '75 cl'), lines('13% vol', 'Accords : agneau, fromages'), []].map(saysMore), [false, true, false]);
});
