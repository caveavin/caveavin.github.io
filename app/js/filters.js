// The search and the filters of the bottles.

import { COLORS, grapesOf, isDue, stock } from './records.js';
import { compare, fold, spaced } from './text.js';

// A wine has to match the search and every filter. Of the values chosen for the same filter, one is enough.
/**
 * @param {BottleView} bottle
 * @param {string} query
 * @param {Partial<Filters>} filters values as given by filterChoices
 */
export function matches(bottle, query, { due = false, values = {} } = {}) {
  if (due && !isDue(bottle)) return false;
  for (const [filter, chosen] of Object.entries(values)) {
    if (chosen.length && !VALUES[filter](bottle).some((value) => chosen.includes(filterKey(value)))) return false;
  }
  const haystack = fold([bottle.name, bottle.producer, bottle.appellation, bottle.vintage, bottle.notes, bottle.wineNotes, bottle.town, bottle.pairings, ...grapesOf(bottle).map(({ name }) => name)].join(' '));
  return hasWords(haystack, query);
}

// What a wine can be filtered by, besides "drink soon". The name and the notes are free text: they are only searched.
/** @type {Record<string, (bottle: BottleView) => string[]>} */
const VALUES = {
  color: ({ color }) => [color],
  appellation: ({ appellation }) => [appellation],
  producer: ({ producer }) => [producer],
  vintage: ({ vintage }) => (vintage ? [String(vintage)] : []),
  grape: (bottle) => grapesOf(bottle).map(({ name }) => name),
  pairing: ({ pairings }) => dishes(pairings),
  town: ({ town }) => [town ?? ''],
};

export const FILTERS = Object.keys(VALUES);

// The same whatever the capitals, accents and spaces.
const filterKey = (/** @type {string} */ value) => fold(spaced(value));

// "Agneau rôti, gibier et fromages" is three dishes. The text can be in any language the labels are in.
/** @param {string | null | undefined} text */
export const dishes = (text) => String(text ?? '').normalize('NFC').split(/[,;:.…•·/+&()\n]|\s[-–]\s|\s(?:et|ou|and|or)\s/i)
  .map((dish) => spaced(dish).replace(/^(?:(?:et|ou|and|or|avec|with) )?(?:(?:de la|du|des|les?|la|une?|the) |(?:de )?l['’])?/i, ''))
  .filter((dish) => /\p{L}/u.test(dish) && !/^etc$/i.test(dish))
  .map((dish) => dish[0].toUpperCase() + dish.slice(1));

// The values of each filter among the bottles in the cellar, once each.
/**
 * @param {Cellar} state
 * @returns {Record<string, FilterChoice[]>}
 */
export function filterChoices(state) {
  const bottles = stock(state);
  return Object.fromEntries(FILTERS.map((filter) => {
    const names = bottles.flatMap(VALUES[filter]).map(spaced).filter(Boolean).sort(compare);
    const choices = [...new Map(names.map((name) => [filterKey(name), name]))].map(([key, name]) => ({ key, name })).sort((a, b) => compare(a.key, b.key));
    if (filter === 'color') choices.sort((a, b) => COLORS.indexOf(a.key) - COLORS.indexOf(b.key));
    if (filter === 'vintage') choices.reverse(); // the latest first
    return [filter, choices];
  }));
}

/**
 * @param {string} haystack
 * @param {string} query
 */
const hasWords = (haystack, query) => fold(query).split(/\s+/).every((word) => haystack.includes(word));

// Whether the words are in what identifies a wine.
/**
 * @param {Pick<Wine, 'name' | 'producer' | 'appellation' | 'vintage'>} wine
 * @param {string} query
 */
export const isNamed = ({ name, producer, appellation, vintage }, query) => hasWords(fold([name, producer, appellation, vintage].join(' ')), query);
