importScripts('/offline.js');
const urls = new Set(self.files.map(file => '/' + file));
self.addEventListener('install', event => {
  event.waitUntil(caches.open(self.release).then(cache =>
    cache.addAll(self.files.map(file => new Request(file === 'index.html' ? '/' : '/' + file, { cache: 'reload' })))));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('c8bit-') && key !== self.release) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin) return;
  const path = url.pathname === '/' ? '/index.html' : url.pathname;
  if (!urls.has(path)) return;
  event.respondWith((async () => {
    const cache = await caches.open(self.release);
    return await cache.match(path === '/index.html' ? '/' : path) || fetch(event.request);
  })());
});
