// Decides when to synchronize and keeps track of the result. The exchange itself is in sync.js.
import { canonical, merge } from './model.js';

const KEY = 'cave-a-vin-synchro'; // repository and token, on this device only
const DELAY_AFTER_CHANGE = 3000;

/**
 * @param {object} options
 * @param {Store} options.store
 * @param {DeviceStorage} options.storage
 * @param {(state: Cellar, config: SyncConfig) => Promise<Cellar>} options.synchronize
 * @param {number} [options.delay]
 * @returns {Syncer}
 */
export function createSyncer({ store, storage, synchronize, delay = DELAY_AFTER_CHANGE }) {
  /** @type {(() => void)[]} */
  const listeners = [];
  const notify = () => listeners.forEach((listener) => listener());
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  let again = false;

  /** @type {Syncer} */
  const syncer = {
    running: false,
    error: null,
    last: null,
    get config() { return JSON.parse(storage.getItem(KEY) ?? 'null'); },
    subscribe(listener) { listeners.push(listener); },

    configure(config) {
      storage.setItem(KEY, JSON.stringify(config));
      return syncer.run();
    },

    stop() {
      clearTimeout(timer);
      storage.removeItem(KEY);
      Object.assign(syncer, { error: null, last: null });
      notify();
    },

    schedule(wait = 0) {
      if (!syncer.config) return;
      clearTimeout(timer);
      timer = setTimeout(syncer.run, wait);
    },

    async run() {
      const { config } = syncer;
      if (!config || store.blocked) return;
      if (syncer.running) { again = true; return; }
      syncer.running = true;
      notify();
      let error = null;
      try {
        const result = await synchronize(store.state, config);
        // Synchronization may have been stopped during the exchange.
        if (syncer.config) {
          // The cellar may have changed too: merge instead of replacing.
          const next = merge(store.state, result);
          if (canonical(next) !== canonical(store.state)) store.replace(next, 'sync');
        }
      } catch (caught) {
        error = caught;
      }
      syncer.running = false;
      if (syncer.config) Object.assign(syncer, { error, last: error ? syncer.last : new Date() });
      notify();
      if (again) { again = false; syncer.schedule(); }
    },
  };

  store.subscribe((origin) => { if (origin === 'user') syncer.schedule(delay); });
  return syncer;
}
