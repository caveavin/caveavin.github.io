// Cellar logic, with no access to the DOM or to storage.
// Every record carries "updatedAt", and deletions are marked ("deletedAt"),
// so that two phones can be merged.

import { AppError } from './errors.js';

// Data format number, separate from the app version.
// Only increase it for a breaking change (see AGENTS.md), with a migration below.
export const FORMAT = 2;
// MIGRATIONS[n] converts data from format n to format n + 1.
/** @type {Record<number, (data: any) => any>} */
const MIGRATIONS = { 1: createWines };

export const COLORS = ['rouge', 'blanc', 'rose', 'bulles', 'autre']; // stored values, translated by the interface
export const SIZES = [37.5, 50, 75, 150]; // usual bottles, in cl
export const LEVELS = 4;
export const MAX_CAPACITY = 20;
const TEXT_FIELDS = ['name', 'producer', 'appellation', 'notes'];
const NUMBER_FIELDS = ['vintage', 'price', 'drinkFrom', 'drinkTo', 'alcohol', 'size'];
// What makes two bottles the same wine.
const WINE_KEY = ['name', 'vintage', 'color', 'producer', 'appellation'];

const now = () => new Date().toISOString();
// Always later than the previous change, even if a phone's clock is behind.
/** @param {string} previous */
const after = (previous) => new Date(Date.parse(previous) + 1).toISOString();
/** @param {Shelf | Wine | Bottle | CellarInfo | Wish | LabelPhoto} item */
const stamp = (item) => {
  const next = item.updatedAt ? after(item.updatedAt) : '';
  item.updatedAt = now() > next ? now() : next;
};
const newId = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);

export function createCellar(shelfCount = 3, capacity = 10) {
  /** @type {Cellar} */
  const state = { version: FORMAT, shelves: [], wines: [], bottles: [] };
  for (let i = 0; i < shelfCount; i++) addShelf(state, capacity);
  // The initial layout must give way to a layout already changed elsewhere.
  state.shelves.forEach((s, i) => { s.id = `initiale-${i}`; s.updatedAt = new Date(0).toISOString(); });
  return state;
}

/** @param {Cellar} state */
export const shelves = (state) => state.shelves.filter((s) => !s.deletedAt);

// Bottles as saved, to change them.
/** @param {Cellar} state */
const stored = (state) => state.bottles.filter((b) => !b.deletedAt && !b.consumedAt);
/** @param {Position} position */
const slotKey = ({ shelfId, level, slot }) => `${shelfId}/${level}/${slot}`;
// To look for many slots without going through the whole cellar for each.
/**
 * @template {Bottle} T
 * @param {T[]} bottles
 */
const bySlot = (bottles) => new Map(bottles.flatMap((b) => (b.position ? [[slotKey(b.position), b]] : [])));

// Bottles as displayed, with the details of their wine. These are copies: changing them has no effect.
/**
 * @param {Cellar} state
 * @param {Bottle[]} bottles
 * @returns {BottleView[]}
 */
function describe(state, bottles) {
  const byId = new Map(state.wines.map((wine) => [wine.id, wine]));
  return bottles.map((bottle) => {
    const { name, producer, appellation, vintage, drinkFrom, drinkTo, color, grapes, town, pairings, alcohol, notes } = /** @type {Wine} */ (byId.get(bottle.wineId));
    return { ...bottle, name, producer, appellation, vintage, drinkFrom, drinkTo, color, grapes, town, pairings, alcohol, wineNotes: notes };
  });
}

/** @param {Cellar} state */
export const stock = (state) => describe(state, stored(state));
// The bottles that left the cellar, drunk or given away.
/** @param {Cellar} state */
export const history = (state) => describe(state, state.bottles.filter((b) => !b.deletedAt && b.consumedAt))
  .sort((a, b) => compare(b.consumedAt ?? '', a.consumedAt ?? ''));
/** @param {Cellar} state */
export const unplaced = (state) => stock(state).filter((b) => !b.position);
// Returns what gives the bottle of a slot, if any.
/**
 * @param {Cellar} state
 * @returns {(position: Position) => BottleView | undefined}
 */
export function bottleFinder(state) {
  const found = bySlot(stock(state));
  return (position) => found.get(slotKey(position));
}

// The wines with their bottles. A wine whose bottles were all deleted is not listed.
/**
 * @param {Cellar} state
 * @returns {WineView[]}
 */
export function wines(state) {
  /** @type {Map<string, WineView>} */
  const views = new Map(state.wines.map((wine) => [wine.id, { wine, stock: [], drunk: [], given: [] }]));
  for (const bottle of stock(state)) views.get(bottle.wineId)?.stock.push(bottle);
  for (const bottle of history(state)) views.get(bottle.wineId)?.[bottle.given ? 'given' : 'drunk'].push(bottle);
  return [...views.values()].filter((view) => view.stock.length || view.drunk.length || view.given.length);
}

// The average of the ratings given, or null.
/** @param {Bottle[]} drunk */
export function averageRating(drunk) {
  const ratings = drunk.map(stars).filter(Boolean);
  return ratings.length ? { value: ratings.reduce((sum, n) => sum + n, 0) / ratings.length, count: ratings.length } : null;
}

/**
 * @param {Cellar} state
 * @param {Position | null} position
 */
export function address(state, position) {
  if (!position) return null;
  const shelf = shelves(state).find((s) => s.id === position.shelfId);
  if (!shelf) return null;
  return `${shelf.name}-${position.level + 1}-${String(position.slot + 1).padStart(2, '0')}`;
}

/** @param {Cellar} state */
export function addShelf(state, capacity = 10) {
  const used = new Set(shelves(state).map((s) => s.name));
  let n = 0;
  while (used.has(shelfName(n))) n++;
  const shelf = { id: newId(), name: shelfName(n), levels: Array(LEVELS).fill(capacity), updatedAt: now() };
  state.shelves.push(shelf);
  return shelf;
}

/** @param {number} n */
const shelfName = (n) => (n < 26 ? String.fromCharCode(65 + n) : `E${n + 1}`);

/**
 * @param {Cellar} state
 * @param {string} shelfId
 * @param {number} level
 * @param {number} capacity
 */
export function resizeLevel(state, shelfId, level, capacity) {
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > MAX_CAPACITY) {
    throw new AppError('capacity', MAX_CAPACITY);
  }
  const shelf = findShelf(state, shelfId);
  const blocking = stored(state).some((b) => b.position?.shelfId === shelfId
    && b.position.level === level && b.position.slot >= capacity);
  if (blocking) throw new AppError('levelInUse');
  shelf.levels[level] = capacity;
  stamp(shelf);
}

/**
 * @param {Cellar} state
 * @param {string} shelfId
 */
export function removeShelf(state, shelfId) {
  const shelf = findShelf(state, shelfId);
  if (stored(state).some((b) => b.position?.shelfId === shelfId)) {
    throw new AppError('shelfInUse');
  }
  shelf.deletedAt = now();
  stamp(shelf);
}

/**
 * @param {Cellar} state
 * @param {Position | null} from
 */
export function freeSlots(state, from = null) {
  /** @type {Position[]} */
  const all = [];
  const taken = bySlot(stored(state));
  for (const { id: shelfId, levels } of shelves(state)) {
    levels.forEach((capacity, level) => {
      for (let slot = 0; slot < capacity; slot++) {
        const position = { shelfId, level, slot };
        if (!taken.has(slotKey(position))) all.push(position);
      }
    });
  }
  if (!from) return all;
  const start = all.findIndex((p) => slotKey(p) === slotKey(from));
  return start < 0 ? all : [...all.slice(start), ...all.slice(0, start)];
}

// Adds "quantity" identical bottles, stored one after another starting at "from".
// Without "from", or when space runs out, they stay unplaced.
/**
 * @param {Cellar} state
 * @param {Fields} fields
 * @param {number} quantity
 * @param {Position | null} from
 * @param {string[]} read fields read on a label and left as they were: they never replace what is known of the wine
 */
export function addBottles(state, fields, quantity = 1, from = null, read = []) {
  const data = clean(fields);
  checkQuantity(quantity);
  const wineId = wineFor(state, data, read).id;
  const slots = from ? freeSlots(state, from) : [];
  /** @type {Bottle[]} */
  const added = [];
  for (let i = 0; i < quantity; i++) {
    const bottle = { id: newId(), wineId, price: data.price, ...(data.size != null && { size: data.size }), notes: data.notes, position: slots[i] ?? null, updatedAt: now() };
    state.bottles.push(bottle);
    added.push(bottle);
  }
  return added;
}

// Ignores case and accents. "/" separates the fields, so it is replaced inside them.
/** @param {any} wine */
const wineKey = (wine) => WINE_KEY.map((field) => fold(wine[field] ?? '').trim().replace(/%/g, '%25').replace(/\//g, '%2F')).join('/');
// The same wine gets the same id on every device.
/** @param {any} wine */
const wineId = (wine) => `wine/${wineKey(wine)}`;

/** @param {BottleDetails} data */
const wineDetails = ({ name, producer, appellation, vintage, drinkFrom, drinkTo, color, grapes, town, pairings, alcohol }) => ({ name, producer, appellation, vintage, drinkFrom, drinkTo, color, grapes, town, pairings, alcohol });

/**
 * @param {Cellar} state
 * @param {string} id
 */
const bottlesOf = (state, id) => state.bottles.filter((b) => b.wineId === id && !b.deletedAt);

// Changes a record only if a value differs, so that nothing is sent for nothing. Returns what changed.
/**
 * @param {Wine | Bottle} item
 * @param {Record<string, any>} data
 */
function assign(item, data) {
  const known = /** @type {Record<string, any>} */ (item);
  const changes = Object.fromEntries(Object.entries(data).filter(([key, value]) => canonical(known[key] ?? '') !== canonical(value ?? '')));
  if (Object.keys(changes).length) {
    Object.assign(item, changes);
    stamp(item);
  }
  return changes;
}

// What does not identify a wine: the new values, and the known ones where there is none.
/**
 * @param {Wine} known
 * @param {WineDetails} data
 */
const completed = (known, data) => {
  const [drinkFrom, drinkTo] = [data.drinkFrom ?? known.drinkFrom, data.drinkTo ?? known.drinkTo];
  // A new year that contradicts the other one replaces both.
  const years = drinkFrom && drinkTo && drinkFrom > drinkTo ? { drinkFrom: data.drinkFrom, drinkTo: data.drinkTo } : { drinkFrom, drinkTo };
  return { ...years, grapes: data.grapes ?? known.grapes, town: data.town ?? known.town, pairings: data.pairings ?? known.pairings, alcohol: data.alcohol ?? known.alcohol };
};

// The known wine with these details, or a new one. The other details complete or replace the known ones.
/**
 * @param {Cellar} state
 * @param {BottleDetails} data
 * @param {string[]} read as for "addBottles"
 */
function wineFor(state, data, read = []) {
  const key = wineKey(data);
  const same = state.wines.filter((w) => wineKey(w) === key);
  const known = same.find((w) => bottlesOf(state, w.id).length) ?? same[0];
  if (known) {
    /** @type {Record<string, any>} */
    const values = { ...data };
    const dated = known.drinkFrom || known.drinkTo; // both years go together
    for (const field of read) if (field.startsWith('drink') ? dated : known[/** @type {keyof Wine} */ (field)]) values[field] = null;
    assign(known, completed(known, /** @type {BottleDetails} */ (values)));
    return known;
  }
  // The id may belong to a wine that was renamed since.
  const id = state.wines.some((w) => w.id === wineId(data)) ? newId() : wineId(data);
  const { grapes, town, pairings, alcohol, ...details } = wineDetails(data);
  const wine = { id, ...details, ...(grapes && { grapes }), ...(town && { town }), ...(pairings && { pairings }), ...(alcohol != null && { alcohol }), notes: '', updatedAt: now() };
  state.wines.push(wine);
  return wine;
}

// Changes a wine, for all its bottles. If it becomes the same as another one, their bottles are brought together.
/**
 * @param {Cellar} state
 * @param {string} id
 * @param {Fields} fields
 */
export function updateWine(state, id, fields) {
  const wine = findWine(state, id);
  const cleaned = clean(fields);
  const data = { ...wineDetails(cleaned), notes: cleaned.notes };
  const key = wineKey(data);
  const twin = state.wines.find((w) => w.id !== id && wineKey(w) === key && bottlesOf(state, w.id).length);
  if (!twin) { assign(wine, data); return; }
  assign(twin, {
    ...data,
    ...completed(twin, data),
    notes: [...new Set([twin.notes, data.notes])].filter(Boolean).join('\n'),
  });
  for (const bottle of bottlesOf(state, id)) assign(bottle, { wineId: twin.id });
  for (const side of SIDES) {
    const file = photoOf(state, id, side);
    if (file && !photoOf(state, twin.id, side)) setPhoto(state, twin.id, side, file);
  }
}

// The other bottles of the same wine, consumed or not.
/**
 * @param {Cellar} state
 * @param {string} id
 */
export const identical = (state, id) => bottlesOf(state, findBottle(state, id).wineId).filter((b) => b.id !== id);

// With "all", the wine is corrected for all its bottles, and a new price or new notes are copied to them,
// but not the size: a magnum stays a magnum.
// Without it, only this bottle changes: with other details, it leaves its wine for another one.
/**
 * @param {Cellar} state
 * @param {string} id
 * @param {Fields} fields
 */
export function updateBottle(state, id, fields, all = false) {
  const bottle = findBottle(state, id);
  const wine = findWine(state, bottle.wineId);
  const others = identical(state, id);
  const data = clean({ ...wineDetails({ ...wine, price: null }), ...fields });
  const changes = assign(bottle, { price: data.price, size: data.size, notes: data.notes });
  delete changes.size;
  if (all || !others.length) updateWine(state, wine.id, { ...wineDetails(data), notes: wine.notes });
  else if (wineKey(data) !== wineKey(wine)) assign(bottle, { wineId: wineFor(state, data).id });
  if (all) for (const other of others) assign(other, changes);
}

/**
 * @param {Cellar} state
 * @param {string} id
 * @param {Position | null} position
 */
export function moveBottle(state, id, position) {
  const bottle = findInStock(state, id);
  if (position) {
    const shelf = findShelf(state, position.shelfId);
    if (!(position.slot >= 0 && position.slot < shelf.levels[position.level])) throw new AppError('noSlot');
    const other = bySlot(stored(state)).get(slotKey(position));
    // Occupied slot: the two bottles swap places.
    if (other && other.id !== id) {
      other.position = bottle.position;
      stamp(other);
    }
  }
  bottle.position = position ? { ...position } : null;
  stamp(bottle);
}

/**
 * @param {Cellar} state
 * @param {string} id
 * @param {number | null} rating
 * @param {string} comment
 * @param {string} day such as "2026-12-31"
 * @param {string} occasion
 */
export function drinkBottle(state, id, rating = null, comment = '', day = localDay(), occasion = '') {
  const bottle = findInStock(state, id);
  Object.assign(bottle, { position: null, consumedAt: consumptionDate(day), rating: rating || null, comment: String(comment).trim(), occasion: String(occasion).trim() });
  stamp(bottle);
}

// Versions before 0.15 do not know "given": they show the bottle as drunk, without a rating.
/**
 * @param {Cellar} state
 * @param {string} id
 * @param {string} givenTo
 * @param {string} occasion
 * @param {string} day such as "2026-12-31"
 */
export function giveBottle(state, id, givenTo = '', occasion = '', day = localDay()) {
  drinkBottle(state, id, null, '', day, occasion);
  Object.assign(findBottle(state, id), { given: true, givenTo: String(givenTo).trim() });
}

/**
 * @param {Cellar} state
 * @param {string} id
 * @param {string} givenTo
 * @param {string} occasion
 * @param {string} day
 */
export function changeGift(state, id, givenTo, occasion, day) {
  if (!findBottle(state, id).given) throw new AppError('noBottle');
  changeDrinkDate(state, id, day, occasion);
  assign(findBottle(state, id), { givenTo: String(givenTo).trim() });
}

// Undoes "drinkBottle" and "giveBottle". The slot may have been taken since: the bottle comes back unplaced.
/**
 * @param {Cellar} state
 * @param {string} id
 */
export function putBack(state, id) {
  const bottle = findBottle(state, id);
  if (!bottle.consumedAt) throw new AppError('noBottle');
  delete bottle.consumedAt;
  delete bottle.given;
  delete bottle.givenTo;
  delete bottle.occasion;
  delete bottle.rating;
  delete bottle.comment;
  stamp(bottle);
}

// Corrects the day a bottle was drunk or given, and the occasion.
/**
 * @param {Cellar} state
 * @param {string} id
 * @param {string} day
 * @param {string} [occasion] left as is if not given
 */
export function changeDrinkDate(state, id, day, occasion = findBottle(state, id).occasion) {
  const bottle = findBottle(state, id);
  if (!bottle.consumedAt) throw new AppError('noBottle');
  if (day !== localDay(new Date(bottle.consumedAt))) assign(bottle, { consumedAt: consumptionDate(day) });
  assign(bottle, { occasion: String(occasion ?? '').trim() });
}

// The day of a date on this device, such as "2026-12-31".
export const localDay = (date = new Date()) => [String(date.getFullYear()).padStart(4, '0'), ...[date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0'))].join('-');

// Another day than today is saved at noon in UTC, so that devices in other time zones show the same day.
/** @param {string} day */
function consumptionDate(day) {
  if (day === localDay()) return now();
  const date = new Date(`${day}T12:00:00.000Z`);
  // The last check refuses a day that does not exist, such as February 30.
  if (Number.isNaN(date.getTime()) || day < '1900' || day > localDay() || date.toISOString().slice(0, 10) !== day) throw new AppError('drinkDate');
  return date.toISOString();
}

/**
 * @param {Cellar} state
 * @param {string} id
 */
export function deleteBottle(state, id) {
  const bottle = findBottle(state, id);
  bottle.deletedAt = now();
  stamp(bottle);
}

// A file can contain any value: an invalid rating is ignored, but left as is in the data.
/** @param {Bottle} bottle */
export const stars = ({ rating }) => (Number.isInteger(rating) && Number(rating) >= 1 && Number(rating) <= 5 ? Number(rating) : 0);

/** @param {{ drinkTo: number | null }} bottle */
export const isDue = (bottle, year = new Date().getFullYear()) => Boolean(bottle.drinkTo && bottle.drinkTo <= year + 1);

/** @param {string} text */
export const fold = (text) => String(text).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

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

const spaced = (/** @type {string} */ text) => String(text ?? '').trim().replace(/\s+/g, ' ');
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

// Grape varieties. A file can contain any value: what is not valid is ignored, but left as is in the data.
/**
 * @param {{ grapes?: unknown }} wine
 * @returns {Grape[]}
 */
export const grapesOf = ({ grapes }) => (Array.isArray(grapes) ? grapes : [])
  .filter((grape) => typeof grape?.name === 'string' && grape.name.trim())
  .map(({ name, percent }) => ({ name, percent: Number.isFinite(percent) && percent > 0 && percent <= 100 ? percent : null }))
  // The main one first. Those without a percentage come last, in alphabetical order.
  .sort((a, b) => (b.percent ?? 0) - (a.percent ?? 0) || compare(fold(a.name), fold(b.name)));

// Each variety once, for 100 % at most. Null if there is none.
/** @param {unknown} value */
function cleanGrapes(value) {
  const grapes = grapesOf({ grapes: value }).map(({ name, percent }) => ({ name: name.trim().replace(/\s+/g, ' '), percent }));
  // The margin is for the rounding of decimals.
  if (grapes.reduce((sum, { percent }) => sum + (percent ?? 0), 0) > 100.001) throw new AppError('grapesTotal');
  if (new Set(grapes.map(({ name }) => fold(name))).size < grapes.length) throw new AppError('grapesTwice');
  return grapes.length ? grapes : null;
}

// Same text for two equivalent states, whatever the order of records and keys.
/**
 * @param {any} value
 * @returns {string}
 */
export function canonical(value) {
  if (Array.isArray(value)) {
    const items = value.map(canonical);
    return `[${(value[0]?.id ? items.sort() : items).join()}]`;
  }
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).filter((k) => value[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join()}}`;
  }
  return JSON.stringify(value);
}

// Merges two states: for each record, the most recent change wins.
// Wines are never deleted: a bottle added on one device cannot lose its wine because of another.
// For shelves, wines and bottles the result does not depend on argument order, so phones converge.
// Unknown sections come from a newer app: they are kept as is, and those of "b"
// (the reference state) win, since this version cannot edit them.
/**
 * @param {Cellar} a
 * @param {Cellar} b
 * @returns {Cellar}
 */
export function merge(a, b) {
  const state = structuredClone({ ...a, ...b, version: Math.max(a.version, b.version), shelves: latest(a.shelves, b.shelves), wines: latest(a.wines, b.wines), bottles: latest(a.bottles, b.bottles) });
  // The name of the cellar follows the same rule as records.
  if (a.cellar && b.cellar) state.cellar = structuredClone(latest([a.cellar], [b.cellar])[0]);
  if (a.wishes || b.wishes) state.wishes = structuredClone(latest(a.wishes ?? [], b.wishes ?? []));
  if (a.photos || b.photos) state.photos = structuredClone(latest(a.photos ?? [], b.photos ?? []));
  repair(state);
  state.shelves.sort((x, y) => x.name.localeCompare(y.name, 'fr') || compare(x.id, y.id));
  return state;
}

/**
 * @param {string} x
 * @param {string} y
 */
export const compare = (x, y) => (x < y ? -1 : Number(x > y));

/**
 * @template {Shelf | Wine | Bottle | CellarInfo | Wish | LabelPhoto} T
 * @param {T[]} a
 * @param {T[]} b
 */
function latest(a, b) {
  /** @type {Map<string, T>} */
  const byId = new Map();
  for (const item of [...a, ...b]) {
    const known = byId.get(item.id);
    const order = known ? compare(item.updatedAt, known.updatedAt) || compare(canonical(item), canonical(known)) : 1;
    if (order > 0) byId.set(item.id, item);
  }
  return [...byId.values()].sort((x, y) => compare(x.id, y.id));
}

// Repairs what two separate changes can make inconsistent.
/** @param {Cellar} state */
function repair(state) {
  const names = new Set();
  for (const shelf of shelves(state)) {
    if (names.has(shelf.name)) {
      const used = new Set(shelves(state).map((s) => s.name));
      let n = 0;
      while (used.has(shelfName(n))) n++;
      shelf.name = shelfName(n);
      shelf.updatedAt = after(shelf.updatedAt);
    }
    names.add(shelf.name);
  }
  // Same slot chosen twice: the last bottle placed keeps it, the other becomes unplaced.
  const taken = new Set();
  const recentFirst = stored(state)
    .sort((x, y) => compare(y.updatedAt, x.updatedAt) || compare(x.id, y.id));
  for (const bottle of recentFirst) {
    if (!bottle.position) continue;
    const { shelfId, level, slot } = bottle.position;
    const shelf = shelves(state).find((s) => s.id === shelfId);
    const key = slotKey(bottle.position);
    if (shelf && slot >= 0 && slot < shelf.levels[level] && !taken.has(key)) {
      taken.add(key);
    } else {
      bottle.position = null;
      bottle.updatedAt = after(bottle.updatedAt);
    }
  }
}

// Wishlist: the wines to buy, for all the cellars. It is an optional section of the first cellar.
/** @param {Cellar} state */
export const wishes = (state) => (state.wishes ?? []).filter((w) => !w.deletedAt);

/**
 * @param {Cellar} state
 * @param {Fields} fields
 */
export function addWish(state, fields) {
  const wish = { id: newId(), ...cleanWish(fields), updatedAt: now() };
  state.wishes = [...(state.wishes ?? []), wish];
  return wish;
}

/**
 * @param {Cellar} state
 * @param {string} id
 * @param {Fields} fields
 */
export function updateWish(state, id, fields) {
  const wish = findWish(state, id);
  Object.assign(wish, cleanWish(fields));
  stamp(wish);
}

/**
 * @param {Cellar} state
 * @param {string} id
 */
export function deleteWish(state, id) {
  const wish = findWish(state, id);
  wish.deletedAt = now();
  stamp(wish);
}

/**
 * @param {Cellar} state
 * @param {string} id
 */
export function findWish(state, id) {
  const wish = wishes(state).find((w) => w.id === id);
  if (!wish) throw new AppError('noWish');
  return wish;
}

/** @param {Fields} fields */
function cleanWish(fields) {
  const { name, producer, appellation, notes, vintage, price, color } = clean(fields);
  const quantity = Number(fields.quantity);
  checkQuantity(quantity);
  return { name, producer, appellation, notes, vintage, price, color, where: String(fields.where ?? '').trim(), quantity };
}

// Photos of the labels: one record for each side of a wine, in an optional section. It is not in the record of the wine, so that a
// change of the wine on another device cannot bring back a deleted photo. The files themselves are elsewhere: see album.js.
export const SIDES = ['front', 'back'];

// A file name also becomes an address: only what the app writes is accepted.
/** @param {LabelPhoto} photo */
const hasFile = ({ file, deletedAt }) => !deletedAt && typeof file === 'string' && /^[0-9a-f]{64}$/.test(file);

/** @type {(state: Cellar, id: string, side: string) => LabelPhoto | undefined} */
const photoRecord = (state, id, side) => state.photos?.find((p) => p.id === `${side}/${id}`);

/**
 * @param {Cellar} state
 * @param {string} id of the wine
 * @param {string} side
 */
export function photoOf(state, id, side) {
  const photo = photoRecord(state, id, side);
  return photo && hasFile(photo) ? /** @type {string} */ (photo.file) : null;
}

// Adds, replaces or, without a file, deletes a photo.
/**
 * @param {Cellar} state
 * @param {string} id of the wine
 * @param {string} side
 * @param {string | null} file
 */
export function setPhoto(state, id, side, file) {
  findWine(state, id);
  if (photoOf(state, id, side) === file) return;
  let photo = photoRecord(state, id, side);
  if (!photo) {
    photo = { id: `${side}/${id}`, wineId: id, side, updatedAt: '' };
    state.photos = [...(state.photos ?? []), photo];
  }
  delete photo.file;
  delete photo.deletedAt;
  Object.assign(photo, file ? { file } : { deletedAt: now() });
  stamp(photo);
}

// The files still needed. Those of a wine without any bottle left are not: nothing shows them.
/** @param {Cellar} state */
export function usedPhotos(state) {
  const wineIds = new Set(state.bottles.filter((b) => !b.deletedAt).map((b) => b.wineId));
  return new Set((state.photos ?? []).filter((p) => hasFile(p) && wineIds.has(p.wineId)).map((p) => /** @type {string} */ (p.file)));
}

// Named cellars. The first cellar of a device needs no "cellar" section until it is renamed.
/** @param {string} name */
export function cellarName(name) {
  const text = name.trim().replace(/\s+/g, ' ').slice(0, 40);
  if (!text) throw new AppError('cellarName');
  return text;
}

/**
 * @param {string} name
 * @returns {Cellar}
 */
export function createNamedCellar(name) {
  return { ...createCellar(1, 8), cellar: { id: newId(), name: cellarName(name), updatedAt: now() } };
}

/**
 * @param {Cellar} state
 * @param {string} name
 */
export function renameCellar(state, name) {
  const text = cellarName(name);
  state.cellar ??= { id: 'main', name: text, updatedAt: '' };
  state.cellar.name = text;
  stamp(state.cellar);
}

// Marked, never erased, so that every device learns it.
/** @param {Cellar} state */
export function deleteCellar(state) {
  if (!state.cellar) return;
  state.cellar.deletedAt = now();
  stamp(state.cellar);
}

// A new cellar always has an id of its own. The first one has none until it is renamed.
const isFirst = (/** @type {Cellar} */ state) => !state.cellar || state.cellar.id === 'main';

// An imported backup brings its bottles, not the identity of the cellar it comes from.
/**
 * @param {Cellar} backup
 * @param {Cellar} current
 * @returns {Cellar}
 */
export function adopt(backup, current) {
  const content = { ...backup };
  delete content.cellar;
  // The wishlist is only kept in the first cellar. A backup without one, from an earlier version, does not erase it.
  delete content.wishes;
  const wishlist = isFirst(current) ? backup.wishes ?? current.wishes : undefined;
  if (wishlist) content.wishes = wishlist;
  // Nor does it erase the photos of the wines it brings back.
  if (!content.photos && current.photos) content.photos = current.photos;
  if (current.cellar) content.cellar = current.cellar;
  // A file changed by hand can put two bottles in the same slot: merging it with itself repairs it, as for any other device.
  return merge(content, content);
}

// The content of an export: what the app shows, without the marks left by deletions. Only synchronization needs those.
/**
 * @param {Cellar} state
 * @returns {Cellar}
 */
export const backup = (state) => ({
  ...state,
  shelves: shelves(state),
  wines: state.wines.filter((w) => bottlesOf(state, w.id).length),
  bottles: state.bottles.filter((b) => !b.deletedAt),
  ...(state.wishes && { wishes: wishes(state) }),
  ...(state.photos && { photos: state.photos.filter((p) => hasFile(p) && bottlesOf(state, p.wineId).length) }),
});

// The name of a cellar as part of a branch name.
/** @param {string} name */
export const slug = (name) => fold(name).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'cave';

// Validates an imported or received file before it is used.
// An older format is migrated; a newer one is rejected with the "newerData" error.
/**
 * @param {string} text
 * @returns {Cellar}
 */
export function parseBackup(text) {
  /** @type {() => never} */
  const fail = () => { throw new AppError('invalidBackup'); };
  /** @type {any} */
  let data;
  try { data = JSON.parse(text); } catch { fail(); }
  if (!Number.isInteger(data?.version) || data.version < 1) fail();
  if (data.version > FORMAT) {
    throw new AppError('newerData');
  }
  try { data = migrate(data); } catch { fail(); }
  if (![data.shelves, data.wines, data.bottles].every(Array.isArray)) fail();
  const info = data.cellar;
  /** @param {unknown} v */
  const isId = (v) => typeof v === 'string' && v.length > 0;
  /** @param {unknown} v */
  const isDate = (v) => typeof v === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v) && !Number.isNaN(Date.parse(v));
  for (const s of data.shelves) {
    if (!isId(s?.id) || !isDate(s.updatedAt) || typeof s.name !== 'string' || !Array.isArray(s.levels)
      || !s.levels.every((/** @type {unknown} */ c) => Number.isInteger(c) && Number(c) >= 1 && Number(c) <= MAX_CAPACITY)) fail();
  }
  /** @type {(record: any, fields: string[]) => boolean} */
  const hasNumbers = (record, fields) => fields.every((key) => record[key] == null || Number.isFinite(record[key]));
  const known = new Set();
  for (const w of data.wines) {
    if (!isId(w?.id) || !isDate(w.updatedAt) || typeof w.name !== 'string' || !COLORS.includes(w.color)) fail();
    if (!hasNumbers(w, ['vintage', 'drinkFrom', 'drinkTo', 'alcohol'])) fail();
    known.add(w.id);
  }
  for (const b of data.bottles) {
    if (!isId(b?.id) || !isDate(b.updatedAt) || (b.consumedAt && !isDate(b.consumedAt)) || !known.has(b.wineId)) fail();
    const p = b.position;
    if (p && !(isId(p.shelfId) && Number.isInteger(p.level) && Number.isInteger(p.slot))) fail();
    if (!hasNumbers(b, ['price', 'size'])) fail();
  }
  if (data.wishes !== undefined && !Array.isArray(data.wishes)) fail();
  for (const w of data.wishes ?? []) {
    if (!isId(w?.id) || !isDate(w.updatedAt) || typeof w.name !== 'string' || !COLORS.includes(w.color)) fail();
    if (!hasNumbers(w, ['vintage', 'price', 'quantity'])) fail();
  }
  if (data.photos !== undefined && !Array.isArray(data.photos)) fail();
  if (data.photos?.some((/** @type {any} */ p) => !isId(p?.id) || !isDate(p.updatedAt) || !isId(p.wineId))) fail();
  if (info !== undefined && !(isId(info?.id) && isDate(info.updatedAt) && typeof info.name === 'string')) fail();
  return data;
}

/**
 * @param {any} data
 * @param {Record<number, (data: any) => any>} migrations
 * @param {number} target
 */
export function migrate(data, migrations = MIGRATIONS, target = FORMAT) {
  let result = data;
  for (let version = data.version; version < target; version++) {
    result = { ...migrations[version](structuredClone(result)), version: version + 1 };
  }
  return result;
}

// Format 1 to 2: the details common to the bottles of a wine move to a record of their own.
// Two devices can do this separately, and an old backup can be imported later. So a wine has the same id everywhere, and its
// date only keeps the order of the changes, long before any change made in format 2: that one always wins.
/** @param {any} data */
function createWines(data) {
  const { bottles, ...rest } = data;
  /** @type {Map<string, any>} */
  const byId = new Map();
  // The most recent record gives the details, deleted ones last.
  const recentFirst = [...bottles].sort((x, y) => Number(Boolean(x.deletedAt)) - Number(Boolean(y.deletedAt))
    || compare(y.updatedAt, x.updatedAt) || compare(x.id, y.id));
  for (const b of recentFirst) {
    const id = wineId(b);
    if (!byId.has(id)) {
      byId.set(id, {
        id, name: b.name, producer: b.producer ?? '', appellation: b.appellation ?? '', vintage: b.vintage ?? null, drinkFrom: null, drinkTo: null, color: b.color,
        notes: '', updatedAt: new Date(Math.floor(Date.parse(b.updatedAt) / 1000)).toISOString(),
      });
    }
    // A record without a drinking window does not hide the one of another bottle.
    const wine = byId.get(id);
    if (wine.drinkFrom == null && wine.drinkTo == null) Object.assign(wine, { drinkFrom: b.drinkFrom ?? null, drinkTo: b.drinkTo ?? null });
  }
  return {
    ...rest,
    wines: [...byId.values()],
    bottles: bottles.map((/** @type {any} */ b) => {
      const own = { ...b, wineId: wineId(b) };
      for (const field of [...WINE_KEY, 'drinkFrom', 'drinkTo']) delete own[field];
      return own;
    }),
  };
}

/** @param {number} quantity */
function checkQuantity(quantity) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) throw new AppError('quantity');
}

/**
 * @param {Fields} fields
 * @returns {BottleDetails}
 */
function clean(fields) {
  /** @type {any} */
  const data = {};
  for (const key of TEXT_FIELDS) data[key] = String(fields[key] ?? '').trim();
  for (const key of NUMBER_FIELDS) {
    const value = fields[key];
    data[key] = value === '' || value == null || !Number.isFinite(Number(value)) ? null : Number(value);
  }
  if (data.alcohol < 0 || data.alcohol > 100) data.alcohol = null;
  if (data.size <= 0) data.size = null;
  if (data.drinkFrom && data.drinkTo && data.drinkFrom > data.drinkTo) throw new AppError('drinkWindow');
  data.color = COLORS.includes(String(fields.color)) ? fields.color : 'autre';
  data.grapes = cleanGrapes(fields.grapes);
  for (const key of ['town', 'pairings']) data[key] = String(fields[key] ?? '').trim() || null;
  if (!data.name) throw new AppError('nameRequired');
  return data;
}

/**
 * @param {Cellar} state
 * @param {string} id
 */
function findShelf(state, id) {
  const shelf = shelves(state).find((s) => s.id === id);
  if (!shelf) throw new AppError('noShelf');
  return shelf;
}

/**
 * @param {Cellar} state
 * @param {string} id
 */
export function findWine(state, id) {
  const wine = state.wines.find((w) => w.id === id);
  if (!wine) throw new AppError('noBottle');
  return wine;
}

/**
 * @param {Cellar} state
 * @param {string} id
 */
function findBottle(state, id) {
  const bottle = state.bottles.find((b) => b.id === id && !b.deletedAt);
  if (!bottle) throw new AppError('noBottle');
  return bottle;
}

/**
 * @param {Cellar} state
 * @param {string} id
 */
function findInStock(state, id) {
  const bottle = findBottle(state, id);
  if (bottle.consumedAt) throw new AppError('alreadyDrunk');
  return bottle;
}
