// Cellar logic, with no access to the DOM or to storage.
// Every record carries "updatedAt", and deletions are marked ("deletedAt"),
// so that two phones can be merged.

import { AppError } from './errors.js';

// Data format number, separate from the app version.
// Only increase it for a breaking change (see AGENTS.md), with a migration below.
export const FORMAT = 1;
// MIGRATIONS[n] converts data from format n to format n + 1.
/** @type {Record<number, (data: any) => any>} */
const MIGRATIONS = {};

export const COLORS = ['rouge', 'blanc', 'rose', 'bulles', 'autre']; // stored values, translated by the interface
export const LEVELS = 4;
export const MAX_CAPACITY = 20;
const TEXT_FIELDS = ['name', 'producer', 'appellation', 'notes'];
const NUMBER_FIELDS = ['vintage', 'price', 'drinkFrom', 'drinkTo'];

const now = () => new Date().toISOString();
// Always later than the previous change, even if a phone's clock is behind.
/** @param {string} previous */
const after = (previous) => new Date(Date.parse(previous) + 1).toISOString();
/** @param {Shelf | Bottle | CellarInfo | Wish} item */
const stamp = (item) => {
  const next = item.updatedAt ? after(item.updatedAt) : '';
  item.updatedAt = now() > next ? now() : next;
};
const newId = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);

export function createCellar(shelfCount = 3, capacity = 10) {
  /** @type {Cellar} */
  const state = { version: FORMAT, shelves: [], bottles: [] };
  for (let i = 0; i < shelfCount; i++) addShelf(state, capacity);
  // The initial layout must give way to a layout already changed elsewhere.
  state.shelves.forEach((s, i) => { s.id = `initiale-${i}`; s.updatedAt = new Date(0).toISOString(); });
  return state;
}

/** @param {Cellar} state */
export const shelves = (state) => state.shelves.filter((s) => !s.deletedAt);
/** @param {Cellar} state */
export const stock = (state) => state.bottles.filter((b) => !b.deletedAt && !b.consumedAt);
/** @param {Cellar} state */
export const history = (state) => state.bottles
  .filter((b) => !b.deletedAt && b.consumedAt)
  .sort((a, b) => compare(b.consumedAt ?? '', a.consumedAt ?? ''));
/** @param {Cellar} state */
export const unplaced = (state) => stock(state).filter((b) => !b.position);
/**
 * @param {Cellar} state
 * @param {string} shelfId
 * @param {number} level
 * @param {number} slot
 */
export const bottleAt = (state, shelfId, level, slot) => stock(state).find(
  (b) => b.position && b.position.shelfId === shelfId && b.position.level === level && b.position.slot === slot);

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
  const blocking = stock(state).some((b) => b.position?.shelfId === shelfId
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
  if (stock(state).some((b) => b.position?.shelfId === shelfId)) {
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
  for (const shelf of shelves(state)) {
    shelf.levels.forEach((capacity, level) => {
      for (let slot = 0; slot < capacity; slot++) {
        if (!bottleAt(state, shelf.id, level, slot)) all.push({ shelfId: shelf.id, level, slot });
      }
    });
  }
  if (!from) return all;
  const start = all.findIndex((p) => p.shelfId === from.shelfId && p.level === from.level && p.slot === from.slot);
  return start < 0 ? all : [...all.slice(start), ...all.slice(0, start)];
}

// Adds "quantity" identical bottles, stored one after another starting at "from".
// Without "from", or when space runs out, they stay unplaced.
/**
 * @param {Cellar} state
 * @param {Fields} fields
 * @param {number} quantity
 * @param {Position | null} from
 */
export function addBottles(state, fields, quantity = 1, from = null) {
  const data = clean(fields);
  checkQuantity(quantity);
  const slots = from ? freeSlots(state, from) : [];
  /** @type {Bottle[]} */
  const added = [];
  for (let i = 0; i < quantity; i++) {
    const bottle = { id: newId(), ...data, position: slots[i] ?? null, updatedAt: now() };
    state.bottles.push(bottle);
    added.push(bottle);
  }
  return added;
}

/** @param {Bottle} bottle */
const wineKey = (bottle) => [bottle.name, bottle.vintage ?? '', bottle.color, bottle.producer ?? '', bottle.appellation ?? '']
  .map((value) => fold(String(value)).trim()).join('\n');

// The other bottles of the same wine, consumed or not. Price, drinking window and notes can differ.
/**
 * @param {Cellar} state
 * @param {string} id
 */
export function identical(state, id) {
  const key = wineKey(findBottle(state, id));
  return state.bottles.filter((b) => b.id !== id && !b.deletedAt && wineKey(b) === key);
}

// "all" also changes the identical bottles, but only for the fields that differ from the edited bottle: they keep the rest.
/**
 * @param {Cellar} state
 * @param {string} id
 * @param {Fields} fields
 */
export function updateBottle(state, id, fields, all = false) {
  const bottle = findBottle(state, id);
  const data = clean(fields);
  const others = all ? identical(state, id) : [];
  const known = /** @type {Record<string, any>} */ (bottle);
  const changes = Object.fromEntries(Object.entries(data).filter(([key, value]) => (known[key] ?? '') !== (value ?? '')));
  Object.assign(bottle, data);
  stamp(bottle);
  if (!Object.keys(changes).length) return;
  for (const other of others) {
    Object.assign(other, changes);
    stamp(other);
  }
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
    const other = bottleAt(state, position.shelfId, position.level, position.slot);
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
 */
export function drinkBottle(state, id, rating = null, comment = '') {
  const bottle = findInStock(state, id);
  Object.assign(bottle, { position: null, consumedAt: now(), rating: rating || null, comment: String(comment).trim() });
  stamp(bottle);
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

/** @param {Bottle} bottle */
export const isDue = (bottle, year = new Date().getFullYear()) => Boolean(bottle.drinkTo && bottle.drinkTo <= year + 1);

/** @param {string} text */
const fold = (text) => String(text).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/**
 * @param {Bottle} bottle
 * @param {string} query
 * @param {string} color
 * @param {boolean} dueOnly
 */
export function matches(bottle, query, color = '', dueOnly = false) {
  if (color && bottle.color !== color) return false;
  if (dueOnly && !isDue(bottle)) return false;
  const haystack = fold([bottle.name, bottle.producer, bottle.appellation, bottle.vintage, bottle.notes].join(' '));
  return fold(query).split(/\s+/).every((word) => haystack.includes(word));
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
// For shelves and bottles the result does not depend on argument order, so phones converge.
// Unknown sections come from a newer app: they are kept as is, and those of "b"
// (the reference state) win, since this version cannot edit them.
/**
 * @param {Cellar} a
 * @param {Cellar} b
 * @returns {Cellar}
 */
export function merge(a, b) {
  const state = structuredClone({ ...a, ...b, version: Math.max(a.version, b.version), shelves: latest(a.shelves, b.shelves), bottles: latest(a.bottles, b.bottles) });
  // The name of the cellar follows the same rule as records.
  if (a.cellar && b.cellar) state.cellar = structuredClone(latest([a.cellar], [b.cellar])[0]);
  if (a.wishes || b.wishes) state.wishes = structuredClone(latest(a.wishes ?? [], b.wishes ?? []));
  repair(state);
  state.shelves.sort((x, y) => x.name.localeCompare(y.name, 'fr') || compare(x.id, y.id));
  return state;
}

/**
 * @param {string} x
 * @param {string} y
 */
const compare = (x, y) => (x < y ? -1 : Number(x > y));

/**
 * @template {Shelf | Bottle | CellarInfo | Wish} T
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
  const recentFirst = stock(state)
    .sort((x, y) => compare(y.updatedAt, x.updatedAt) || compare(x.id, y.id));
  for (const bottle of recentFirst) {
    if (!bottle.position) continue;
    const { shelfId, level, slot } = bottle.position;
    const shelf = shelves(state).find((s) => s.id === shelfId);
    const key = `${shelfId}/${level}/${slot}`;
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
  return current.cellar ? { ...content, cellar: current.cellar } : content;
}

// The content of an export: what the app shows, without the marks left by deletions. Only synchronization needs those.
/**
 * @param {Cellar} state
 * @returns {Cellar}
 */
export const backup = (state) => ({
  ...state,
  shelves: shelves(state),
  bottles: state.bottles.filter((b) => !b.deletedAt),
  ...(state.wishes && { wishes: wishes(state) }),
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
  data = migrate(data);
  if (!Array.isArray(data.shelves) || !Array.isArray(data.bottles)) fail();
  const info = data.cellar;
  /** @param {unknown} v */
  const isId = (v) => typeof v === 'string' && v.length > 0;
  /** @param {unknown} v */
  const isDate = (v) => typeof v === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v) && !Number.isNaN(Date.parse(v));
  for (const s of data.shelves) {
    if (!isId(s?.id) || !isDate(s.updatedAt) || typeof s.name !== 'string' || !Array.isArray(s.levels)
      || !s.levels.every((/** @type {unknown} */ c) => Number.isInteger(c) && Number(c) >= 1 && Number(c) <= MAX_CAPACITY)) fail();
  }
  for (const b of data.bottles) {
    if (!isId(b?.id) || !isDate(b.updatedAt) || (b.consumedAt && !isDate(b.consumedAt)) || typeof b.name !== 'string' || !COLORS.includes(b.color)) fail();
    const p = b.position;
    if (p && !(isId(p.shelfId) && Number.isInteger(p.level) && Number.isInteger(p.slot))) fail();
    for (const key of NUMBER_FIELDS) if (b[key] != null && !Number.isFinite(b[key])) fail();
  }
  if (data.wishes !== undefined && !Array.isArray(data.wishes)) fail();
  for (const w of data.wishes ?? []) {
    if (!isId(w?.id) || !isDate(w.updatedAt) || typeof w.name !== 'string' || !COLORS.includes(w.color)) fail();
    for (const key of ['vintage', 'price', 'quantity']) if (w[key] != null && !Number.isFinite(w[key])) fail();
  }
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
  data.color = COLORS.includes(String(fields.color)) ? fields.color : 'autre';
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
