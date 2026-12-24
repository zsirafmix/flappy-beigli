// Flappy Beigli service worker: versioned offline cache, relative paths
// so it works from a GitHub Pages project subpath (e.g. /flappy-beigli/).
//
// Freshness strategy (learned the hard way: a cache-first worker kept
// serving the pre-3D JS after deploy, so the game silently stayed 2D):
// - Navigations and code (html/js/css/json): NETWORK-FIRST, cache is only
//   the offline fallback. New deploys take effect on the next load.
// - Static assets (icons/images): cache-first, refreshed in background.
// - skipWaiting + clients.claim: a new worker activates immediately,
//   no manual tab closing needed.
const CACHE_VERSION = 'flappy-beigli-v10';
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
  'js/leaderboard.js',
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

function isCodeRequest(request, url) {
  return request.mode === 'navigate' ||
    /\.(?:html?|js|mjs|css|json)$/i.test(url.pathname) ||
    url.pathname.endsWith('/');
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  const putInCache = (response) => {
    if (response && response.ok) {
      const copy = response.clone();
      caches.open(CACHE_VERSION).then((cache) => cache.put(event.request, copy));
    }
    return response;
  };

  if (isCodeRequest(event.request, url)) {
    // Network-first: a fresh deploy wins immediately; cache only offline.
    event.respondWith(
      fetch(event.request)
        .then(putInCache)
        .catch(() => caches.match(event.request, { ignoreSearch: true })
          .then((cached) => cached || caches.match('index.html')))
    );
    return;
  }

  // Static assets: cache-first with background refresh (stale-while-revalidate).
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then((cached) => {
      const network = fetch(event.request)
        .then(putInCache)
        .catch(() => cached);
      return cached || network;
    })
  );
});
