// Holds the cellar, saves it on the device and tells listeners when it changes.
import { AppError, codeOf } from './errors.js';
import { createCellar, parseBackup } from './model.js';

const KEY = 'cave-a-vin';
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
  /** @type {Store} */
  const store = {
    state: newCellar(),
    problem: null, // error met while reading the saved data
    // Data saved by a newer app must not be overwritten.
    get blocked() { return codeOf(store.problem) === 'newerData'; },
    subscribe(listener) { listeners.push(listener); },

    // Applies an action to the state and saves it. If it fails, nothing changes and the error is passed on.
    change(action) {
      if (store.blocked) throw store.problem;
      const before = JSON.stringify(store.state);
      try {
        action(store.state);
        storage.setItem(KEY, JSON.stringify(store.state));
      } catch (error) {
        store.state = JSON.parse(before);
        throw error;
      }
      notify('user');
    },

    // Replaces the whole state. "origin" is "user" or "sync".
    replace(next, origin) {
      if (store.blocked) throw store.problem;
      storage.setItem(KEY, JSON.stringify(next));
      store.state = next;
      notify(origin);
    },

    reload() {
      read();
      notify('reload');
    },

    isSavedUnder: (key) => key === KEY,
  };

  function read() {
    store.problem = null;
    const saved = storage.getItem(KEY);
    if (saved) {
      try {
        const data = parseBackup(saved);
        const { version } = JSON.parse(saved);
        if (version < data.version) storage.setItem(`${KEY}-v${version}`, saved); // keep a copy before migrating
        store.state = data;
        return;
      } catch (error) {
        store.problem = codeOf(error) === 'newerData' ? new AppError('newerData') : new AppError('unreadableLocal');
        if (!store.blocked) storage.setItem(`${KEY}-illisible`, saved); // never lose the original
      }
    }
    store.state = newCellar();
  }

  read();
  return store;
}
