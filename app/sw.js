// Keeps the app on the device, always as a whole version: its files are downloaded together, kept together and given together,
// so that a page never mixes two versions. Large files that are only sometimes needed are kept one by one, when they are used.
const worker = /** @type {ServiceWorkerGlobalScope} */ (/** @type {unknown} */ (self));

const VERSIONS = 'cave-a-vin-app-'; // one cache for each version of the app, followed by the time it was downloaded
const VERSION = /^cave-a-vin-app-\d+$/;
const LARGE = 'cave-a-vin-v1';
const LARGE_FILES = /\/(ocr\/vendor\/[^/]+|wines\.txt)$/;
const COMPLETE = 'complete'; // written last: without it, the version is not used
const PATIENCE = 3000; // ms to wait for the network when there is a copy
const LIMIT = 60_000; // ms for a file of the app

/** @param {BufferSource} data */
const fingerprint = async (data) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map((byte) => byte.toString(16).padStart(2, '0')).join('');

/** @param {number} ms */
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// The versions kept as a whole, the oldest first.
async function versions() {
  const found = [];
  for (const name of (await caches.keys()).filter((key) => VERSION.test(key)).sort()) {
    if (await (await caches.open(name)).match(COMPLETE)) found.push(name);
  }
  return found;
}

// The version given to the pages. It only changes when the app is opened. The browser can stop the worker at any time: the oldest
// version kept is then the one that was being given, as the older ones are erased when a new one is chosen.
/** @type {string | undefined} */
let given;
const version = async () => {
  given ??= (await versions())[0];
  return given ? caches.open(given) : null;
};

// Downloads the app, and keeps it if it differs from the latest version kept.
async function update() {
  /** @param {string} file */
  const download = async (file) => {
    // "no-cache": the browser asks whether each file changed.
    const response = await fetch(file, { cache: 'no-cache', signal: AbortSignal.timeout(LIMIT) });
    if (!response.ok) throw new Error(`${file}: ${response.status}`);
    return { file, type: response.headers.get('Content-Type') ?? '', body: await response.arrayBuffer() };
  };
  /** @type {string[]} */
  const list = JSON.parse(new TextDecoder().decode((await download('files.json')).body));
  const files = await Promise.all(list.map(download));

  // The files themselves are compared: one that was changed or lost on the device is replaced too.
  const latest = (await versions()).at(-1);
  const kept = latest ? await caches.open(latest) : null;
  const same = await Promise.all(files.map(async ({ file, body }) => {
    const known = await (await kept?.match(file))?.arrayBuffer();
    return known?.byteLength === body.byteLength && await fingerprint(known) === await fingerprint(body);
  }));
  if (same.every(Boolean)) return;
  const name = VERSIONS + Math.max(Date.now(), Number(latest?.slice(VERSIONS.length) ?? 0) + 1); // the clock can be set back
  const cache = await caches.open(name);
  try {
    await Promise.all(files.map(({ file, type, body }) => cache.put(file, new Response(body, { headers: { 'Content-Type': type } }))));
    await cache.put(COMPLETE, new Response());
  } catch (error) {
    await caches.delete(name);
    throw error;
  }
}

/** @type {Promise<void> | null} */
let updating = null;
/** @returns {Promise<void>} */
const updated = () => {
  // The download of an earlier opening can be lost already, which some browsers take long to notice: a new one then follows it.
  if (updating) return updating.catch(updated);
  updating = update().finally(() => { updating = null; });
  return updating;
};

// Opening the app gives the latest version. When the network is slow, the one kept is given instead: the new one, which goes on
// arriving, is for the next time.
/**
 * @param {Request} request
 * @param {Promise<void>} newer
 */
async function open(request, newer) {
  const kept = await versions();
  /** @type {any} */
  const failure = await Promise.race([newer.then(() => null, (error) => error), ...(kept.length ? [wait(PATIENCE)] : [])]);
  // The storage is full: rather the latest version, only with a connection, than an old one for ever.
  const latest = failure?.name === 'QuotaExceededError' ? undefined : (await versions()).at(-1);
  given = latest;
  for (const name of await caches.keys()) if (name.startsWith(VERSIONS) && name !== latest) await caches.delete(name);
  return (await (await version())?.match('index.html')) ?? fetch(request, { cache: 'no-cache' });
}

// A file of the app comes from the version given to the page.
/** @param {Request} request */
const file = async (request) => (await (await version())?.match(request, { ignoreSearch: true })) ?? fetch(request, { cache: 'no-cache' });

// The list of wines comes from the network, or is the one kept when the network does not answer.
/**
 * @param {Request} request
 * @param {Promise<Response>} answer
 */
async function large(request, answer) {
  const kept = await (await caches.open(LARGE)).match(request);
  return kept ? Promise.race([answer.catch(() => kept), wait(PATIENCE).then(() => kept)]) : answer;
}

/**
 * @param {Request} request
 * @param {Response} response
 */
async function keep(request, response) {
  if (response.ok) await (await caches.open(LARGE)).put(request, response);
}

// A file of the photo reader is asked for with the fingerprint that the version given expects. The one kept is given if it is the right
// one, whatever is published since, and is only replaced by another right one: the version given can always read a photo.
/**
 * @param {FetchEvent} e
 * @param {string} expected
 */
async function reader(e, expected) {
  const { request } = e;
  const cache = await caches.open(LARGE);
  const [address] = request.url.split('?');
  const kept = await (await cache.match(address))?.arrayBuffer();
  if (kept && await fingerprint(kept) === expected) return new Response(kept);
  const response = await fetch(request, { cache: 'no-cache' });
  const copy = response.clone();
  // Once it is complete: Chrome can fail to keep a file of 15 MB while it arrives.
  const replace = async () => {
    const body = await copy.arrayBuffer();
    if (await fingerprint(body) === expected) await cache.put(address, new Response(body));
  };
  if (response.ok) e.waitUntil(replace().catch(() => {})); // the storage can be full
  return response;
}

// The only frame of the app runs the reader of photos. A frame with a "sandbox" attribute never comes here: this one has none, and
// is sealed by its answer instead. photo.js checks that it is before giving it anything.
/** @param {Response} response */
const seal = async (response) => (response.ok ? new Response(await response.blob(), {
  headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': 'sandbox allow-scripts' },
}) : response);

worker.addEventListener('install', (e) => e.waitUntil(updated()));

worker.addEventListener('activate', (e) => e.waitUntil((async () => {
  // Earlier versions of the app kept all their files here.
  const cache = await caches.open(LARGE);
  for (const request of await cache.keys()) if (!LARGE_FILES.test(request.url)) await cache.delete(request);
  await worker.clients.claim(); // from the first visit, a large file is kept too
})()));

worker.addEventListener('fetch', (e) => {
  const { request } = e;
  const { origin, pathname, search } = new URL(request.url);
  if (request.method !== 'GET' || origin !== location.origin) return;
  if (request.destination === 'document') {
    // Another address opened by hand, such as js/version.js, shows what is really published.
    if (!['./', 'index.html'].some((page) => new URL(page, location.href).pathname === pathname)) return;
    const newer = updated();
    e.waitUntil(newer.catch(() => {})); // goes on after the answer
    e.respondWith(open(request, newer));
  } else if (LARGE_FILES.test(pathname) && search) {
    e.respondWith(reader(e, search.slice(1)));
  } else if (LARGE_FILES.test(pathname)) {
    const answer = fetch(request, { cache: 'no-cache' });
    e.waitUntil(answer.then((response) => keep(request, response.clone())).catch(() => {}));
    e.respondWith(large(request, answer));
  } else e.respondWith(request.destination === 'iframe' ? file(request).then(seal) : file(request));
});
