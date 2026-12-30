// The rules of the cellar: every change a person can make, with its values checked.

import { AppError } from './errors.js';
import { FORMAT } from './format.js';
import { bottlesOf, bySlot, canonical, COLORS, freeShelfName, grapesOf, isAway, isDay, isOutside, LEVELS, localDay, MAX_CAPACITY, newId, now, outings, photoOf, photoRecord, SIDES, shelves, slotKey, stamp, stored, wineIdFor, wineKey, wishes } from './records.js';
import { fold, spaced } from './text.js';

const TEXT_FIELDS = ['name', 'producer', 'appellation', 'notes'];
const NUMBER_FIELDS = ['vintage', 'price', 'drinkFrom', 'drinkTo', 'alcohol', 'size'];

export function createCellar(shelfCount = 3, capacity = 10) {
  /** @type {Cellar} */
  const state = { version: FORMAT, shelves: [], wines: [], bottles: [] };
  for (let i = 0; i < shelfCount; i++) addShelf(state, capacity);
  // The initial layout must give way to a layout already changed elsewhere.
  state.shelves.forEach((s, i) => { s.id = `initiale-${i}`; s.updatedAt = new Date(0).toISOString(); });
  return state;
}

/** @param {Cellar} state */
export function addShelf(state, capacity = 10) {
  const shelf = { id: newId(), name: freeShelfName(state), levels: Array(LEVELS).fill(capacity), updatedAt: now() };
  state.shelves.push(shelf);
  return shelf;
}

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

const typed = (/** @type {unknown} */ value) => String(value ?? '').trim();

/** @param {BottleDetails} data */
const wineDetails = ({ name, producer, appellation, vintage, drinkFrom, drinkTo, color, grapes, town, pairings, alcohol }) => ({ name, producer, appellation, vintage, drinkFrom, drinkTo, color, grapes, town, pairings, alcohol });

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
  const id = state.wines.some((w) => w.id === wineIdFor(data)) ? newId() : wineIdFor(data);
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
// but not the size: a magnum stays a magnum. What a bottle cost elsewhere, and its notes, are its own: they are neither copied nor replaced.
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
  const data = clean(fields, wineDetails({ ...wine, price: null }));
  const changes = assign(bottle, { price: data.price, size: data.size, notes: data.notes });
  delete changes.size;
  if (all || !others.length) updateWine(state, wine.id, { ...wineDetails(data), notes: wine.notes });
  else if (wineKey(data) !== wineKey(wine)) assign(bottle, { wineId: wineFor(state, data).id });
  if (all && !isOutside(bottle)) for (const other of others) if (!isOutside(other)) assign(other, changes);
}

/**
 * @param {Cellar} state
 * @param {string} id
 * @param {Position | null} position
 */
export function moveBottle(state, id, position) {
  const bottle = findNotGone(state, id);
  if (position) {
    const shelf = findShelf(state, position.shelfId);
    if (!(position.slot >= 0 && position.slot < shelf.levels[position.level])) throw new AppError('noSlot');
    const other = bySlot(stored(state)).get(slotKey(position));
    // Occupied slot: the two bottles swap places.
    if (other && other.id !== id) {
      other.position = bottle.position;
      delete other.away;
      stamp(other);
    }
  }
  bottle.position = position ? { ...position } : null;
  delete bottle.away; // whatever moves is in the cellar
  stamp(bottle);
}

// A bottle that leaves the cellar for a meal, and is not drunk yet. Also corrects the meal. Versions before 0.20 do not know "away": they
// show the bottle as unplaced.
/**
 * @param {Cellar} state
 * @param {string} id
 * @param {Fields} meal "day", "place" and "occasion", all optional
 */
export function takeAlong(state, id, meal = {}) {
  const bottle = findNotGone(state, id);
  const away = { day: typed(meal.day), place: typed(meal.place), occasion: typed(meal.occasion) };
  if (away.day && !isDay(away.day)) throw new AppError('mealDate');
  assign(bottle, { position: null, away });
}

/**
 * @param {Cellar} state
 * @param {string} id
 * @param {number | null} rating
 * @param {string} comment
 * @param {string} day such as "2026-12-31"
 * @param {string} occasion
 * @param {{ place?: string, dishes?: string }} more where, if it was not at home, and what was eaten with it
 */
export function drinkBottle(state, id, rating = null, comment = '', day = localDay(), occasion = '', { place, dishes } = {}) {
  const bottle = findNotGone(state, id);
  Object.assign(bottle, { position: null, consumedAt: consumptionDate(day), rating: rating || null, comment: String(comment).trim(), occasion: String(occasion).trim() });
  // An earlier version can have put in the cellar a bottle that was recorded as drunk elsewhere.
  delete bottle.outside;
  delete bottle.place;
  delete bottle.dishes;
  delete bottle.away;
  if (typed(place)) bottle.place = typed(place);
  if (typed(dishes)) bottle.dishes = typed(dishes);
  stamp(bottle);
}

// A bottle drunk at a restaurant, with friends... which never was in the cellar. Versions before 0.19 do not know "outside" nor "place":
// they show it as a bottle of the cellar that was drunk.
/**
 * @param {Cellar} state
 * @param {Fields} fields those of a bottle, then "day", "place", "occasion", "rating", "comment" and "dishes"
 * @param {string[]} read as for "addBottles"
 */
export function addOutside(state, fields, read = []) {
  const [bottle] = addBottles(state, fields, 1, null, read);
  drinkBottle(state, bottle.id, Number(fields.rating), typed(fields.comment), typed(fields.day), typed(fields.occasion), { dishes: typed(fields.dishes) });
  return Object.assign(bottle, { outside: true, place: typed(fields.place) });
}

/**
 * @param {Cellar} state
 * @param {string} id
 * @param {Fields} fields as for "addOutside"
 * @param {boolean} all as for "updateBottle"
 */
export function changeOutside(state, id, fields, all = false) {
  if (!isOutside(findBottle(state, id))) throw new AppError('noBottle');
  updateBottle(state, id, fields, all);
  changeDrink(state, id, fields);
}

// Corrects the day, the place and the occasion of all the wines of an outing.
/**
 * @param {Cellar} state
 * @param {string} key
 * @param {Fields} fields "day", "place" and "occasion"
 */
export function changeOuting(state, key, fields) {
  const outing = outings(state).get(key);
  if (!outing) throw new AppError('noOuting');
  for (const { id } of outing.bottles) {
    changeDrinkDate(state, id, typed(fields.day), typed(fields.occasion));
    assign(findBottle(state, id), { place: typed(fields.place) });
  }
}

// Corrects what is told of a bottle that was drunk, from the cellar or elsewhere.
/**
 * @param {Cellar} state
 * @param {string} id
 * @param {Fields} fields "day", "place", "occasion", "rating", "comment" and "dishes"
 */
export function changeDrink(state, id, fields) {
  if (findBottle(state, id).given) throw new AppError('noBottle');
  changeDrinkDate(state, id, typed(fields.day), typed(fields.occasion));
  assign(findBottle(state, id), { place: typed(fields.place), rating: Number(fields.rating) || null, comment: typed(fields.comment), dishes: typed(fields.dishes) });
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

// Undoes "drinkBottle", "giveBottle" and "takeAlong". The slot may have been taken since: the bottle comes back unplaced.
/**
 * @param {Cellar} state
 * @param {string} id
 */
export function putBack(state, id) {
  const bottle = findBottle(state, id);
  if (!(bottle.consumedAt || isAway(bottle)) || isOutside(bottle)) throw new AppError('noBottle');
  delete bottle.consumedAt;
  delete bottle.away;
  delete bottle.place;
  delete bottle.dishes;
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

// Another day than today is saved at noon in UTC, so that devices in other time zones show the same day.
/** @param {string} day */
function consumptionDate(day) {
  if (day === localDay()) return now();
  if (!isDay(day) || day < '1900' || day > localDay()) throw new AppError('drinkDate');
  return `${day}T12:00:00.000Z`;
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

// Each variety once, for 100 % at most. Null if there is none.
/** @param {unknown} value */
function cleanGrapes(value) {
  const grapes = grapesOf({ grapes: value }).map(({ name, percent }) => ({ name: spaced(name), percent }));
  // The margin is for the rounding of decimals.
  if (grapes.reduce((sum, { percent }) => sum + (percent ?? 0), 0) > 100.001) throw new AppError('grapesTotal');
  if (new Set(grapes.map(({ name }) => fold(name))).size < grapes.length) throw new AppError('grapesTwice');
  return grapes.length ? grapes : null;
}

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

// Named cellars. The first cellar of a device needs no "cellar" section until it is renamed.
/** @param {string} name */
export function cellarName(name) {
  const text = spaced(name).slice(0, 40);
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
 * @param {string} id used if the cellar has no name yet: it is the first one, or could not be read
 */
export function renameCellar(state, name, id = 'main') {
  const text = cellarName(name);
  state.cellar ??= { id, name: text, updatedAt: '' };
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

/** @param {number} quantity */
function checkQuantity(quantity) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) throw new AppError('quantity');
}

/**
 * @param {Fields} given
 * @param {Fields} known used for what is not given
 * @returns {BottleDetails}
 */
function clean(given, known = {}) {
  const fields = { ...known, ...given };
  /** @type {any} */
  const data = {};
  for (const key of TEXT_FIELDS) data[key] = String(fields[key] ?? '').trim();
  for (const key of NUMBER_FIELDS) {
    const value = fields[key];
    data[key] = value === '' || value == null || !Number.isFinite(Number(value)) ? null : Number(value);
  }
  if (data.alcohol < 0 || data.alcohol > 100) data.alcohol = null;
  if (data.size <= 0) data.size = null;
  // Earlier versions could save such years: they do not prevent another change.
  const dated = given.drinkFrom !== undefined || given.drinkTo !== undefined;
  if (dated && data.drinkFrom && data.drinkTo && data.drinkFrom > data.drinkTo) throw new AppError('drinkWindow');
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
function findNotGone(state, id) {
  const bottle = findBottle(state, id);
  if (bottle.consumedAt) throw new AppError('alreadyDrunk');
  return bottle;
}
