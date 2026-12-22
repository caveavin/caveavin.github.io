// Réseau d'abord (les mises à jour arrivent seules), cache en secours hors ligne.
const CACHE = 'cave-a-vin-v1';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'model.js', 'sync.js', 'version.js', 'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'icon-512.png'];

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((file) => new Request(file, { cache: 'reload' }))))));

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // « no-cache » : revérifie chaque fichier, pour ne jamais mélanger deux versions de l'application.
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
