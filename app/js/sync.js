// Synchronization with a JSON file stored in a private GitHub repository.
import { AppError, codeOf } from './errors.js';
import { canonical, merge, parseBackup } from './model.js';

const API = 'https://api.github.com';
const FILE = 'cave.json';
const ATTEMPTS = 4;

/** @param {string} repo */
export const isRepo = (repo) => /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(repo) && !/\/\.{1,2}$/.test(repo);

// Merges the local state with the remote file, uploads it if needed and returns the result.
/**
 * @param {Cellar} state
 * @param {SyncConfig} config
 * @param {(url: string, options: RequestInit) => Promise<Response>} request
 * @param {(text: string) => Cellar} parse
 * @returns {Promise<Cellar>}
 */
export async function synchronize(state, { repo, token }, request = (url, options) => fetch(url, options), parse = parseBackup) {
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

  /**
   * @param {string} path
   * @param {string} content
   * @param {string} message
   * @param {string} [sha]
   */
  const put = (path, content, message, sha) => call(`/contents/${path}`, {
    method: 'PUT',
    body: JSON.stringify({ message, content, sha }),
  });

  // Before migrating the shared file, keep an untouched copy. No copy, no migration.
  /**
   * @param {number} version
   * @param {string} content
   */
  const keepOriginal = async (version, content) => {
    const path = `cave-v${version}.json`;
    const exists = async () => {
      const response = await call(`/contents/${path}`);
      if (!response.ok && response.status !== 404) throw failure(response.status);
      return response.ok;
    };
    if (await exists()) return;
    const saved = await put(path, content, `Copy of format ${version} before migration`);
    if (!saved.ok && !(await exists())) throw failure(saved.status, true);
  };

  let merged = state;
  for (let i = 0; i < ATTEMPTS; i++) {
    const response = await call(`/contents/${FILE}`);
    let sha;
    let remote = null;
    let original = null;
    if (response.ok) {
      const file = await response.json();
      sha = file.sha;
      try {
        const text = decode(file.content);
        remote = parse(text);
        original = { version: JSON.parse(text).version, content: file.content.replace(/\s/g, '') };
      } catch (error) {
        if (codeOf(error) === 'newerData') {
          throw new AppError('newerShared');
        }
        throw new AppError('unreadableShared', FILE);
      }
      merged = merge(merged, remote);
    } else if (response.status !== 404) {
      throw failure(response.status);
    }
    if (remote && canonical(remote) === canonical(merged)) return merged;

    if (original && original.version < merged.version) await keepOriginal(original.version, original.content);
    const saved = await put(FILE, encode(JSON.stringify(merged, null, 1)), 'Update the cellar', sha);
    if (saved.ok) return merged;
    // 409 or 422: the other phone wrote in the meantime, so read again and retry.
    if (saved.status !== 409 && saved.status !== 422) throw failure(saved.status, true);
  }
  throw new AppError('busy');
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
function encode(text) {
  let binary = '';
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** @param {string} base64 */
const decode = (base64) => new TextDecoder().decode(Uint8Array.from(atob(base64.replace(/\s/g, '')), (c) => c.charCodeAt(0)));
