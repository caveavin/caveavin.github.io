// Network first (updates arrive on their own), cache as the offline fallback.
const CACHE = 'cave-a-vin-v1';
const FILES = [
  './', 'index.html', 'style.css', 'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'icon-512.png',
  ...['aging', 'agingtable', 'album', 'appellations', 'backlabel', 'context', 'components', 'details', 'dialogs', 'dom', 'errors', 'flatten', 'grapes', 'i18n', 'label', 'main', 'model', 'photo', 'store', 'sync', 'syncer', 'version', 'views', 'wines'].map((name) => `js/${name}.js`),
];

// The only frame of the app runs the reader of photos. A frame with a "sandbox" attribute never comes here: this one has none, and
// is sealed by its answer instead. photo.js checks that it is before giving it anything.
/** @param {Response} response */
const seal = async (response) => (response.ok ? new Response(await response.blob(), {
  headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': 'sandbox allow-scripts' },
}) : response);

// Chrome can fail to keep a file of 15 MB while it arrives, but keeps it once it is complete.
/** @param {string} address */
const whole = async (address) => {
  const response = await fetch(address, { cache: 'no-cache' });
  if (!response.ok) throw new Error('not kept');
  return new Response(await response.arrayBuffer(), { headers: response.headers });
};

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((file) => new Request(file, { cache: 'reload' }))))));

// From the first visit: what is downloaded then is kept too.
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // "no-cache": revalidate every file, so that two app versions are never mixed.
  const answer = fetch(e.request, { cache: 'no-cache' })
    .then((response) => {
      if (response.ok) {
        const copy = response.clone();
        e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy).catch((error) => {
          if (error.name !== 'QuotaExceededError') return whole(e.request.url).then((full) => c.put(e.request, full)); // full storage: useless
        })));
      }
      return response;
    })
    .catch(() => caches.match(e.request).then((cached) => cached ?? Response.error()));
  e.respondWith(e.request.destination === 'iframe' ? answer.then(seal) : answer);
});
