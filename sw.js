// Service worker: guarda la app para abrirla sin internet.
// Si cambias archivos de la app, sube este número para que todos los dispositivos se actualicen.
const VERSION = 'v1.0.0';
const SHELL = `biblioteca-app-${VERSION}`;
const DATA = 'biblioteca-datos';
const COVERS = 'biblioteca-portadas';

const ASSETS = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/styles.css',
  'js/app.js',
  'js/api.js',
  'js/genres.js',
  'js/github.js',
  'js/idb.js',
  'js/images.js',
  'js/publish.js',
  'js/recommend.js',
  'js/store.js',
  'js/util.js',
  'js/ui/bookart.js',
  'js/ui/chips.js',
  'js/ui/icons.js',
  'js/ui/modal.js',
  'js/ui/preview.js',
  'js/views/book.js',
  'js/views/bulk.js',
  'js/views/discover.js',
  'js/views/editor.js',
  'js/views/library.js',
  'js/views/quotes.js',
  'js/views/settings.js',
  'js/views/shelf.js',
  'js/views/stats.js',
  'vendor/sortable.esm.js',
  'fonts/alegreya-latin-wght-normal.woff2',
  'fonts/alegreya-latin-wght-italic.woff2',
  'fonts/alegreya-latin-ext-wght-normal.woff2',
  'fonts/alegreya-latin-ext-wght-italic.woff2',
  'fonts/alegreya-sans-latin-400-normal.woff2',
  'fonts/alegreya-sans-latin-400-italic.woff2',
  'fonts/alegreya-sans-latin-500-normal.woff2',
  'fonts/alegreya-sans-latin-700-normal.woff2',
  'fonts/alegreya-sans-latin-800-normal.woff2',
  'fonts/alegreya-sans-latin-ext-400-normal.woff2',
  'fonts/alegreya-sans-latin-ext-700-normal.woff2',
  'fonts/barlow-condensed-latin-600-normal.woff2',
  'fonts/barlow-condensed-latin-ext-600-normal.woff2',
  'icons/favicon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL)
      .then((cache) => cache.addAll(ASSETS.map((a) => new Request(a, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('biblioteca-app-') && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request, { cache: 'no-cache' });
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch (err) {
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    throw err;
  }
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) cache.put(request, response.clone());
  return response;
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(SHELL);
  const cached = await cache.match(request, { ignoreSearch: true });
  const network = fetch(request).then((response) => {
    if (response.ok) cache.put(request, response.clone());
    return response;
  }).catch(() => cached);
  return cached || network;
}

// La app (en modo lectura) pide guardar la biblioteca publicada y sus portadas para verlas sin internet
async function precache(urls) {
  const data = await caches.open(DATA);
  const covers = await caches.open(COVERS);
  const keep = new Set();
  for (const u of urls) {
    const req = new Request(u);
    const isCover = req.url.includes('/data/covers/');
    if (isCover) keep.add(req.url);
    try {
      if (isCover && (await covers.match(req))) continue;
      const res = await fetch(req, { cache: 'no-cache' });
      if (res.ok) await (isCover ? covers : data).put(req, res);
    } catch { /* sin conexión: se intentará la próxima vez */ }
  }
  // Borra versiones viejas de portadas que ya no se usan
  for (const req of await covers.keys()) if (!keep.has(req.url)) await covers.delete(req);
}

self.addEventListener('message', (event) => {
  if (event.data?.type === 'precache' && Array.isArray(event.data.urls)) {
    event.waitUntil(precache(event.data.urls));
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // APIs y portadas externas: directo a la red

  if (url.pathname.endsWith('/data/library.json')) {
    event.respondWith(networkFirst(request, DATA));
  } else if (url.pathname.includes('/data/covers/')) {
    event.respondWith(cacheFirst(request, COVERS));
  } else if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('index.html')));
  } else {
    event.respondWith(staleWhileRevalidate(request));
  }
});
