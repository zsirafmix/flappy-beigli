// Flappy Beigli service worker: versioned offline cache, relative paths
// so it works from a GitHub Pages project subpath (e.g. /flappy-beigli/).
const CACHE_VERSION = 'flappy-beigli-v6';
const ASSETS = [
  './',
  'index.html',
  'css/style.css',
  'js/main.js',
  'js/game.js',
  'js/art.js',
  'js/background.js',
  'js/gl3d.js',
  'js/models3d.js',
  'js/config.js',
  'js/physics.js',
  'js/snake.js',
  'js/obstacles.js',
  'js/food.js',
  'js/particles.js',
  'js/audio.js',
  'js/storage.js',
  'js/ui.js',
  'js/localization.js',
  'locales/hu.json',
  'locales/en.json',
  'manifest.json',
  'assets/icons/icon-192.png',
  'assets/icons/icon-512.png',
  'assets/icons/apple-touch-icon.png',
  'assets/images/beigli.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then((cached) => {
      const network = fetch(event.request)
        .then((response) => {
          if (response && response.ok && new URL(event.request.url).origin === self.location.origin) {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => cached);
      // Cache-first for instant offline start, refreshed in the background.
      return cached || network;
    })
  );
});
