// Keeping the photos on the device, with a small imitation of the database of the browser.
import { createAlbum, fingerprint } from '../app/js/album.js';
import { equal, rejects, test } from './harness.js';

const bytesOf = (text) => new TextEncoder().encode(text).buffer;
const textOf = (bytes) => bytes && new TextDecoder().decode(bytes);

function database() {
  const fake = { photos: new Map(), opened: 0, broken: false, full: false, connection: null };
  const answer = (request, event, result) => queueMicrotask(() => { request.result = result; request[event]?.(); });
  const table = {
    getAllKeys: () => ({ result: [...fake.photos.keys()] }),
    get: (id) => ({ result: fake.photos.get(id) }),
    put: (bytes, id) => { if (!fake.full) fake.photos.set(id, bytes); return { result: id }; },
    delete: (id) => { fake.photos.delete(id); return {}; },
  };
  fake.factory = () => ({
    open() {
      const request = {};
      fake.opened++;
      fake.connection = { close() {}, createObjectStore() {}, transaction() {
        const transaction = { objectStore: () => table };
        answer(transaction, fake.full ? 'onabort' : 'oncomplete');
        return transaction;
      } };
      answer(request, fake.broken ? 'onerror' : 'onsuccess', fake.connection);
      return request;
    },
  });
  return fake;
}

await test('album: a photo is named after its content, read back and removed', async () => {
  const fake = database();
  const album = createAlbum(fake.factory);
  const id = await album.add(bytesOf('photo A'));
  equal([id, id.length], [await fingerprint(bytesOf('photo A')), 64]);
  await album.add(bytesOf('photo A'));
  equal([await album.ids(), textOf(await album.get(id)), await album.get('other') ?? null], [[id], 'photo A', null]);
  await album.remove(id);
  equal([await album.ids(), fake.opened], [[], 1]);
});
await test('album: a photo that is not the expected one is not kept', async () => {
  const album = createAlbum(database().factory);
  const expected = await fingerprint(bytesOf('photo A'));
  equal([await album.add(bytesOf('altered'), expected), await album.ids()], [null, []]);
  equal([await album.add(bytesOf('photo A'), expected), await album.ids()], [expected, [expected]]);
});
await test('album: a new photo is announced, until the end of the subscription', async () => {
  const album = createAlbum(database().factory);
  const told = [];
  const forget = album.subscribe((id) => told.push(id));
  const id = await album.add(bytesOf('photo A'));
  forget();
  await album.add(bytesOf('photo B'));
  equal(told, [id]);
});
await test('album: a failure has its code, and the database is opened again', async () => {
  const fake = database();
  const album = createAlbum(fake.factory);
  fake.broken = true;
  await rejects(album.ids(), 'photoStorage');
  fake.broken = false;
  equal(await album.ids(), []);
  fake.full = true;
  const told = [];
  album.subscribe((id) => told.push(id));
  await rejects(album.add(bytesOf('photo A')), 'photoStorage');
  fake.full = false;
  equal([await album.ids(), told], [[], []]);
  // Closed by the browser, for example because another tab changes the database.
  fake.connection.onclose();
  await album.ids();
  equal(fake.opened, 3);
});
