import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { expect, test } from '@playwright/test'

test('allows same-origin icon connections while blocking other origins', async ({ page }) => {
  const html = await readFile('index.html', 'utf8')
  const icon = await readFile('public/icons/icon-512.png')
  let externalRequests = 0

  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.origin !== 'https://reader.test') {
      externalRequests++
      await route.abort()
    } else if (url.pathname === '/') {
      await route.fulfill({ contentType: 'text/html', body: html })
    } else if (url.pathname === '/icons/icon-512.png') {
      await route.fulfill({ contentType: 'image/png', body: icon })
    } else {
      await route.abort()
    }
  })

  await page.goto('https://reader.test/')
  const results = await page.evaluate(async () => {
    const iconResponse = await fetch('/icons/icon-512.png')
    let crossOriginBlocked = false
    try {
      await fetch('https://other.test/')
    } catch {
      crossOriginBlocked = true
    }
    return { iconOk: iconResponse.ok, crossOriginBlocked }
  })
  expect(results).toEqual({ iconOk: true, crossOriginBlocked: true })
  expect(externalRequests).toBe(0)
})

test('updates each deployment without reloading open pages and retains offline assets', async ({ page, context }) => {
  const worker = await readFile('public/sw.js', 'utf8')
  const icon = await readFile('public/icons/icon-512.png')
  const legacyWorker = `
    const name = 'epub-reader-v2';
    self.addEventListener('install', event => event.waitUntil((async () => {
      const cache = await caches.open(name);
      await cache.addAll(['./', './manifest.webmanifest', './icons/icon-512.png']);
      await self.skipWaiting();
    })()));
    self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
    self.addEventListener('fetch', event => {
      if (event.request.method !== 'GET') return;
      event.respondWith((async () => {
        const cache = await caches.open(name);
        const cached = await cache.match(event.request);
        if (cached) return cached;
        const response = await fetch(event.request);
        if (response.ok && event.request.url.startsWith(self.registration.scope)) await cache.put(event.request, response.clone());
        return response;
      })());
    });
  `
  let version = 1
  const iconRequests: number[] = []
  const server = createServer((request, response) => {
    response.setHeader('Cache-Control', 'public, max-age=31536000')
    if (request.url === '/reader/') {
      response.setHeader('Content-Type', 'text/html')
      response.end(`<!doctype html><html><head>
        <link rel="manifest" href="./manifest.webmanifest">
        <link rel="stylesheet" href="./assets/app-${version}.css">
        <script defer src="./assets/app-${version}.js"></script>
        </head><body>Build ${version}</body></html>`)
    } else if (request.url === '/reader/sw.js') {
      response.setHeader('Content-Type', 'application/javascript')
      response.end(version === 1 ? legacyWorker : worker.replace('__BUILD_ID__', `build-${version}`))
    } else if (request.url === '/reader/manifest.webmanifest') {
      response.setHeader('Content-Type', 'application/manifest+json')
      response.end(JSON.stringify({ icons: [{ src: './icons/icon-512.png' }] }))
    } else if (request.url === '/reader/icons/icon-512.png') {
      iconRequests.push(version)
      response.setHeader('Content-Type', 'image/png')
      response.end(Buffer.concat([icon, Buffer.from(`-version-${version}`)]))
    } else if (request.url === `/reader/assets/app-${version}.js`) {
      response.setHeader('Content-Type', 'application/javascript')
      response.end(`document.documentElement.dataset.build = '${version}'`)
    } else if (request.url === `/reader/assets/app-${version}.css`) {
      response.setHeader('Content-Type', 'text/css')
      response.end(`body { --build: ${version}; }`)
    } else {
      response.writeHead(404).end()
    }
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  try {
    await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/reader/`)
    await page.evaluate(async () => {
      await caches.open('unrelated-cache')
      await navigator.serviceWorker.register('./sw.js')
      await navigator.serviceWorker.ready
    })
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
    expect(await page.evaluate(() => caches.keys())).toContain('epub-reader-v2')
    for (const nextVersion of [2, 3]) {
      version = nextVersion
      await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration())!.update() })
      await expect.poll(() => page.evaluate(async (next) => {
        const keys = await caches.keys()
        const previous = next === 2 ? 'epub-reader-v2' : `epub-reader-build-${next - 1}`
        return keys.includes(`epub-reader-build-${next}`) && !keys.includes(previous)
      }, nextVersion)).toBe(true)
      expect(await page.locator('html').getAttribute('data-build')).toBe(String(nextVersion - 1))
      await page.reload()
      await expect(page.locator('html')).toHaveAttribute('data-build', String(nextVersion))
      expect(await page.evaluate(() => getComputedStyle(document.body).getPropertyValue('--build').trim())).toBe(String(nextVersion))
      const iconText = await page.evaluate(async () => (await (await fetch('./icons/icon-512.png')).text()).slice(-10))
      expect(iconText).toBe(`-version-${nextVersion}`)
      expect(iconRequests).toContain(nextVersion)
    }
    expect(await page.evaluate(() => caches.keys())).toContain('unrelated-cache')
    await context.setOffline(true)
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-build', '3')
    expect(await page.evaluate(() => getComputedStyle(document.body).getPropertyValue('--build').trim())).toBe('3')
    expect(await page.evaluate(async () => (await (await fetch('./icons/icon-512.png')).text()).slice(-10))).toBe('-version-3')
  } finally {
    await context.setOffline(false)
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  }
})
