// Network first (updates arrive on their own), cache as the offline fallback.
const CACHE = 'cave-a-vin-v1';
const FILES = [
  './', 'index.html', 'style.css', 'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'icon-512.png',
  ...['appellations', 'context', 'components', 'dialogs', 'dom', 'errors', 'grapes', 'i18n', 'label', 'main', 'model', 'photo', 'store', 'sync', 'syncer', 'version', 'views', 'wines'].map((name) => `js/${name}.js`),
];

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((file) => new Request(file, { cache: 'reload' }))))));

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // "no-cache": revalidate every file, so that two app versions are never mixed.
  e.respondWith(fetch(e.request, { cache: 'no-cache' })
    .then((response) => {
      if (response.ok) {
        const copy = response.clone();
        e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy)));
      }
      return response;
    })
    .catch(() => caches.match(e.request).then((cached) => cached ?? Response.error())));
});
