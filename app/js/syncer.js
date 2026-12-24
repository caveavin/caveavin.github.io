// Decides when to synchronize and keeps track of the result. The exchange itself is in sync.js.
import { codeOf } from './errors.js';
import { merge } from './merge.js';
import { canonical } from './records.js';

const KEY = 'cave-a-vin-synchro'; // repository and token, on this device only
const DELAY_AFTER_CHANGE = 3000;
// With one of these, the next request would fail in the same way.
const BLOCKING = ['unreachable', 'token', 'tooManyRequests', 'noRepo', 'publicRepo', 'repoFormat'];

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
    // Damaged settings are like none: they are entered again.
    get config() { try { return JSON.parse(storage.getItem(KEY) ?? 'null'); } catch { return null; } },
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
      /** @type {unknown} */
      let error = null;
      // The first problem is the one shown. Whatever happens, the next synchronization has to be able to start.
      try {
        await exchangeAll(config, (caught) => { error ??= caught; });
      } catch (caught) {
        error ??= caught;
      } finally {
        syncer.running = false;
      }
      if (syncer.config) Object.assign(syncer, { error, last: error ? syncer.last : new Date() });
      notify();
      if (again) { again = false; syncer.schedule(); }
    },
  };

  // The cellars, then those created on other devices, then the photos. A problem with one does not hold back the others, unless
  // nothing can work.
  /**
   * @param {SyncConfig} config
   * @param {(error: unknown) => void} report
   */
  async function exchangeAll(config, report) {
    let blocked = false;
    /**
     * @template T
     * @param {T[]} items
     * @param {(item: T) => Promise<unknown> | undefined} work
     */
    const each = async (items, work) => {
      const done = [];
      for (const item of items) {
        if (blocked || !syncer.config) break;
        try {
          await work(item);
          done.push(item);
        } catch (error) {
          report(error);
          blocked = BLOCKING.includes(codeOf(error) ?? '');
        }
      }
      return done;
    };

    const done = await each(store.ids(), (id) => exchange(id, config));
    /** @type {Branch[]} */
    const found = [];
    if (remote) await each([remote], async ({ branches }) => { found.push(...unknown(await branches(config), config, done)); });
    await each(found, (branch) => receive(branch, config));
    // The photos come last, as they are long to send. A change made meanwhile goes first: the rest follows it.
    if (!photos) return;
    await each(done, async (id) => {
      const stop = () => again || !syncer.config || !store.ids().includes(id);
      if (!stop()) await photos(store.stateOf(id), config, store.entry(id)?.branch ?? null, stop);
    });
  }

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
      if (codeOf(error) === 'noCellar' && store.stateOf(id).cellar?.deletedAt) return store.forget(id);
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

  // The branches to look at, besides those of the cellars just synchronized. If one failed, its branch may belong to a new cellar.
  /**
   * @param {Branch[]} branches
   * @param {SyncConfig} config
   * @param {string[]} done
   */
  function unknown(branches, { repo }, done) {
    const known = new Set(done.map((id) => store.entry(id)).filter((entry) => entry?.repo === repo).map((entry) => entry?.branch));
    return branches.filter((branch) => !known.has(branch.name) && !store.isIgnored(repo, branch));
  }

  // Brings a cellar created on another device.
  /**
   * @param {Branch} branch
   * @param {SyncConfig} config
   */
  async function receive(branch, config) {
    const state = await remote?.download(config, branch.name);
    if (!syncer.config || !state?.cellar) return;
    if (state.cellar.deletedAt) store.ignore(config.repo, branch);
    else if (store.ids().includes(state.cellar.id)) store.publish(state.cellar.id, config.repo, branch.name);
    else store.add(state, config.repo, branch.name);
  }

  store.subscribe((origin) => { if (origin === 'user') syncer.schedule(delay); });
  return syncer;
}
