// The format of the saved data: reading a file of any version, and writing one.

import { AppError } from './errors.js';
import { merge } from './merge.js';
import { bottlesOf, COLORS, hasFile, MAX_CAPACITY, shelves, WINE_KEY, wineIdFor, wishes } from './records.js';
import { compare } from './text.js';

// Data format number, separate from the app version.
// Only increase it for a breaking change (see AGENTS.md), with a migration below.
export const FORMAT = 2;

// MIGRATIONS[n] converts data from format n to format n + 1.
/** @type {Record<number, (data: any) => any>} */
const MIGRATIONS = { 1: createWines };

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
    const id = wineIdFor(b);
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
      const own = { ...b, wineId: wineIdFor(b) };
      for (const field of [...WINE_KEY, 'drinkFrom', 'drinkTo']) delete own[field];
      return own;
    }),
  };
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
