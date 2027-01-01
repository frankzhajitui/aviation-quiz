/* 航空题库 —— Service Worker（HTTPS 托管时可离线） */
const CACHE = 'feizhiyi-offline-v14';
const ASSETS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './data/core.js',
  './data/empmap.js',
  './data/must.js',
  './data/notes_20.js',
  './data/notes_21.js',
  './data/notes_24.js',
  './manifest.webmanifest',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.all(ASSETS.map((a) => cache.add(new Request(a, { cache: 'reload' })).catch(() => null)))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request).then((hit) => {
      if (hit) return hit;
      return fetch(event.request).then((resp) => {
        try {
          if (resp.ok && new URL(event.request.url).origin === location.origin) {
            const copy = resp.clone();
            caches.open(CACHE).then((c) => c.put(event.request, copy)).catch(() => {});
          }
        } catch (e) {}
        return resp;
      }).catch(() => caches.match('./index.html'));
    })
  );
});
