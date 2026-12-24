// Holds the cellars, saves them on the device and tells listeners when the current one changes.
import { AppError, codeOf } from './errors.js';
import { parseBackup } from './format.js';
import { createCellar, createNamedCellar, deleteCellar, renameCellar } from './model.js';
import { spaced } from './text.js';

const KEY = 'cave-a-vin';
const INDEX = 'cave-a-vin-caves'; // the other cellars, and the one displayed
const MAIN = 'main'; // the first cellar, on the default branch of the data repository
const keyOf = (/** @type {string} */ id) => (id === MAIN ? KEY : `${KEY}:${id}`);
const COPY = /-(v\d+|illisible)$/; // the end of the key of a copy, made before a migration or of what could not be read
const newCellar = () => createCellar(1, 8); // one shelf, 8 slots per level

// The storage of the browser, with an expected error when it is full.
/**
 * @param {Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>} storage
 * @returns {DeviceStorage}
 */
export const deviceStorage = (storage) => ({
  getItem: (key) => storage.getItem(key),
  setItem(key, value) { try { storage.setItem(key, value); } catch { throw new AppError('storageFull'); } },
  removeItem: (key) => storage.removeItem(key),
  keys: () => Array.from({ length: storage.length }, (_, i) => storage.key(i) ?? ''),
});

/**
 * @param {DeviceStorage} storage
 * @returns {Store}
 */
export function createStore(storage) {
  /** @type {((origin: ChangeOrigin) => void)[]} */
  const listeners = [];
  /** @param {ChangeOrigin} origin */
  const notify = (origin) => listeners.forEach((listener) => listener(origin));
  /** @returns {CellarIndex | null} null if it is damaged */
  const readIndex = () => {
    try {
      const saved = JSON.parse(storage.getItem(INDEX) ?? '{"current":"main","others":[],"ignored":[]}');
      return Array.isArray(saved?.others) && Array.isArray(saved.ignored) ? saved : null;
    } catch { return null; }
  };
  // A damaged list is made again from the cellars saved on the device: none is hidden, nor taken for a new one. Only their branches are
  // missing, which synchronization finds again.
  const savedIds = () => storage.keys().filter((key) => key.startsWith(keyOf('')) && !COPY.test(key)).map((key) => key.slice(keyOf('').length));
  /** @returns {CellarIndex} */
  const index = () => readIndex() ?? { current: MAIN, others: savedIds().map((id) => ({ id })), ignored: [] };
  // A damaged list is copied first. Without room for the copy, nothing is written.
  const saveIndex = (/** @type {CellarIndex} */ next) => {
    const saved = storage.getItem(INDEX);
    if (saved && !readIndex()) storage.setItem(`${INDEX}-illisible`, saved);
    storage.setItem(INDEX, JSON.stringify(next));
  };
  let current = index().current;

  /** @type {Store} */
  const store = {
    state: newCellar(),
    problem: null, // error met while reading the saved data
    // Neither data saved by a newer app, nor an original that could not be copied, may be overwritten.
    get blocked() { return ['newerData', 'storageFull'].includes(codeOf(store.problem) ?? ''); },
    get current() { return current; },
    subscribe(listener) { listeners.push(listener); },

    // Applies an action to the state and saves it. If it fails, nothing changes and the error is passed on.
    change(action) {
      if (store.blocked) throw store.problem;
      const before = JSON.stringify(store.state);
      try {
        action(store.state);
        storage.setItem(keyOf(current), JSON.stringify(store.state));
      } catch (error) {
        store.state = JSON.parse(before);
        throw error;
      }
      notify('user');
    },

    // The same for any cellar, displayed or not.
    changeIn(id, action) {
      if (id === current) { store.change(action); return; }
      const state = store.stateOf(id);
      action(state);
      save(id, state);
      notify('user');
    },

    // Replaces the whole state. "origin" is "user" or "sync".
    replace(next, origin) {
      if (store.blocked) throw store.problem;
      storage.setItem(keyOf(current), JSON.stringify(next));
      store.state = next;
      notify(origin);
    },

    ids: () => [MAIN, ...index().others.map((entry) => entry.id)],
    entry: (id) => index().others.find((entry) => entry.id === id),

    stateOf(id) {
      if (id === current) return store.state;
      const saved = storage.getItem(keyOf(id));
      try {
        return saved ? parseBackup(saved) : newCellar();
      } catch (error) {
        throw codeOf(error) === 'newerData' ? error : new AppError('unreadableCellar');
      }
    },

    replaceIn(id, next, origin) {
      if (id === current) return store.replace(next, origin);
      save(id, next);
      notify(origin);
    },

    // The cellars to show: the first one, then the others that are not deleted.
    cellars() {
      return store.ids().map((id) => {
        let info;
        try { info = store.stateOf(id).cellar; } catch { info = undefined; }
        return { id, name: info?.name ?? null, unreadable: id !== MAIN && !info, deleted: Boolean(info?.deletedAt) };
      }).filter((cellar) => !cellar.deleted);
    },

    select(id) {
      if (!store.ids().includes(id)) return;
      saveIndex({ ...index(), current: id }); // first: if it fails, the cellar displayed stays the current one
      current = id;
      read();
      notify('reload');
    },

    create(name) {
      const state = createNamedCellar(name);
      checkName(state.cellar?.name ?? '', null);
      store.select(register(state));
      notify('user');
    },

    rename(name) {
      checkName(name, current);
      store.change((state) => renameCellar(state, name, current));
    },

    // The first cellar stays. A cellar that was never shared is erased, a shared one is marked as deleted.
    remove() {
      if (current === MAIN) return;
      if (!store.entry(current)?.branch) {
        store.forget(current);
        return;
      }
      store.change(deleteCellar);
      store.select(MAIN);
    },

    add(state, repo, branch) {
      register(state, { repo, branch });
      notify('sync');
    },

    publish(id, repo, branch) {
      const next = index();
      next.others = next.others.map((entry) => (entry.id === id ? { id, repo, branch } : entry));
      saveIndex(next);
    },

    // A deleted cellar is not downloaded again. Its branch is remembered with its content: the same name can be given to a new cellar.
    ignore(repo, branch) {
      const next = index();
      next.ignored = [...next.ignored.filter((known) => known.split('@')[0] !== `${repo}#${branch.name}`), ignored(repo, branch)];
      saveIndex(next);
    },

    isIgnored: (repo, branch) => index().ignored.includes(ignored(repo, branch)),

    // Removes the copy kept on this device.
    forget(id) {
      if (id === MAIN) return;
      const next = index();
      next.others = next.others.filter((other) => other.id !== id);
      saveIndex(next);
      storage.removeItem(keyOf(id));
      if (id === current) store.select(MAIN);
      else notify('sync');
    },

    reload() {
      if (!store.ids().includes(current)) current = MAIN;
      read();
      notify('reload');
    },

    isSavedUnder: (key) => key === keyOf(current) || key === KEY || key === INDEX,
  };

  const ignored = (/** @type {string} */ repo, /** @type {Branch} */ { name, sha }) => `${repo}#${name}@${sha}`;

  // Saves a new cellar and adds it to the list: both or nothing.
  /**
   * @param {Cellar} state
   * @param {Omit<CellarEntry, 'id'>} shared
   */
  function register(state, shared = {}) {
    const { id } = /** @type {CellarInfo} */ (state.cellar);
    const next = index();
    next.others.push({ id, ...shared });
    storage.setItem(keyOf(id), JSON.stringify(state));
    try {
      saveIndex(next);
    } catch (error) {
      storage.removeItem(keyOf(id));
      throw error;
    }
    return id;
  }

  // Saves a cellar that is not displayed. It is migrated only now: keep a copy of the original first.
  /**
   * @param {string} id
   * @param {Cellar} state
   */
  function save(id, state) {
    const key = keyOf(id);
    const saved = storage.getItem(key);
    const version = saved ? JSON.parse(saved).version : state.version;
    if (saved && version < state.version) storage.setItem(`${key}-v${version}`, saved);
    storage.setItem(key, JSON.stringify(state));
  }

  // Two cellars with the same name could not be told apart.
  /**
   * @param {string} name
   * @param {string | null} own the cellar being renamed, which may keep its name
   */
  function checkName(name, own) {
    const wanted = spaced(name).toLowerCase();
    if (store.cellars().some((c) => c.id !== own && c.name?.toLowerCase() === wanted)) throw new AppError('cellarExists');
  }

  // Whatever is read, the app starts. An original is copied before anything is written over it: without that copy, nothing is.
  function read() {
    const key = keyOf(current);
    const list = storage.getItem(INDEX);
    const saved = storage.getItem(key);
    const keep = (/** @type {string} */ name, /** @type {string} */ text) => {
      try { storage.setItem(name, text); } catch { store.problem = new AppError('storageFull'); }
    };
    store.problem = null;
    store.state = newCellar();
    if (list && !readIndex()) {
      store.problem = new AppError('unreadableList');
      try { saveIndex({ ...index(), current }); } catch { store.problem = new AppError('storageFull'); }
    }
    if (!saved) return;
    try {
      store.state = parseBackup(saved);
      const { version } = JSON.parse(saved);
      if (version < store.state.version) keep(`${key}-v${version}`, saved);
    } catch (error) {
      store.problem = codeOf(error) === 'newerData' ? new AppError('newerData') : new AppError('unreadableLocal');
      if (!store.blocked) keep(`${key}-illisible`, saved);
    }
  }

  if (!store.ids().includes(current)) current = MAIN;
  read();
  return store;
}
