// Keeps the photos of the labels on this device. Local storage is too small for them, so they are in a database of the browser.
// A photo is named after its content: the same name always means the same photo, on every device.
import { AppError } from './errors.js';

const NAME = 'cave-a-vin-photos';
const TABLE = 'photos';

/** @param {BufferSource} data */
export const fingerprint = async (data) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map((byte) => byte.toString(16).padStart(2, '0')).join('');

/**
 * @param {() => IDBFactory} factory gives the databases of the browser
 * @returns {Album}
 */
export function createAlbum(factory) {
  /** @type {Set<(id: string) => void>} */
  const listeners = new Set();
  /** @type {Promise<IDBDatabase> | null} */
  let opened = null;

  const open = () => {
    opened ??= new Promise((resolve, reject) => {
      const request = factory().open(NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(TABLE);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        // Closed by the browser, or to let another tab change the database: opened again next time.
        const close = () => { request.result.close(); opened = null; };
        Object.assign(request.result, { onclose: close, onversionchange: close });
        resolve(request.result);
      };
    });
    opened.catch(() => { opened = null; });
    return opened;
  };

  /**
   * @template T
   * @param {IDBTransactionMode} mode
   * @param {(table: IDBObjectStore) => IDBRequest<T>} work
   * @returns {Promise<T>}
   */
  const run = async (mode, work) => {
    try {
      const database = await open();
      return await new Promise((resolve, reject) => {
        const transaction = database.transaction(TABLE, mode);
        const request = work(transaction.objectStore(TABLE));
        transaction.oncomplete = () => resolve(request.result);
        transaction.onabort = () => reject(transaction.error);
      });
    } catch {
      throw new AppError('photoStorage');
    }
  };

  return {
    ids: async () => (await run('readonly', (table) => table.getAllKeys())).map(String),
    get: (id) => run('readonly', (table) => table.get(id)),
    remove: async (id) => { await run('readwrite', (table) => table.delete(id)); },
    // Returns the name of the photo. With "expected", a photo with another content is refused.
    async add(bytes, expected) {
      const id = await fingerprint(bytes);
      if (expected && id !== expected) return null;
      await run('readwrite', (table) => table.put(bytes, id));
      listeners.forEach((listener) => listener(id));
      return id;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}
