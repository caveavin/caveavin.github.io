// The order of the list of wines, and its headings.

import { COLORS } from './records.js';
import { compare, fold, spaced } from './text.js';

export const SORTS = ['color', 'due', 'appellation', 'name'];
export const DUE = ['overdue', 'now', 'next', 'later', 'unknown'];

/** @typedef {(a: WineView, b: WineView) => number} Order */

const plain = (/** @type {string | null | undefined} */ text) => fold(spaced(text));
/** @type {Order} */
const byName = ({ wine: a }, { wine: b }) => compare(plain(a.name), plain(b.name)) || (a.vintage ?? 0) - (b.vintage ?? 0);
// Those without an appellation come last.
/** @type {Order} */
const byAppellation = ({ wine: a }, { wine: b }) => Number(!plain(a.appellation)) - Number(!plain(b.appellation)) || compare(plain(a.appellation), plain(b.appellation));

/**
 * @param {Wine} wine
 * @param {number} year
 */
function dueKey({ drinkTo }, year) {
  if (!drinkTo) return 'unknown';
  return drinkTo < year ? 'overdue' : drinkTo === year ? 'now' : drinkTo === year + 1 ? 'next' : 'later';
}

// Letters without accents, and "#" for the names that start with anything else.
/** @param {Wine} wine */
const initial = ({ name }) => /^\p{L}/u.exec(plain(name))?.[0].toUpperCase() ?? '#';

// Wines under headings, both in the chosen order. "key" tells what the heading is: a color, one of DUE, a letter, or an appellation as it is
// written in the first wine, '' if there is none.
/**
 * @param {WineView[]} views
 * @param {string} sort one of SORTS
 * @returns {{ key: string, wines: WineView[] }[]}
 */
export function sortWines(views, sort, year = new Date().getFullYear()) {
  /** @type {Record<string, { key: (view: WineView) => string, order: Order }>} */
  const rules = {
    color: { key: ({ wine }) => wine.color, order: (a, b) => COLORS.indexOf(a.wine.color) - COLORS.indexOf(b.wine.color) || byAppellation(a, b) || byName(a, b) },
    due: { key: ({ wine }) => dueKey(wine, year), order: (a, b) => (a.wine.drinkTo || 9999) - (b.wine.drinkTo || 9999) || byAppellation(a, b) || byName(a, b) },
    appellation: { key: ({ wine }) => plain(wine.appellation), order: (a, b) => byAppellation(a, b) || byName(a, b) },
    name: { key: ({ wine }) => initial(wine), order: (a, b) => Number(initial(a.wine) !== '#') - Number(initial(b.wine) !== '#') || byName(a, b) || byAppellation(a, b) },
  };
  const { key, order } = rules[sort] ?? rules.color;
  /** @type {Map<string, WineView[]>} */
  const groups = new Map();
  for (const view of [...views].sort((a, b) => order(a, b) || compare(a.wine.id, b.wine.id))) groups.set(key(view), [...(groups.get(key(view)) ?? []), view]);
  return [...groups].map(([name, wines]) => ({ key: sort === 'appellation' ? spaced(wines[0].wine.appellation) : name, wines }));
}
