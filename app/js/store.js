// Holds the cellars, saves them on the device and tells listeners when the current one changes.
import { AppError, codeOf } from './errors.js';
import { createCellar, createNamedCellar, deleteCellar, parseBackup, renameCellar } from './model.js';

const KEY = 'cave-a-vin';
const INDEX = 'cave-a-vin-caves'; // the other cellars, and the one displayed
const MAIN = 'main'; // the first cellar, on the default branch of the data repository
const keyOf = (/** @type {string} */ id) => (id === MAIN ? KEY : `${KEY}:${id}`);
const newCellar = () => createCellar(1, 8); // one shelf, 8 slots per level

/**
 * @param {DeviceStorage} storage
 * @returns {Store}
 */
export function createStore(storage) {
  /** @type {((origin: ChangeOrigin) => void)[]} */
  const listeners = [];
  /** @param {ChangeOrigin} origin */
  const notify = (origin) => listeners.forEach((listener) => listener(origin));
  /** @returns {CellarIndex} */
  const index = () => JSON.parse(storage.getItem(INDEX) ?? '{"current":"main","others":[],"ignored":[]}');
  const saveIndex = (/** @type {CellarIndex} */ next) => storage.setItem(INDEX, JSON.stringify(next));
  let current = index().current;

  /** @type {Store} */
  const store = {
    state: newCellar(),
    problem: null, // error met while reading the saved data
    // Data saved by a newer app must not be overwritten.
    get blocked() { return codeOf(store.problem) === 'newerData'; },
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
      return saved ? parseBackup(saved) : newCellar();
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
        return { id, name: info?.name ?? null, deleted: Boolean(info?.deletedAt) };
      }).filter((cellar) => !cellar.deleted);
    },

    select(id) {
      if (!store.ids().includes(id)) return;
      current = id;
      saveIndex({ ...index(), current });
      read();
      notify('reload');
    },

    create(name) {
      const state = createNamedCellar(name);
      checkName(state.cellar?.name ?? '', null);
      const { id } = /** @type {CellarInfo} */ (state.cellar);
      storage.setItem(keyOf(id), JSON.stringify(state));
      const next = index();
      next.others.push({ id });
      saveIndex(next);
      store.select(id);
      notify('user');
    },

    rename(name) {
      checkName(name, current);
      store.change((state) => renameCellar(state, name));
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
      const { id } = /** @type {CellarInfo} */ (state.cellar);
      storage.setItem(keyOf(id), JSON.stringify(state));
      const next = index();
      next.others.push({ id, repo, branch });
      saveIndex(next);
      notify('sync');
    },

    publish(id, repo, branch) {
      const next = index();
      next.others = next.others.map((entry) => (entry.id === id ? { id, repo, branch } : entry));
      saveIndex(next);
    },

    ignore(repo, branch) {
      const next = index();
      next.ignored.push(`${repo}#${branch}`);
      saveIndex(next);
    },

    isIgnored: (repo, branch) => index().ignored.includes(`${repo}#${branch}`),

    // Removes the copy kept on this device.
    forget(id) {
      if (id === MAIN) return;
      const entry = store.entry(id);
      if (entry?.repo && entry.branch) store.ignore(entry.repo, entry.branch);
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
    const wanted = name.trim().replace(/\s+/g, ' ').toLowerCase();
    if (store.cellars().some((c) => c.id !== own && c.name?.toLowerCase() === wanted)) throw new AppError('cellarExists');
  }

  function read() {
    const key = keyOf(current);
    store.problem = null;
    const saved = storage.getItem(key);
    if (saved) {
      try {
        const data = parseBackup(saved);
        const { version } = JSON.parse(saved);
        if (version < data.version) storage.setItem(`${key}-v${version}`, saved); // keep a copy before migrating
        store.state = data;
        return;
      } catch (error) {
        store.problem = codeOf(error) === 'newerData' ? new AppError('newerData') : new AppError('unreadableLocal');
        if (!store.blocked) storage.setItem(`${key}-illisible`, saved); // never lose the original
      }
    }
    store.state = newCellar();
  }

  if (!store.ids().includes(current)) current = MAIN;
  read();
  return store;
}
