// What a cellar holds, and how to read it. Every record carries "updatedAt", and deletions are marked ("deletedAt"), so that two
// phones can be merged. Records are only changed in model.js, and by merging.

import { compare, fold, spaced } from './text.js';

export const COLORS = ['rouge', 'blanc', 'rose', 'bulles', 'autre']; // stored values, translated by the interface
export const SIZES = [37.5, 50, 75, 150]; // usual bottles, in cl
export const GLASS = 12.5; // the usual glass, in cl
const SMALLEST_BOTTLE = 18.7; // in cl
export const LEVELS = 4;
export const MAX_CAPACITY = 20;

// Photos of the labels: one record for each side of a wine, in an optional section. It is not in the record of the wine, so that a
// change of the wine on another device cannot bring back a deleted photo. The files themselves are elsewhere: see album.js.
export const SIDES = ['front', 'back'];

export const now = () => new Date().toISOString();

// Always later than the previous change, even if a phone's clock is behind.
/** @param {string} previous */
export const after = (previous) => new Date(Date.parse(previous) + 1).toISOString();

/** @param {Shelf | Wine | Bottle | CellarInfo | Wish | LabelPhoto} item */
export const stamp = (item) => {
  const next = item.updatedAt ? after(item.updatedAt) : '';
  item.updatedAt = now() > next ? now() : next;
};

export const newId = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);

// The day of a date on this device, such as "2026-12-31".
export const localDay = (date = new Date()) => [String(date.getFullYear()).padStart(4, '0'), ...[date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0'))].join('-');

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

/** @param {Cellar} state */
export const shelves = (state) => state.shelves.filter((s) => !s.deletedAt);

// The first name that no shelf has: A, B, C...
/** @param {Cellar} state */
export function freeShelfName(state) {
  const used = new Set(shelves(state).map((s) => s.name));
  let n = 0;
  while (used.has(shelfName(n))) n++;
  return shelfName(n);
}

/** @param {number} n */
const shelfName = (n) => (n < 26 ? String.fromCharCode(65 + n) : `E${n + 1}`);

// Whether a bottle was taken along to a meal, and is not drunk yet. An earlier version, which does not know it, shows it as unplaced and
// can place it: it is then back in the cellar.
/** @param {Bottle} bottle */
export const isAway = ({ away, consumedAt, position }) => Boolean(away && !consumedAt && !position);

// The meal a bottle is taken along to, whatever the file holds.
/**
 * @param {Bottle} bottle
 * @returns {Meal}
 */
export function awayFor({ away }) {
  const text = (/** @type {unknown} */ value) => (typeof value === 'string' ? value : '');
  return { day: isDay(away?.day) ? text(away?.day) : '', place: text(away?.place), occasion: text(away?.occasion) };
}

// Whether a text is a day that exists, such as "2026-12-31".
/** @param {unknown} day */
export function isDay(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(day)) return false;
  const date = new Date(`${day}T12:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day; // February 30 would become a day of March
}

// The day to suggest when a bottle leaves for good: the one of the meal, unless it is still to come.
/** @param {Bottle} bottle */
export function leavingDay(bottle) {
  const { day } = awayFor(bottle);
  return day && day < localDay() ? day : localDay();
}

// Bottles in the cellar as saved, to change them.
/** @param {Cellar} state */
export const stored = (state) => state.bottles.filter((b) => !b.deletedAt && !b.consumedAt && !isAway(b));

/** @param {Position} position */
export const slotKey = ({ shelfId, level, slot }) => `${shelfId}/${level}/${slot}`;

// To look for many slots without going through the whole cellar for each.
/**
 * @template {Bottle} T
 * @param {T[]} bottles
 */
export const bySlot = (bottles) => new Map(bottles.flatMap((b) => (b.position ? [[slotKey(b.position), b]] : [])));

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

// The bottles taken along, the next meal first. Those without a day come last.
/** @param {Cellar} state */
export const away = (state) => describe(state, state.bottles.filter((b) => !b.deletedAt && isAway(b)))
  .sort((a, b) => compare(awayFor(a).day || '~', awayFor(b).day || '~') || compare(a.id, b.id));

// Whether a bottle was drunk elsewhere, without ever being in the cellar. An earlier version, which does not know it, can put it in the
// cellar: it is then a bottle like the others.
/** @param {Bottle} bottle */
export const isOutside = ({ outside, consumedAt, given }) => Boolean(outside && consumedAt && !given);

// Whether a wine drunk elsewhere was served by the glass: there is less of it than in any usual bottle.
/** @param {Bottle} bottle */
export const isGlass = (bottle) => isOutside(bottle) && Boolean(bottle.size && bottle.size < SMALLEST_BOTTLE);

// The bottles that left the cellar, drunk or given away, and those drunk elsewhere.
/** @param {Cellar} state */
export const history = (state) => describe(state, state.bottles.filter((b) => !b.deletedAt && b.consumedAt))
  .sort((a, b) => compare(b.consumedAt ?? '', a.consumedAt ?? ''));

// Whether a bottle was drunk during an outing: it was drunk elsewhere, or taken from the cellar to a place.
/** @param {Bottle} bottle */
export const isOnOuting = (bottle) => isOutside(bottle) || Boolean(bottle.consumedAt && !bottle.given && spaced(bottle.place));

// Outings are not saved: the same day, place and occasion make one, whatever the capitals, accents and spaces.
/** @param {Bottle} bottle */
export const outingKey = ({ consumedAt, place, occasion }) => JSON.stringify([localDay(new Date(consumedAt ?? '')), ...[place, occasion].map((text) => fold(spaced(text)))]);

// The outings of the journal, even those of a single wine, with their wines in the order they were recorded.
/**
 * @param {Cellar} state
 * @returns {Map<string, Outing>}
 */
export function outings(state) {
  /** @type {Map<string, Outing>} */
  const found = new Map();
  for (const bottle of describe(state, state.bottles.filter((b) => !b.deletedAt && isOnOuting(b))).sort((a, b) => compare(a.consumedAt ?? '', b.consumedAt ?? ''))) {
    const key = outingKey(bottle);
    const outing = found.get(key);
    if (outing) outing.bottles.push(bottle);
    else found.set(key, { key, day: localDay(new Date(bottle.consumedAt ?? '')), place: spaced(bottle.place), occasion: spaced(bottle.occasion), bottles: [bottle] });
  }
  return found;
}

// Bottles of the journal in the same order, except that those of an outing of several wines are together, where the first one was.
/**
 * @param {Cellar} state
 * @param {BottleView[]} bottles
 * @returns {{ outing: Outing | null, bottles: BottleView[] }[]}
 */
export function byOuting(state, bottles) {
  const all = outings(state);
  const shown = new Set(bottles.map((b) => b.id));
  const done = new Set();
  /** @type {{ outing: Outing | null, bottles: BottleView[] }[]} */
  const parts = [];
  for (const bottle of bottles) {
    const outing = isOnOuting(bottle) ? all.get(outingKey(bottle)) : null;
    if (!outing || outing.bottles.length < 2) {
      const last = parts.at(-1);
      if (last && !last.outing) last.bottles.push(bottle);
      else parts.push({ outing: null, bottles: [bottle] });
    } else if (!done.has(outing.key)) {
      done.add(outing.key);
      parts.push({ outing, bottles: outing.bottles.filter((b) => shown.has(b.id)) });
    }
  }
  return parts;
}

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
  const views = new Map(state.wines.map((wine) => [wine.id, { wine, stock: [], away: [], drunk: [], given: [], outside: [] }]));
  for (const bottle of stock(state)) views.get(bottle.wineId)?.stock.push(bottle);
  for (const bottle of away(state)) views.get(bottle.wineId)?.away.push(bottle);
  for (const bottle of history(state)) views.get(bottle.wineId)?.[isOutside(bottle) ? 'outside' : bottle.given ? 'given' : 'drunk'].push(bottle);
  return [...views.values()].filter((view) => view.stock.length || view.away.length || view.drunk.length || view.given.length || view.outside.length);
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

// What makes two bottles the same wine.
export const WINE_KEY = ['name', 'vintage', 'color', 'producer', 'appellation'];

// Ignores case and accents. "/" separates the fields, so it is replaced inside them.
/** @param {any} wine */
export const wineKey = (wine) => WINE_KEY.map((field) => fold(wine[field] ?? '').trim().replace(/%/g, '%25').replace(/\//g, '%2F')).join('/');

// The same wine gets the same id on every device.
/** @param {any} wine */
export const wineIdFor = (wine) => `wine/${wineKey(wine)}`;

/**
 * @param {Cellar} state
 * @param {string} id
 */
export const bottlesOf = (state, id) => state.bottles.filter((b) => b.wineId === id && !b.deletedAt);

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

// A file can contain any value: an invalid rating is ignored, but left as is in the data.
/** @param {Bottle} bottle */
export const stars = ({ rating }) => (Number.isInteger(rating) && Number(rating) >= 1 && Number(rating) <= 5 ? Number(rating) : 0);

/** @param {{ drinkTo: number | null }} bottle */
export const isDue = (bottle, year = new Date().getFullYear()) => Boolean(bottle.drinkTo && bottle.drinkTo <= year + 1);

// Wishlist: the wines to buy, for all the cellars. It is an optional section of the first cellar.
/** @param {Cellar} state */
export const wishes = (state) => (state.wishes ?? []).filter((w) => !w.deletedAt);

// A file name also becomes an address: only what the app writes is accepted.
/** @param {LabelPhoto} photo */
export const hasFile = ({ file, deletedAt }) => !deletedAt && typeof file === 'string' && /^[0-9a-f]{64}$/.test(file);

/** @type {(state: Cellar, id: string, side: string) => LabelPhoto | undefined} */
export const photoRecord = (state, id, side) => state.photos?.find((p) => p.id === `${side}/${id}`);

/**
 * @param {Cellar} state
 * @param {string} id of the wine
 * @param {string} side
 */
export function photoOf(state, id, side) {
  const photo = photoRecord(state, id, side);
  return photo && hasFile(photo) ? /** @type {string} */ (photo.file) : null;
}

// The files still needed. Those of a wine without any bottle left are not: nothing shows them.
/** @param {Cellar} state */
export function usedPhotos(state) {
  const wineIds = new Set(state.bottles.filter((b) => !b.deletedAt).map((b) => b.wineId));
  return new Set((state.photos ?? []).filter((p) => hasFile(p) && wineIds.has(p.wineId)).map((p) => /** @type {string} */ (p.file)));
}
