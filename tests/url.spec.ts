import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { expect, test } from '@playwright/test'
import { build } from 'vite'
import { makeEpub } from './fixtures'

test('imports a URL, saves it offline, and opens an address-bar link', async ({ page, context }) => {
  const result = await build({ build: { write: false } })
  const bundles = Array.isArray(result) ? result : [result]
  const files = new Map(bundles.flatMap((bundle) => bundle.output.map((item) => [
    `/${item.fileName}`,
    item.type === 'asset' ? item.source : item.code,
  ] as const)))
  const app = createServer((request, response) => {
    const path = new URL(request.url!, 'http://localhost').pathname
    const content = files.get(path === '/' ? '/index.html' : path)
    if (content === undefined) { response.writeHead(404).end(); return }
    response.setHeader('Content-Type', path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : 'text/html')
    response.end(content)
  })
  const book = Buffer.from(await makeEpub())
  let requests = 0
  const remote = createServer((request, response) => {
    requests++
    if (!request.url?.includes('no-cors')) response.setHeader('Access-Control-Allow-Origin', '*')
    response.setHeader('Content-Type', 'application/epub+zip')
    response.end(book)
  })
  await Promise.all([
    new Promise<void>((resolve) => app.listen(0, '127.0.0.1', resolve)),
    new Promise<void>((resolve) => remote.listen(0, '127.0.0.1', resolve)),
  ])
  const appUrl = `http://127.0.0.1:${(app.address() as AddressInfo).port}/`
  const bookUrl = `http://127.0.0.1:${(remote.address() as AddressInfo).port}/book.epub?version=1`
  try {
    await page.goto(appUrl)
    const settingsButton = page.getByRole('button', { name: 'Settings' })
    await settingsButton.click()
    const settings = page.getByRole('dialog', { name: 'Settings' })
    const language = settings.getByLabel('Default translation language')
    await expect(language).toHaveValue('bn')
    await language.selectOption('es')
    expect(await page.evaluate(() => localStorage.getItem('epub-reader-translation-language'))).toBe('es')
    await page.keyboard.press('Escape')
    await expect(settings).not.toBeVisible()
    await expect(settingsButton).toBeFocused()
    await page.reload()
    await settingsButton.click()
    await expect(language).toHaveValue('es')
    await settings.getByRole('button', { name: 'Close settings' }).click()

    const fileTab = page.getByRole('tab', { name: 'Open EPUB' })
    const urlTab = page.getByRole('tab', { name: 'Open from URL' })
    const importCard = page.locator('.import-card')
    for (const width of [1280, 900, 375, 320]) {
      await page.setViewportSize({ width, height: 800 })
      await expect(fileTab).toHaveAttribute('aria-selected', 'true')
      await expect(urlTab).toBeVisible()
      const cardBox = (await importCard.boundingBox())!
      expect(cardBox.x + cardBox.width).toBeLessThanOrEqual(width)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    }
    await page.setViewportSize({ width: 1280, height: 800 })
    await fileTab.focus()
    await page.keyboard.press('ArrowRight')
    await expect(urlTab).toBeFocused()
    await expect(urlTab).toHaveAttribute('aria-selected', 'true')
    await page.getByRole('textbox', { name: 'Open from URL' }).fill(bookUrl)
    await page.locator('.import-url').getByRole('button', { name: 'Open' }).click()
    await expect(page.locator('.book-content')).toContainText('First passage')
    expect(new URL(page.url()).searchParams.get('url')).toBe(bookUrl)
    expect(requests).toBe(1)

    await page.getByRole('button', { name: 'EPUB Reader library' }).click()
    expect(new URL(page.url()).searchParams.has('url')).toBe(false)
    await context.setOffline(true)
    await page.getByRole('button', { name: 'Open Test Book' }).click()
    await expect(page.locator('.book-content')).toContainText('First passage')
    expect(requests).toBe(1)
    await context.setOffline(false)

    const link = new URL(appUrl)
    link.searchParams.set('url', bookUrl)
    await page.goto(link.href)
    await expect(page.locator('.book-content')).toContainText('First passage')
    expect(requests).toBe(2)

    await page.getByRole('button', { name: 'EPUB Reader library' }).click()
    const chooserPromise = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: /Open EPUB/ }).click()
    const chooser = await chooserPromise
    await chooser.setFiles({ name: 'local.epub', mimeType: 'application/epub+zip', buffer: book })
    await expect(page.locator('.book-content')).toContainText('First passage')
    expect(new URL(page.url()).searchParams.has('url')).toBe(false)

    await context.route('https://translate.google.com/**', (route) =>
      route.fulfill({ contentType: 'text/html', body: 'Google Translate test' }),
    )
    await page.locator('.book-content p').first().evaluate((element) => {
      const range = document.createRange()
      range.selectNodeContents(element)
      const selection = window.getSelection()!
      selection.removeAllRanges()
      selection.addRange(range)
    })
    const popupPromise = page.waitForEvent('popup')
    await page.getByRole('button', { name: 'Translate', exact: true }).click()
    const popup = await popupPromise
    await popup.waitForLoadState()
    const translationUrl = new URL(popup.url())
    expect(translationUrl.searchParams.get('text')?.trim()).toBe('First passage')
    expect(translationUrl.searchParams.get('tl')).toBe('es')
    await expect(page.getByRole('dialog', { name: 'Translate' })).toHaveCount(0)
    await popup.close()

    await settingsButton.click()
    await language.selectOption('bn')
    await settings.getByRole('button', { name: 'Close settings' }).click()
    await page.locator('.book-content p').first().evaluate((element) => {
      const range = document.createRange()
      range.selectNodeContents(element)
      const selection = window.getSelection()!
      selection.removeAllRanges()
      selection.addRange(range)
    })
    const banglaPopupPromise = page.waitForEvent('popup')
    await page.getByRole('button', { name: 'Translate', exact: true }).click()
    const banglaPopup = await banglaPopupPromise
    await banglaPopup.waitForLoadState()
    expect(new URL(banglaPopup.url()).searchParams.get('tl')).toBe('bn')
    await banglaPopup.close()

    await page.getByRole('button', { name: 'EPUB Reader library' }).click()
    await urlTab.click()
    await page.getByRole('textbox', { name: 'Open from URL' }).fill(`${bookUrl}&no-cors=1`)
    await page.locator('.import-url').getByRole('button', { name: 'Open' }).click()
    await expect(page.getByRole('alert')).toContainText('CORS')
  } finally {
    await context.setOffline(false)
    await Promise.all([
      new Promise<void>((resolve, reject) => app.close((error) => error ? reject(error) : resolve())),
      new Promise<void>((resolve, reject) => remote.close((error) => error ? reject(error) : resolve())),
    ])
  }
})
