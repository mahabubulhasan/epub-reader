const CACHE_NAME = 'epub-reader-b5948e4a-ecdb-4716-9945-9719056937f4';
const APP_SHELL = './';
const MANIFEST = './manifest.webmanifest';

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const request = (url) => new Request(new URL(url, self.registration.scope), { cache: 'reload' });
    await cache.addAll([request(APP_SHELL), request(MANIFEST)]);

    const html = await (await cache.match(APP_SHELL)).text();
    const manifest = await (await cache.match(MANIFEST)).json();
    const assetUrls = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
      .map((match) => match[1])
      .filter((url) => {
        const path = new URL(url, self.registration.scope).pathname;
        return path.endsWith('.js') || path.endsWith('.css') || path.includes('/icons/');
      });
    for (const icon of manifest.icons ?? []) assetUrls.push(icon.src);
    const urls = [...new Set(assetUrls.map((url) => new URL(url, self.registration.scope).href))];
    if (urls.some((url) => !url.startsWith(self.registration.scope))) {
      throw new Error('App shell contains an asset outside the service worker scope.');
    }
    await cache.addAll(urls.map(request));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith('epub-reader-') && key !== CACHE_NAME).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || event.request.cache === 'no-store' || !event.request.url.startsWith(self.registration.scope)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    let response;
    try {
      response = await fetch(event.request, { cache: 'no-cache' });
    } catch {
      const cached = await cache.match(event.request);
      if (cached) return cached;
      if (event.request.mode === 'navigate') {
        const fallback = await cache.match(APP_SHELL);
        if (fallback) return fallback;
      }
      return Response.error();
    }
    if (response.ok) {
      try {
        await cache.put(event.request, response.clone());
      } catch (failure) {
        console.warn('Could not cache the EPUB Reader resource.', failure);
      }
    }
    return response;
  })());
});
