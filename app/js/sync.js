// Synchronization with a JSON file stored in a private GitHub repository.
import { AppError, codeOf } from './errors.js';
import { canonical, merge, parseBackup, slug, usedPhotos } from './model.js';

const API = 'https://api.github.com';
const FILE = 'cave.json';
const PHOTOS = 'photos';
const ATTEMPTS = 4;

/** @param {string} repo */
export const isRepo = (repo) => /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(repo) && !/\/\.{1,2}$/.test(repo);

/** @typedef {(url: string, options: RequestInit) => Promise<Response>} Request */
/** @type {Request} */
const send = (url, options) => fetch(url, options);

// Returns a function calling the API of the repository, once it is known to be private.
/**
 * @param {SyncConfig} config
 * @param {Request} request
 */
async function connect({ repo, token }, request) {
  if (!isRepo(repo)) throw new AppError('repoFormat');

  /**
   * @param {string} path
   * @param {RequestInit} options
   */
  const call = async (path, options = {}) => {
    try {
      return await request(`${API}/repos/${repo}${path}`, {
        ...options,
        headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}` },
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      });
    } catch {
      throw new AppError('unreachable');
    }
  };

  const info = await call('');
  if (!info.ok) throw failure(info.status);
  // The cellar must never go to a repository that anyone can read.
  if ((await info.json()).private !== true) {
    throw new AppError('publicRepo');
  }
  return call;
}

/** @typedef {Awaited<ReturnType<typeof connect>>} Call */

const reference = (/** @type {string | null} */ branch) => (branch ? `?ref=${branch}` : '');

// The cellar file of a branch, or null if there is none.
/**
 * @param {Call} call
 * @param {string | null} branch
 * @param {(text: string) => Cellar} parse
 */
async function readFile(call, branch, parse) {
  const response = await call(`/contents/${FILE}${reference(branch)}`);
  if (response.status === 404) return null;
  if (!response.ok) throw failure(response.status);
  const file = await response.json();
  const content = file.content.replace(/\s/g, '');
  try {
    const text = decode(content);
    return { state: parse(text), sha: /** @type {string} */ (file.sha), version: JSON.parse(text).version, content };
  } catch (error) {
    if (codeOf(error) === 'newerData') throw new AppError('newerShared');
    throw new AppError('unreadableShared', FILE);
  }
}

// Merges the local state with the remote file, uploads it if needed and returns the result.
// Without "branch", the file of the default branch is used.
/**
 * @param {Cellar} state
 * @param {SyncConfig} config
 * @param {Request} request
 * @param {(text: string) => Cellar} parse
 * @param {string | null} branch
 * @returns {Promise<Cellar>}
 */
export async function synchronize(state, config, request = send, parse = parseBackup, branch = null) {
  const call = await connect(config, request);
  /**
   * @param {string} path
   * @param {string} content
   * @param {string} message
   * @param {string} [sha]
   */
  const put = (path, content, message, sha) => call(`/contents/${path}`, {
    method: 'PUT',
    body: JSON.stringify({ message, content, sha, branch: branch ?? undefined }),
  });

  // Before migrating the shared file, keep an untouched copy. No copy, no migration.
  /**
   * @param {number} version
   * @param {string} content
   */
  const keepOriginal = async (version, content) => {
    const path = `cave-v${version}.json`;
    const exists = async () => {
      const response = await call(`/contents/${path}${reference(branch)}`);
      if (!response.ok && response.status !== 404) throw failure(response.status);
      return response.ok;
    };
    if (await exists()) return;
    const saved = await put(path, content, `Copy of format ${version} before migration`);
    if (!saved.ok && !(await exists())) throw failure(saved.status, true);
  };

  let merged = state;
  for (let i = 0; i < ATTEMPTS; i++) {
    const file = await readFile(call, branch, parse);
    // A branch that disappeared is never created again by this way.
    if (!file && branch) throw new AppError('noCellar');
    const remote = file?.state;
    if (remote) merged = merge(merged, remote);
    if (remote && canonical(remote) === canonical(merged)) return merged;

    if (file && file.version < merged.version) await keepOriginal(file.version, file.content);
    const saved = await put(FILE, encode(JSON.stringify(merged, null, 1)), 'Update the cellar', file?.sha);
    if (saved.ok) return merged;
    // 409 or 422: the other phone wrote in the meantime, so read again and retry.
    if (saved.status !== 409 && saved.status !== 422) throw failure(saved.status, true);
  }
  throw new AppError('busy');
}

// Sends the photos that the repository does not have, receives those missing here, then erases those that nothing uses any more.
// "stop" is asked before each photo: a change of the cellar must not wait for all of them.
/**
 * @param {Cellar} state already synchronized
 * @param {Album} album
 * @param {SyncConfig} config
 * @param {string | null} branch
 * @param {() => boolean} stop
 * @param {Request} request
 */
export async function synchronizePhotos(state, album, config, branch = null, stop = () => false, request = send) {
  if (!state.photos?.length) return;
  const call = await connect(config, request);
  const folder = await call(`/contents/${PHOTOS}${reference(branch)}`);
  if (!folder.ok && folder.status !== 404) throw failure(folder.status);
  /** @type {{ name: string, sha: string }[]} */
  const files = folder.ok ? await folder.json() : [];
  /** @type {Map<string, string>} */
  const shared = new Map();
  for (const { name, sha } of files) if (/^[0-9a-f]{64}\.jpg$/.test(name)) shared.set(name.slice(0, 64), sha);

  const pathOf = (/** @type {string} */ id) => `/contents/${PHOTOS}/${id}.jpg`;
  const write = (/** @type {string} */ method, /** @type {string} */ id, /** @type {object} */ body) => call(pathOf(id), {
    method, body: JSON.stringify({ ...body, branch: branch ?? undefined }),
  });
  /** @param {string} id */
  const upload = async (id) => {
    const bytes = await album.get(id);
    if (!bytes) return;
    for (let i = 0; i < ATTEMPTS; i++) {
      const saved = await write('PUT', id, { message: 'Add a photo', content: toBase64(new Uint8Array(bytes)) });
      if (saved.ok || saved.status === 422) return; // 422: another device sent the same photo in the meantime
      if (saved.status !== 409) throw failure(saved.status, true);
    }
    throw new AppError('busy');
  };
  /** @param {string} id */
  const receive = async (id) => {
    const response = await call(pathOf(id) + reference(branch));
    if (response.status === 404) return;
    if (!response.ok) throw failure(response.status);
    await album.add(fromBase64((await response.json()).content).buffer, id);
  };

  const used = usedPhotos(state);
  const here = new Set(await album.ids());
  for (const id of used) {
    if (stop()) return;
    if (!shared.has(id)) { if (here.has(id)) await upload(id); } else if (!here.has(id)) await receive(id);
  }

  // A photo is sent after the cellar that uses it. So a file that was listed above, but that the cellar read from now on does not
  // use, was deleted: it is not a new one. If its use comes back at the same moment, a device that has the photo sends it again.
  const unused = [...shared.keys()].filter((id) => !used.has(id));
  if (!unused.length || stop()) return;
  const latest = await readFile(call, branch, parseBackup);
  if (!latest) return;
  const needed = usedPhotos(latest.state);
  for (const id of unused) {
    if (needed.has(id)) continue;
    if (stop()) return;
    const erased = await write('DELETE', id, { message: 'Delete a photo', sha: shared.get(id) });
    // Already erased by another device, or busy: seen again next time.
    if (!erased.ok && ![404, 409, 422].includes(erased.status)) throw failure(erased.status, true);
  }
}

// Creates the branch of a new cellar, with no history of the other cellars. Returns its name.
/**
 * @param {Cellar} state
 * @param {SyncConfig} config
 * @param {Request} request
 */
export async function publish(state, config, request = send) {
  const call = await connect(config, request);
  const post = async (/** @type {string} */ path, /** @type {object} */ body) => {
    const response = await call(path, { method: 'POST', body: JSON.stringify(body) });
    if (!response.ok) throw failure(response.status, true);
    return (await response.json()).sha;
  };
  const base = `cave/${slug(state.cellar?.name ?? '')}`;
  for (let n = 1; n <= 9; n++) {
    const branch = n > 1 ? `${base}-${n}` : base;
    const existing = await readFile(call, branch, parseBackup);
    // Already published, unless the branch belongs to another cellar with the same name.
    if (existing) {
      if (existing.state.cellar?.id === state.cellar?.id) return branch;
      continue;
    }
    const tree = await post('/git/trees', { tree: [{ path: FILE, mode: '100644', type: 'blob', content: JSON.stringify(state, null, 1) }] });
    const commit = await post('/git/commits', { message: 'Create a cellar', tree, parents: [] });
    const created = await call('/git/refs', { method: 'POST', body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: commit }) });
    if (created.ok) return branch;
    if (created.status !== 422) throw failure(created.status, true);
  }
  throw new AppError('busy');
}

// The branches holding a cellar.
/**
 * @param {SyncConfig} config
 * @param {Request} request
 * @returns {Promise<string[]>}
 */
export async function branches(config, request = send) {
  const call = await connect(config, request);
  const response = await call('/git/matching-refs/heads/cave/');
  if (!response.ok) throw failure(response.status);
  /** @type {{ ref: string }[]} */
  const refs = await response.json();
  return refs.map(({ ref }) => ref.replace('refs/heads/', '')).filter((name) => /^cave\/[a-z0-9-]+$/.test(name));
}

/**
 * @param {SyncConfig} config
 * @param {string} branch
 * @param {Request} request
 */
export async function download(config, branch, request = send) {
  const call = await connect(config, request);
  return (await readFile(call, branch, parseBackup))?.state ?? null;
}

/**
 * @param {number} status
 * @param {boolean} writing
 */
function failure(status, writing = false) {
  if (status === 401) return new AppError('token');
  if (writing && (status === 403 || status === 404)) return new AppError('readOnly');
  if (status === 404) return new AppError('noRepo');
  if (status === 403 || status === 429) return new AppError('forbidden');
  return new AppError('github', status);
}

/** @param {string} text */
const encode = (text) => toBase64(new TextEncoder().encode(text));

/** @param {Uint8Array} bytes */
function toBase64(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** @param {string} base64 */
const fromBase64 = (base64) => Uint8Array.from(atob(base64.replace(/\s/g, '')), (c) => c.charCodeAt(0));

/** @param {string} base64 */
const decode = (base64) => new TextDecoder().decode(fromBase64(base64));
