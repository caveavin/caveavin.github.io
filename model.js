// Logique de la cave, sans accès au DOM ni au stockage.
// Chaque objet porte « updatedAt » et les suppressions sont marquées (« deletedAt »)
// afin de permettre plus tard la fusion entre deux téléphones.

export const COLORS = { rouge: 'Rouge', blanc: 'Blanc', rose: 'Rosé', bulles: 'Bulles', autre: 'Autre' };
export const LEVELS = 4;
export const MAX_CAPACITY = 20;
const TEXT_FIELDS = ['name', 'producer', 'appellation', 'notes'];
const NUMBER_FIELDS = ['vintage', 'price', 'drinkFrom', 'drinkTo'];

const now = () => new Date().toISOString();
const newId = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);

export function createCellar(shelfCount = 3, capacity = 10) {
  const state = { version: 1, shelves: [], bottles: [] };
  for (let i = 0; i < shelfCount; i++) addShelf(state, capacity);
  // La configuration initiale doit céder devant une configuration déjà modifiée ailleurs.
  state.shelves.forEach((s, i) => { s.id = `initiale-${i}`; s.updatedAt = new Date(0).toISOString(); });
  return state;
}

export const shelves = (state) => state.shelves.filter((s) => !s.deletedAt);
export const stock = (state) => state.bottles.filter((b) => !b.deletedAt && !b.consumedAt);
export const history = (state) => state.bottles
  .filter((b) => !b.deletedAt && b.consumedAt)
  .sort((a, b) => b.consumedAt.localeCompare(a.consumedAt));
export const unplaced = (state) => stock(state).filter((b) => !b.position);
export const bottleAt = (state, shelfId, level, slot) => stock(state).find(
  (b) => b.position && b.position.shelfId === shelfId && b.position.level === level && b.position.slot === slot);

export function address(state, position) {
  if (!position) return 'Non rangée';
  const shelf = shelves(state).find((s) => s.id === position.shelfId);
  if (!shelf) return 'Non rangée';
  return `${shelf.name}-${position.level + 1}-${String(position.slot + 1).padStart(2, '0')}`;
}

export function addShelf(state, capacity = 10) {
  const used = new Set(shelves(state).map((s) => s.name));
  let n = 0;
  while (used.has(shelfName(n))) n++;
  const shelf = { id: newId(), name: shelfName(n), levels: Array(LEVELS).fill(capacity), updatedAt: now() };
  state.shelves.push(shelf);
  return shelf;
}

const shelfName = (n) => (n < 26 ? String.fromCharCode(65 + n) : `E${n + 1}`);

export function resizeLevel(state, shelfId, level, capacity) {
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > MAX_CAPACITY) {
    throw new Error(`Le nombre d'emplacements doit être compris entre 1 et ${MAX_CAPACITY}.`);
  }
  const shelf = findShelf(state, shelfId);
  const blocking = stock(state).some((b) => b.position?.shelfId === shelfId
    && b.position.level === level && b.position.slot >= capacity);
  if (blocking) throw new Error("Déplacez d'abord les bouteilles des emplacements à supprimer.");
  shelf.levels[level] = capacity;
  shelf.updatedAt = now();
}

export function removeShelf(state, shelfId) {
  const shelf = findShelf(state, shelfId);
  if (stock(state).some((b) => b.position?.shelfId === shelfId)) {
    throw new Error("Cette étagère contient des bouteilles : déplacez-les d'abord.");
  }
  shelf.deletedAt = shelf.updatedAt = now();
}

export function freeSlots(state, from = null) {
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

// Ajoute « quantity » bouteilles identiques, rangées à la suite à partir de « from ».
// Sans « from », ou faute de place, elles restent non rangées.
export function addBottles(state, fields, quantity = 1, from = null) {
  const data = clean(fields);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
    throw new Error('La quantité doit être comprise entre 1 et 100.');
  }
  const slots = from ? freeSlots(state, from) : [];
  const added = [];
  for (let i = 0; i < quantity; i++) {
    const bottle = { id: newId(), ...data, position: slots[i] ?? null, updatedAt: now() };
    state.bottles.push(bottle);
    added.push(bottle);
  }
  return added;
}

export function updateBottle(state, id, fields) {
  Object.assign(findBottle(state, id), clean(fields), { updatedAt: now() });
}

export function moveBottle(state, id, position) {
  const bottle = findBottle(state, id);
  if (position) {
    const shelf = findShelf(state, position.shelfId);
    if (!(position.slot >= 0 && position.slot < shelf.levels[position.level])) throw new Error('Emplacement inexistant.');
    const other = bottleAt(state, position.shelfId, position.level, position.slot);
    // Emplacement occupé : les deux bouteilles échangent leurs places.
    if (other && other.id !== id) Object.assign(other, { position: bottle.position, updatedAt: now() });
  }
  Object.assign(bottle, { position: position ? { ...position } : null, updatedAt: now() });
}

export function drinkBottle(state, id, rating = null, comment = '') {
  Object.assign(findBottle(state, id), {
    position: null, consumedAt: now(), updatedAt: now(),
    rating: rating || null, comment: String(comment).trim(),
  });
}

export function deleteBottle(state, id) {
  const bottle = findBottle(state, id);
  bottle.deletedAt = bottle.updatedAt = now();
}

export const isDue = (bottle, year = new Date().getFullYear()) => Boolean(bottle.drinkTo) && bottle.drinkTo <= year + 1;

const fold = (text) => String(text).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export function matches(bottle, query, color = '', dueOnly = false) {
  if (color && bottle.color !== color) return false;
  if (dueOnly && !isDue(bottle)) return false;
  const haystack = fold([bottle.name, bottle.producer, bottle.appellation, bottle.vintage, bottle.notes].join(' '));
  return fold(query).split(/\s+/).every((word) => haystack.includes(word));
}

// Vérifie un fichier importé et n'en conserve que les champs connus.
export function parseBackup(text) {
  const fail = () => { throw new Error("Ce fichier n'est pas une sauvegarde de cave valide."); };
  let data;
  try { data = JSON.parse(text); } catch { fail(); }
  if (data?.version !== 1 || !Array.isArray(data.shelves) || !Array.isArray(data.bottles)) fail();
  const isId = (v) => typeof v === 'string' && v.length > 0;
  for (const s of data.shelves) {
    if (!isId(s?.id) || typeof s.name !== 'string' || !Array.isArray(s.levels)
      || !s.levels.every((c) => Number.isInteger(c) && c >= 1 && c <= MAX_CAPACITY)) fail();
  }
  for (const b of data.bottles) {
    if (!isId(b?.id) || typeof b.name !== 'string' || !(b.color in COLORS)) fail();
    const p = b.position;
    if (p && !(isId(p.shelfId) && Number.isInteger(p.level) && Number.isInteger(p.slot))) fail();
    for (const key of NUMBER_FIELDS) if (b[key] != null && !Number.isFinite(b[key])) fail();
  }
  return { version: 1, shelves: data.shelves, bottles: data.bottles };
}

function clean(fields) {
  const data = {};
  for (const key of TEXT_FIELDS) data[key] = String(fields[key] ?? '').trim();
  for (const key of NUMBER_FIELDS) {
    const value = fields[key];
    data[key] = value === '' || value == null || !Number.isFinite(Number(value)) ? null : Number(value);
  }
  data.color = fields.color in COLORS ? fields.color : 'autre';
  if (!data.name) throw new Error('Le nom du vin est obligatoire.');
  return data;
}

function findShelf(state, id) {
  const shelf = shelves(state).find((s) => s.id === id);
  if (!shelf) throw new Error('Étagère introuvable.');
  return shelf;
}

function findBottle(state, id) {
  const bottle = state.bottles.find((b) => b.id === id && !b.deletedAt);
  if (!bottle) throw new Error('Bouteille introuvable.');
  return bottle;
}
