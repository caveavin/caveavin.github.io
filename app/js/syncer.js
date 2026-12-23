// Decides when to synchronize and keeps track of the result. The exchange itself is in sync.js.
import { canonical, merge } from './model.js';

const KEY = 'cave-a-vin-synchro'; // repository and token, on this device only
const DELAY_AFTER_CHANGE = 3000;

/**
 * @param {object} options
 * @param {Store} options.store
 * @param {DeviceStorage} options.storage
 * @param {(state: Cellar, config: SyncConfig, request?: undefined, parse?: undefined, branch?: string | null) => Promise<Cellar>} options.synchronize
 * @param {Remote} [options.remote] what is needed for several cellars
 * @param {(state: Cellar, config: SyncConfig, branch: string | null, stop: () => boolean) => Promise<void>} [options.photos]
 * @param {number} [options.delay]
 * @returns {Syncer}
 */
export function createSyncer({ store, storage, synchronize, remote, photos, delay = DELAY_AFTER_CHANGE }) {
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
      /** @type {any} */
      let error = null;
      const keep = (/** @type {unknown} */ caught) => { error ??= caught; };
      /** @type {string[]} */
      const done = [];
      // One cellar that fails does not hold back the others.
      for (const id of store.ids()) {
        if (!syncer.config || ['unreachable', 'token'].includes(error?.code)) break;
        await exchange(id, config).then(() => done.push(id), keep);
      }
      if (remote && syncer.config && !error) await discover(config).catch(keep);
      // The photos come last, as they are long to send. A change made meanwhile goes first: the rest follows it.
      for (const id of photos ? done : []) {
        const stop = () => again || !syncer.config || !store.ids().includes(id);
        if (stop() || error?.code === 'unreachable') continue;
        await photos?.(store.stateOf(id), config, store.entry(id)?.branch ?? null, stop).catch(keep);
      }
      syncer.running = false;
      if (syncer.config) Object.assign(syncer, { error, last: error ? syncer.last : new Date() });
      notify();
      if (again) { again = false; syncer.schedule(); }
    },
  };

  /**
   * @param {string} id
   * @param {SyncConfig} config
   */
  async function exchange(id, config) {
    // The cellar can be erased from the device during any of the waits.
    const gone = () => !store.ids().includes(id);
    if (gone()) return;
    let branch = null;
    const entry = store.entry(id);
    if (entry) {
      // The first cellar has no entry. The others need their branch in this repository.
      if (!remote) return;
      if (entry.repo === config.repo && entry.branch) branch = entry.branch;
      else {
        branch = await remote.publish(store.stateOf(id), config);
        if (!syncer.config || gone()) return;
        store.publish(id, config.repo, branch);
      }
    }
    let result;
    try {
      result = await synchronize(store.stateOf(id), config, undefined, undefined, branch);
    } catch (error) {
      // Deleted here, and its branch is already gone.
      if (/** @type {any} */ (error).code === 'noCellar' && store.stateOf(id).cellar?.deletedAt) return store.forget(id);
      throw error;
    }
    // Synchronization may have been stopped during the exchange.
    if (!syncer.config || gone()) return;
    // The cellar may have changed too: merge instead of replacing.
    const next = merge(store.stateOf(id), result);
    if (canonical(next) !== canonical(store.stateOf(id))) store.replaceIn(id, next, 'sync');
    // Deleted, and the repository knows everything this device had.
    if (entry && next.cellar?.deletedAt && canonical(next) === canonical(result)) store.forget(id);
  }

  // Brings the cellars created on other devices.
  /** @param {SyncConfig} config */
  async function discover(config) {
    if (!remote) return;
    const known = new Set(store.ids().map((id) => store.entry(id)).filter((e) => e?.repo === config.repo).map((e) => e?.branch));
    for (const branch of await remote.branches(config)) {
      if (known.has(branch) || store.isIgnored(config.repo, branch)) continue;
      const state = await remote.download(config, branch);
      if (!syncer.config) return;
      if (!state?.cellar) continue;
      if (state.cellar.deletedAt) store.ignore(config.repo, branch);
      else if (store.ids().includes(state.cellar.id)) store.publish(state.cellar.id, config.repo, branch);
      else store.add(state, config.repo, branch);
    }
  }

  store.subscribe((origin) => { if (origin === 'user') syncer.schedule(delay); });
  return syncer;
}
