// The storage of a browser, in memory. "fill" makes it refuse every writing, as when the device is full, or only the one of a key.
import { deviceStorage } from '../app/js/store.js';

export function memory(initial = {}) {
  const items = new Map(Object.entries(initial));
  /** @type {boolean | string} */
  let full = false;
  const browser = {
    get length() { return items.size; },
    key: (i) => [...items.keys()][i] ?? null,
    getItem: (key) => items.get(key) ?? null,
    setItem(key, value) { if (full === true || full === key) throw new Error('QuotaExceededError'); items.set(key, value); },
    removeItem: (key) => items.delete(key),
  };
  return Object.assign(deviceStorage(browser), { items, fill: (value = true) => { full = value; } });
}
