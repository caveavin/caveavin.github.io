// Merges what two devices changed separately.

import { after, canonical, freeShelfName, shelves, slotKey, stored } from './records.js';
import { compare } from './text.js';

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

// Repairs what two separate changes, or a file changed by hand, can make inconsistent.
/** @param {Cellar} state changed in place */
export function repair(state) {
  const names = new Set();
  for (const shelf of shelves(state)) {
    if (names.has(shelf.name)) {
      shelf.name = freeShelfName(state);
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
