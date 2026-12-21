const CACHE_NAME = 'epub-reader-v2';
const APP_SHELL = './';

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll([APP_SHELL, './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png']);

    const response = await cache.match(APP_SHELL);
    if (response) {
      const html = await response.text();
      const assetUrls = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
        .map((match) => match[1])
        .filter((url) => url && (url.endsWith('.js') || url.endsWith('.css') || url.startsWith('./icons/')));
      await Promise.all(assetUrls.map((url) => cache.add(new URL(url, self.registration.scope).href).catch(() => undefined)));
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(event.request);
    if (cached) return cached;

    try {
      const response = await fetch(event.request);
      if (response.ok && event.request.url.startsWith(self.registration.scope)) {
        await cache.put(event.request, response.clone());
      }
      return response;
    } catch {
      if (event.request.mode === 'navigate') {
        const fallback = await cache.match(APP_SHELL);
        if (fallback) return fallback;
      }
      return Response.error();
    }
  })());
});
