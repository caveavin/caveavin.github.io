// The search and the filters of the bottles.

import { COLORS, grapesOf, history, isDue, isOutside, localDay, stars, stock } from './records.js';
import { compare, fold, spaced } from './text.js';

// A wine has to match the search and every filter. Of the values chosen for the same filter, one is enough.
/**
 * @param {BottleView} bottle
 * @param {string} query
 * @param {Partial<Filters>} filters values as given by filterChoices
 */
export function matches(bottle, query, { due = false, values = {} } = {}) {
  return !(due && !isDue(bottle)) && passes(bottle, values) && hasWords(fold(described(bottle).join(' ')), query);
}

// The same for a bottle of the journal, also found by what was told of it.
/**
 * @param {BottleView} bottle
 * @param {string} query
 * @param {Partial<Filters>} filters values as given by filterChoices
 * @param {string} date when it was drunk or given, as displayed
 */
export function matchesGone(bottle, query, { values = {} } = {}, date = '') {
  const { place, occasion, dishes: eaten, comment, givenTo } = told(bottle);
  return passes(bottle, values) && hasWords(fold([...described(bottle), place, occasion, eaten, comment, givenTo, date].join(' ')), query);
}

// The color of the screen: the one filtered, if there is only one.
/** @param {Partial<Filters>} filters */
export const filteredColor = ({ values }) => (values?.color?.length === 1 ? values.color[0] : '');

/** @param {BottleView} bottle */
const described = (bottle) => [bottle.name, bottle.producer, bottle.appellation, bottle.vintage, bottle.notes, bottle.wineNotes, bottle.town, bottle.pairings, ...grapesOf(bottle).map(({ name }) => name)];

// What the journal shows of a bottle. An earlier version can leave a place or dishes in a bottle given away: they are not shown.
/** @param {BottleView} bottle */
const told = ({ given, place, occasion, dishes: eaten, comment, givenTo }) => (given ? { occasion, comment, givenTo } : { place, occasion, dishes: eaten, comment, givenTo });

/**
 * @param {BottleView} bottle
 * @param {Record<string, string[]>} values
 */
const passes = (bottle, values) => Object.entries(values).every(([filter, chosen]) => !chosen.length || VALUES[filter](bottle).some((value) => chosen.includes(filterKey(value))));

export const OUTCOMES = ['drunk', 'given', 'outside'];

// What a bottle can be filtered by, besides "drink soon". The name and the notes are free text: they are only searched.
/** @type {Record<string, (bottle: BottleView) => string[]>} */
const VALUES = {
  color: ({ color }) => [color],
  appellation: ({ appellation }) => [appellation],
  producer: ({ producer }) => [producer],
  vintage: ({ vintage }) => (vintage ? [String(vintage)] : []),
  grape: (bottle) => grapesOf(bottle).map(({ name }) => name),
  pairing: ({ pairings }) => dishes(pairings),
  town: ({ town }) => [town ?? ''],
  // In the journal only.
  outcome: (bottle) => [bottle.given ? 'given' : isOutside(bottle) ? 'outside' : 'drunk'],
  rating: (bottle) => (stars(bottle) ? [String(stars(bottle))] : []),
  year: ({ consumedAt }) => [localDay(new Date(consumedAt ?? '')).slice(0, 4)],
  place: (bottle) => [told(bottle).place ?? ''],
  occasion: ({ occasion }) => [occasion ?? ''],
  dish: (bottle) => dishes(told(bottle).dishes),
  recipient: ({ givenTo }) => [givenTo ?? ''],
};

export const FILTERS = ['color', 'appellation', 'producer', 'vintage', 'grape', 'pairing', 'town'];
export const JOURNAL_FILTERS = ['outcome', 'rating', 'year', 'place', 'occasion', 'dish', 'recipient', ...FILTERS];

// The same whatever the capitals, accents and spaces.
const filterKey = (/** @type {string} */ value) => fold(spaced(value));

// "Agneau rôti, gibier et fromages" is three dishes. The text can be in any language the labels are in.
/** @param {string | null | undefined} text */
export const dishes = (text) => String(text ?? '').normalize('NFC').split(/[,;:.…•·/+&()\n]|\s[-–]\s|\s(?:et|ou|and|or)\s/i)
  .map((dish) => spaced(dish).replace(/^(?:(?:et|ou|and|or|avec|with) )?(?:(?:de la|du|des|les?|la|une?|the) |(?:de )?l['’])?/i, ''))
  .filter((dish) => /\p{L}/u.test(dish) && !/^etc$/i.test(dish))
  .map((dish) => dish[0].toUpperCase() + dish.slice(1));

// The values of each filter among the bottles in the cellar, or among those of the journal, once each.
/**
 * @param {Cellar} state
 * @param {boolean} journal
 * @returns {Record<string, FilterChoice[]>}
 */
export function filterChoices(state, journal = false) {
  const bottles = journal ? history(state) : stock(state);
  return Object.fromEntries((journal ? JOURNAL_FILTERS : FILTERS).map((filter) => {
    const names = bottles.flatMap(VALUES[filter]).map(spaced).filter(Boolean).sort(compare);
    const choices = [...new Map(names.map((name) => [filterKey(name), name]))].map(([key, name]) => ({ key, name })).sort((a, b) => compare(a.key, b.key));
    if (filter === 'color') choices.sort((a, b) => COLORS.indexOf(a.key) - COLORS.indexOf(b.key));
    if (filter === 'outcome') choices.sort((a, b) => OUTCOMES.indexOf(a.key) - OUTCOMES.indexOf(b.key));
    if (['vintage', 'year', 'rating'].includes(filter)) choices.reverse(); // the latest, or the best, first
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
