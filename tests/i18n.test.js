// Translations: every language must cover every text used by the app.
import { LANGUAGES, MESSAGES, preferredLanguage, setLanguage, t } from '../app/js/i18n.js';
import { DUE, SORTS } from '../app/js/sorting.js';
import * as cave from './cave.js';
import { modules } from './modules.js';
import { equal, read, test } from './harness.js';

await test('every language has the same messages, with the same parameters', () => {
  const shape = (code) => Object.entries(MESSAGES[code]).map(([key, m]) => `${key}/${typeof m === 'function' ? m.length : m.trim() ? 'text' : 'EMPTY'}`).sort();
  equal(Object.keys(MESSAGES), Object.keys(LANGUAGES));
  for (const code of Object.keys(LANGUAGES)) equal(shape(code), shape('en'));
});
await test('every message used exists, and every message is used', async () => {
  const files = [...(await modules()).keys()].filter((f) => f !== 'js/i18n.js');
  const sources = (await Promise.all(['index.html', ...files].map((f) => read(`../app/${f}`)))).join('\n');
  const used = new Set([...sources.matchAll(/\bt\('([^']+)'|data-i18n(?:-label)?="([^"]+)"/g)].map((m) => m[1] ?? m[2]));
  for (const [, code] of sources.matchAll(/new AppError\('(\w+)'/g)) used.add(`error.${code}`);
  for (const color of cave.COLORS) used.add(`color.${color}`);
  for (const side of cave.SIDES) used.add(`photo.${side}`);
  for (const sort of SORTS) used.add(`sort.${sort}`);
  for (const due of DUE) used.add(`due.${due}`);
  equal([...used].sort(), Object.keys(MESSAGES.en).sort());
});
await test('language chosen from the preferences, English by default', () => {
  equal([['fr-CA', 'en'], ['de', 'en-US'], ['de', 'fr'], ['es'], []].map(preferredLanguage), ['fr', 'en', 'fr', 'en', 'en']);
});
await test('data and merging do not depend on the language', () => {
  const a = cave.createCellar(1, 8);
  const b = structuredClone(a);
  cave.addBottles(a, { name: 'Été', color: 'blanc' });
  cave.addShelf(a);
  cave.addShelf(b);
  setLanguage('en');
  const english = cave.canonical(cave.merge(a, b));
  equal([t('header.count', 1), t('header.count', 0), t('plan.unplacedOne')], ['1 bottle', '0 bottles', 'Unplaced']);
  setLanguage('fr');
  equal(cave.canonical(cave.merge(a, b)), english);
  equal([t('header.count', 1), t('header.count', 2)], ['1 bouteille', '2 bouteilles']);
});
await test('an unknown language is ignored', () => {
  setLanguage('toString');
  equal(t('tab.plan'), 'Cave');
});
