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

test('updates the cached app shell for an existing service worker', async ({ page }) => {
  const html = await readFile('index.html', 'utf8')
  const worker = await readFile('public/sw.js', 'utf8')
  const manifest = await readFile('public/manifest.webmanifest')
  const icon = await readFile('public/icons/icon-512.png')
  let updated = false
  const server = createServer((request, response) => {
    response.setHeader('Cache-Control', 'no-store')
    if (request.url === '/') {
      response.setHeader('Content-Type', 'text/html')
      response.end(updated ? html : html.replace("connect-src 'self'", "connect-src 'none'"))
    } else if (request.url === '/sw.js') {
      response.setHeader('Content-Type', 'application/javascript')
      response.end(updated ? worker : worker.replace('epub-reader-v2', 'epub-reader-v1'))
    } else if (request.url === '/manifest.webmanifest') {
      response.setHeader('Content-Type', 'application/manifest+json')
      response.end(manifest)
    } else if (request.url?.startsWith('/icons/')) {
      response.setHeader('Content-Type', 'image/png')
      response.end(icon)
    } else {
      response.writeHead(404).end()
    }
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  try {
    await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`)
    await page.evaluate(async () => { await navigator.serviceWorker.register('./sw.js'); await navigator.serviceWorker.ready })
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
    expect(await page.evaluate(() => caches.keys())).toContain('epub-reader-v1')
    updated = true
    await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration())!.update() })
    await expect.poll(() => page.evaluate(async () => {
      const keys = await caches.keys()
      if (!keys.includes('epub-reader-v2') || keys.includes('epub-reader-v1')) return false
      const cache = await caches.open('epub-reader-v2')
      const shell = await cache.match('./')
      return !!shell && (await shell.text()).includes("connect-src 'self'")
    })).toBe(true)
    await page.reload()
    expect(await page.evaluate(async () => (await fetch('./icons/icon-512.png')).ok)).toBe(true)
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  }
})
