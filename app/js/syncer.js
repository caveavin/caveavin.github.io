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

  // The cellars, then those created on other devices, then those not shared yet, then the photos. A problem with one does not hold back
  // the others, unless nothing can work.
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

    /** @type {Set<string>} */
    const handled = new Set();
    const [shared, others] = [true, false].map((wanted) => store.ids().filter((id) => isShared(id, config) === wanted));
    const done = await each(shared, (id) => exchange(id, config, handled));
    /** @type {Branch[]} */
    const found = [];
    const listed = remote ? await each([remote], async ({ branches }) => { found.push(...unknown(await branches(config), config, handled)); }) : [];
    await each(found, (branch) => receive(branch, config));
    // A cellar may have a branch that this device does not know, if its list of cellars was damaged. It was found just above: without
    // this list of branches, a second one could be created.
    if (listed.length) done.push(...await each(others, (id) => exchange(id, config, handled)));
    // The photos come last, as they are long to send. A change made meanwhile goes first: the rest follows it.
    if (!photos) return;
    await each(done, async (id) => {
      const stop = () => again || !syncer.config || !store.ids().includes(id);
      if (!stop()) await photos(store.stateOf(id), config, store.entry(id)?.branch ?? null, stop);
    });
  }

  // The first cellar has no entry: it is on the default branch. The others need their branch in this repository.
  /**
   * @param {string} id
   * @param {SyncConfig} config
   */
  const isShared = (id, { repo }) => {
    const entry = store.entry(id);
    return !entry || Boolean(entry.repo === repo && entry.branch);
  };

  /**
   * @param {string} id
   * @param {SyncConfig} config
   * @param {Set<string>} handled receives the name of the branch
   */
  async function exchange(id, config, handled) {
    // The cellar can be erased from the device during any of the waits.
    const gone = () => !store.ids().includes(id);
    if (gone()) return;
    const entry = store.entry(id);
    if (entry && !remote) return;
    let branch = entry?.branch ?? null;
    if (remote && !isShared(id, config)) {
      const state = store.stateOf(id);
      if (state.cellar?.deletedAt) return store.forget(id);
      if (!state.cellar) return; // it could not be read, and is shown empty: there is nothing to share
      branch = await remote.publish(state, config);
      if (!syncer.config || gone()) return;
      store.publish(id, config.repo, branch);
    }
    let result;
    try {
      result = await synchronize(store.stateOf(id), config, undefined, undefined, branch);
    } catch (error) {
      // Deleted here, and its branch is already gone.
      if (codeOf(error) === 'noCellar' && store.stateOf(id).cellar?.deletedAt) return store.forget(id);
      throw error;
    }
    if (branch) handled.add(branch);
    // Synchronization may have been stopped during the exchange.
    if (!syncer.config || gone()) return;
    // The cellar may have changed too: merge instead of replacing.
    const next = merge(store.stateOf(id), result);
    if (canonical(next) !== canonical(store.stateOf(id))) store.replaceIn(id, next, 'sync');
    // Deleted, and the repository knows everything this device had.
    if (entry && next.cellar?.deletedAt && canonical(next) === canonical(result)) store.forget(id);
  }

  // The branches to look at, besides those just handled: one of a cellar just deleted could still be answered as it was before. If a
  // cellar failed, its branch may belong to a new one.
  /**
   * @param {Branch[]} branches
   * @param {SyncConfig} config
   * @param {Set<string>} handled
   */
  const unknown = (branches, { repo }, handled) => branches.filter((branch) => !handled.has(branch.name) && !store.isIgnored(repo, branch));

  // Brings a cellar created on another device, or finds the branch of one that is already here.
  /**
   * @param {Branch} branch
   * @param {SyncConfig} config
   */
  async function receive(branch, config) {
    const state = await remote?.download(config, branch.name);
    if (!syncer.config || !state?.cellar) return;
    const { id, deletedAt } = state.cellar;
    // Even deleted, it first receives what only this device knows.
    if (store.ids().includes(id) && !(deletedAt && isShared(id, config))) store.publish(id, config.repo, branch.name);
    else if (deletedAt) store.ignore(config.repo, branch);
    else store.add(state, config.repo, branch.name);
  }

  store.subscribe((origin) => { if (origin === 'user') syncer.schedule(delay); });
  return syncer;
}
