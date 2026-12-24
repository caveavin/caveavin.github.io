// Synchronization with a JSON file stored in a private GitHub repository.
import { AppError, codeOf } from './errors.js';
import { parseBackup } from './format.js';
import { merge } from './merge.js';
import { canonical, usedPhotos } from './records.js';
import { slug } from './text.js';

const API = 'https://api.github.com';
const FILE = 'cave.json';
const PHOTOS = 'photos';
const ATTEMPTS = 4;
const PATIENCE = 120_000; // ms for a request and its answer: enough to send a photo on a very slow connection
const LARGEST = 1_000_000; // bytes. Beyond, the API used no longer gives the content of a file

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
        signal: AbortSignal.timeout(PATIENCE),
      });
    } catch {
      throw new AppError('unreachable');
    }
  };

  const info = await call('');
  if (!info.ok) throw failure(info);
  // The cellar must never go to a repository that anyone can read.
  if ((await contentOf(info)).private !== true) {
    throw new AppError('publicRepo');
  }
  return call;
}

/** @typedef {Awaited<ReturnType<typeof connect>>} Call */

// The connection can also be lost while the answer arrives.
/**
 * @param {Response} response
 * @returns {Promise<any>}
 */
const contentOf = (response) => response.json().catch(() => { throw new AppError('unreachable'); });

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
  if (!response.ok) throw failure(response);
  const file = await contentOf(response);
  if (file.encoding === 'none') throw new AppError('sharedTooLarge');
  const content = file.content.replace(/\s/g, '');
  try {
    const text = decode(content);
    return { state: parse(text), sha: /** @type {string} */ (file.sha), version: JSON.parse(text).version, content };
  } catch (error) {
    if (codeOf(error) === 'newerData') throw new AppError('newerShared');
    throw new AppError('unreadableShared', branch ? `${FILE} (${branch})` : FILE);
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
      if (!response.ok && response.status !== 404) throw failure(response);
      return response.ok;
    };
    if (await exists()) return;
    const saved = await put(path, content, `Copy of format ${version} before migration`);
    if (!saved.ok && !(await exists())) throw failure(saved, true);
  };

  let merged = state;
  for (let i = 0; i < ATTEMPTS; i++) {
    const file = await readFile(call, branch, parse);
    // A branch that disappeared is never created again by this way.
    if (!file && branch) throw new AppError('noCellar');
    const remote = file?.state;
    // Nor is another cellar, which took the name of the branch since, ever mixed with this one.
    if (branch && remote?.cellar && merged.cellar && remote.cellar.id !== merged.cellar.id) throw new AppError('noCellar');
    if (remote) merged = merge(merged, remote);
    if (remote && canonical(remote) === canonical(merged)) return merged;

    if (file && file.version < merged.version) await keepOriginal(file.version, file.content);
    const bytes = new TextEncoder().encode(JSON.stringify(merged, null, 1));
    // No device could read it afterwards.
    if (bytes.length > LARGEST) throw new AppError('sharedTooLarge');
    const saved = await put(FILE, toBase64(bytes), 'Update the cellar', file?.sha);
    if (saved.ok) return merged;
    // 409 or 422: the other phone wrote in the meantime, so read again and retry.
    if (saved.status !== 409 && saved.status !== 422) throw failure(saved, true);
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
  if (!folder.ok && folder.status !== 404) throw failure(folder);
  /** @type {{ name: string, sha: string }[]} */
  const files = folder.ok ? await contentOf(folder) : [];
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
      if (saved.status !== 409) throw failure(saved, true);
    }
    throw new AppError('busy');
  };
  /** @param {string} id */
  const receive = async (id) => {
    const response = await call(pathOf(id) + reference(branch));
    if (response.status === 404) return;
    if (!response.ok) throw failure(response);
    await album.add(fromBase64((await contentOf(response)).content).buffer, id);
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
    if (!erased.ok && ![404, 409, 422].includes(erased.status)) throw failure(erased, true);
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
    if (!response.ok) throw failure(response, true);
    return (await contentOf(response)).sha;
  };
  const base = `cave/${slug(state.cellar?.name ?? '')}`;
  for (let n = 1; n <= 9; n++) {
    const branch = n > 1 ? `${base}-${n}` : base;
    /** @type {Awaited<ReturnType<typeof readFile>>} */
    let existing;
    try {
      existing = await readFile(call, branch, parseBackup);
    } catch (error) {
      if (codeOf(error) !== 'unreadableShared') throw error;
      continue; // left as it is, like the branch of another cellar
    }
    // Already published, unless the branch belongs to another cellar with the same name.
    if (existing) {
      if (existing.state.cellar?.id === state.cellar?.id) return branch;
      continue;
    }
    const tree = await post('/git/trees', { tree: [{ path: FILE, mode: '100644', type: 'blob', content: JSON.stringify(state, null, 1) }] });
    const commit = await post('/git/commits', { message: 'Create a cellar', tree, parents: [] });
    const created = await call('/git/refs', { method: 'POST', body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: commit }) });
    if (created.ok) return branch;
    if (created.status !== 422) throw failure(created, true);
  }
  throw new AppError('busy');
}

// The branches holding a cellar, each with its latest commit: it changes with the content.
/**
 * @param {SyncConfig} config
 * @param {Request} request
 * @returns {Promise<Branch[]>}
 */
export async function branches(config, request = send) {
  const call = await connect(config, request);
  const response = await call('/git/matching-refs/heads/cave/');
  if (!response.ok) throw failure(response);
  /** @type {{ ref: string, object: { sha: string } }[]} */
  const refs = await contentOf(response);
  return refs.map(({ ref, object }) => ({ name: ref.replace('refs/heads/', ''), sha: object.sha })).filter(({ name }) => /^cave\/[a-z0-9-]+$/.test(name));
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
 * @param {Response} response
 * @param {boolean} writing
 */
function failure({ status, headers }, writing = false) {
  if (status === 401) return new AppError('token');
  // GitHub also answers 403 when it limits the number of requests: the token is then fine.
  if (status === 429 || (status === 403 && (headers.get('Retry-After') || headers.get('X-RateLimit-Remaining') === '0'))) return new AppError('tooManyRequests');
  if (writing && (status === 403 || status === 404)) return new AppError('readOnly');
  if (status === 404) return new AppError('noRepo');
  if (status === 403) return new AppError('forbidden');
  return new AppError('github', status);
}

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
