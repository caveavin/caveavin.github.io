// Logique de la cave, sans accès au DOM ni au stockage.
// Chaque objet porte « updatedAt » et les suppressions sont marquées (« deletedAt »)
// afin de permettre la fusion entre deux téléphones.

// Numéro du format des données, distinct de la version de l'application.
// Ne l'augmenter que pour un changement incompatible (voir AGENTS.md), avec une conversion ci-dessous.
export const FORMAT = 1;
// MIGRATIONS[n] convertit des données du format n au format n + 1.
const MIGRATIONS = {};

export const COLORS = { rouge: 'Rouge', blanc: 'Blanc', rose: 'Rosé', bulles: 'Bulles', autre: 'Autre' };
export const LEVELS = 4;
export const MAX_CAPACITY = 20;
const TEXT_FIELDS = ['name', 'producer', 'appellation', 'notes'];
const NUMBER_FIELDS = ['vintage', 'price', 'drinkFrom', 'drinkTo'];

const now = () => new Date().toISOString();
// Date de modification toujours postérieure à la précédente, même si l'horloge d'un téléphone retarde.
const after = (previous) => new Date(Date.parse(previous) + 1).toISOString();
const stamp = (item) => {
  const next = item.updatedAt ? after(item.updatedAt) : '';
  item.updatedAt = now() > next ? now() : next;
};
const newId = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);

export function createCellar(shelfCount = 3, capacity = 10) {
  const state = { version: FORMAT, shelves: [], bottles: [] };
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
  stamp(shelf);
}

export function removeShelf(state, shelfId) {
  const shelf = findShelf(state, shelfId);
  if (stock(state).some((b) => b.position?.shelfId === shelfId)) {
    throw new Error("Cette étagère contient des bouteilles : déplacez-les d'abord.");
  }
  shelf.deletedAt = now();
  stamp(shelf);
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
  const bottle = findBottle(state, id);
  Object.assign(bottle, clean(fields));
  stamp(bottle);
}

export function moveBottle(state, id, position) {
  const bottle = findInStock(state, id);
  if (position) {
    const shelf = findShelf(state, position.shelfId);
    if (!(position.slot >= 0 && position.slot < shelf.levels[position.level])) throw new Error('Emplacement inexistant.');
    const other = bottleAt(state, position.shelfId, position.level, position.slot);
    // Emplacement occupé : les deux bouteilles échangent leurs places.
    if (other && other.id !== id) {
      other.position = bottle.position;
      stamp(other);
    }
  }
  bottle.position = position ? { ...position } : null;
  stamp(bottle);
}

export function drinkBottle(state, id, rating = null, comment = '') {
  const bottle = findInStock(state, id);
  Object.assign(bottle, { position: null, consumedAt: now(), rating: rating || null, comment: String(comment).trim() });
  stamp(bottle);
}

export function deleteBottle(state, id) {
  const bottle = findBottle(state, id);
  bottle.deletedAt = now();
  stamp(bottle);
}

export const isDue = (bottle, year = new Date().getFullYear()) => Boolean(bottle.drinkTo) && bottle.drinkTo <= year + 1;

const fold = (text) => String(text).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export function matches(bottle, query, color = '', dueOnly = false) {
  if (color && bottle.color !== color) return false;
  if (dueOnly && !isDue(bottle)) return false;
  const haystack = fold([bottle.name, bottle.producer, bottle.appellation, bottle.vintage, bottle.notes].join(' '));
  return fold(query).split(/\s+/).every((word) => haystack.includes(word));
}

// Texte identique pour deux états équivalents, quel que soit l'ordre des objets et des clés.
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

// Fusionne deux états : pour chaque objet, la modification la plus récente l'emporte.
// Pour les étagères et les bouteilles, le résultat ne dépend pas de l'ordre des arguments : les téléphones convergent.
// Les rubriques inconnues viennent d'une application plus récente : elles sont conservées telles quelles, et celles
// de « b » (l'état de référence) l'emportent, puisque cette version ne sait pas les modifier.
export function merge(a, b) {
  const state = structuredClone({ ...a, ...b, version: Math.max(a.version, b.version), shelves: latest(a.shelves, b.shelves), bottles: latest(a.bottles, b.bottles) });
  repair(state);
  state.shelves.sort((x, y) => x.name.localeCompare(y.name, 'fr') || compare(x.id, y.id));
  return state;
}

const compare = (x, y) => (x < y ? -1 : Number(x > y));

function latest(a, b) {
  const byId = new Map();
  for (const item of [...a, ...b]) {
    const known = byId.get(item.id);
    const order = known ? compare(item.updatedAt, known.updatedAt) || compare(canonical(item), canonical(known)) : 1;
    if (order > 0) byId.set(item.id, item);
  }
  return [...byId.values()].sort((x, y) => compare(x.id, y.id));
}

// Corrige ce que deux modifications séparées peuvent rendre incohérent.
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
  // Même emplacement choisi deux fois : la dernière bouteille rangée le garde, l'autre devient « non rangée ».
  const taken = new Set();
  const recentFirst = stock(state).filter((b) => b.position)
    .sort((x, y) => compare(y.updatedAt, x.updatedAt) || compare(x.id, y.id));
  for (const bottle of recentFirst) {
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

// Vérifie un fichier importé ou reçu avant de l'utiliser.
// Un format ancien est converti ; un format plus récent est refusé avec l'erreur « newer ».
export function parseBackup(text) {
  const fail = () => { throw new Error("Ce fichier n'est pas une sauvegarde de cave valide."); };
  let data;
  try { data = JSON.parse(text); } catch { fail(); }
  if (!Number.isInteger(data?.version) || data.version < 1) fail();
  if (data.version > FORMAT) {
    throw Object.assign(new Error("Ces données viennent d'une version plus récente. Mettez l'application à jour."), { newer: true });
  }
  data = migrate(data);
  if (!Array.isArray(data.shelves) || !Array.isArray(data.bottles)) fail();
  const isId = (v) => typeof v === 'string' && v.length > 0;
  const isDate = (v) => typeof v === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v) && !Number.isNaN(Date.parse(v));
  for (const s of data.shelves) {
    if (!isId(s?.id) || !isDate(s.updatedAt) || typeof s.name !== 'string' || !Array.isArray(s.levels)
      || !s.levels.every((c) => Number.isInteger(c) && c >= 1 && c <= MAX_CAPACITY)) fail();
  }
  for (const b of data.bottles) {
    if (!isId(b?.id) || !isDate(b.updatedAt) || (b.consumedAt && !isDate(b.consumedAt)) || typeof b.name !== 'string' || !(b.color in COLORS)) fail();
    const p = b.position;
    if (p && !(isId(p.shelfId) && Number.isInteger(p.level) && Number.isInteger(p.slot))) fail();
    for (const key of NUMBER_FIELDS) if (b[key] != null && !Number.isFinite(b[key])) fail();
  }
  return data;
}

export function migrate(data, migrations = MIGRATIONS, target = FORMAT) {
  let result = data;
  for (let version = data.version; version < target; version++) {
    result = { ...migrations[version](structuredClone(result)), version: version + 1 };
  }
  return result;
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

function findInStock(state, id) {
  const bottle = findBottle(state, id);
  if (bottle.consumedAt) throw new Error('Cette bouteille a déjà été bue.');
  return bottle;
}
