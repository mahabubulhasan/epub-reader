import 'fake-indexeddb/auto'
import { act, createElement, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import App from '../src/App'
import { addBook, getBook, removeBook } from '../src/storage'
import type { OpenBook, StoredBook } from '../src/types'

vi.mock('../src/epub', () => ({ inspectBook: vi.fn() }))
import { inspectBook } from '../src/epub'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', window.location.pathname)
})

it('opens a URL link once, saves it, and reopens it offline from the library', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const source = 'https://example.com/book.epub?token=abc&version=2'
  const address = new URL(window.location.href)
  address.searchParams.set('url', source)
  window.history.replaceState(null, '', address)
  const fetchMock = vi.fn().mockResolvedValue(new Response('epub'))
  vi.stubGlobal('fetch', fetchMock)
  const stored: StoredBook = { id: 'remote-resume', title: 'Remote Book', file: new Blob(['epub']), chapter: 0 }
  const model: OpenBook = {
    title: stored.title, sections: [{ path: 'a', content: '<p>Text</p>' }], contents: [],
    chapters: [{ title: 'First', startSection: 0, startFragment: '', endSection: 1, endFragment: '' }],
    resources: new Map(), styles: [], usesFallback: false, warnings: [],
  }
  vi.mocked(inspectBook).mockResolvedValue({ id: stored.id, stored, model })
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const settle = () => new Promise((resolve) => setTimeout(resolve, 50))
  try {
    act(() => root.render(createElement(StrictMode, null, createElement(App))))
    await act(settle)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(await getBook(stored.id)).toMatchObject({ sourceUrl: source })
    expect(container.querySelector('.book-content')?.textContent).toContain('Text')
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="EPUB Reader library"]')!.click())
    expect(new URL(window.location.href).searchParams.has('url')).toBe(false)
    await act(async () => { container.querySelector<HTMLButtonElement>('[aria-label="Open Remote Book"]')!.click(); await settle() })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(new URL(window.location.href).searchParams.get('url')).toBe(source)
  } finally {
    act(() => root.unmount())
    container.remove()
    await removeBook(stored.id)
  }
})

it('reopens the last chapter and scrolled position after returning to the library', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const frames = new Map<number, FrameRequestCallback>()
  let nextFrame = 0
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    const id = ++nextFrame
    frames.set(id, callback)
    return id
  })

  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => { frames.delete(id) })
  const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  const stored: StoredBook = { id: 'resume', title: 'Resume Book', file: new Blob(['book']), chapter: 0 }
  const book: OpenBook = {
    title: stored.title,
    sections: [{ path: 'a', content: '<p>First</p>' }, { path: 'b', content: '<p>Second</p>' }],
    contents: [
      { title: 'First', path: 'a', fragment: '', children: [] },
      { title: 'Second', path: 'b', fragment: '', children: [] },
    ],
    chapters: [
      { title: 'First', startSection: 0, startFragment: '', endSection: 1, endFragment: '' },
      { title: 'Second', startSection: 1, startFragment: '', endSection: 2, endFragment: '' },
    ],
    resources: new Map(), styles: [], usesFallback: false, warnings: [],
  }
  vi.mocked(inspectBook).mockResolvedValue({ id: stored.id, stored, model: book })
  await addBook(stored)
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const settle = () => new Promise((resolve) => setTimeout(resolve, 40))
  const click = (label: string) => {
    const button = [...container.querySelectorAll('button')].find((item) =>
      item.textContent?.trim() === label || item.getAttribute('aria-label') === label,
    )
    expect(button, label).toBeDefined()
    button!.click()
  }
  try {
    act(() => root.render(createElement(StrictMode, null, createElement(App))))
    await act(settle)
    await act(async () => { click('Open Resume Book'); await settle() })
    await act(async () => { click('Second'); await settle() })
    expect(container.querySelector('article')?.textContent).toBe('Second')
    vi.stubGlobal('scrollY', 615)
    act(() => window.dispatchEvent(new Event('scroll')))
    await act(async () => { click('← Library'); await settle() })
    await act(async () => { click('Open Resume Book'); await settle() })
    expect(container.querySelector('article')?.textContent).toBe('Second')
    expect(frames.size).toBe(1)
    act(() => [...frames.values()][0]!(0))
    expect(scroll).toHaveBeenLastCalledWith({ top: 615, behavior: 'instant' })
  } finally {
    act(() => root.unmount())
    container.remove()
    await removeBook(stored.id)
  }
})

it('updates the bookmark count and list immediately after saving and removing a passage', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const stored: StoredBook = { id: 'bookmark-count', title: 'Bookmark Book', file: new Blob(['book']), chapter: 0 }
  const book: OpenBook = {
    title: stored.title,
    sections: [{ path: 'a', content: '<p>Selected passage</p>' }],
    contents: [{ title: 'First', path: 'a', fragment: '', children: [] }],
    chapters: [{ title: 'First', startSection: 0, startFragment: '', endSection: 1, endFragment: '' }],
    resources: new Map(), styles: [], usesFallback: false, warnings: [],
  }
  vi.mocked(inspectBook).mockResolvedValue({ id: stored.id, stored, model: book })
  await addBook(stored)
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const settle = () => new Promise((resolve) => setTimeout(resolve, 40))
  try {
    act(() => root.render(createElement(StrictMode, null, createElement(App))))
    await act(settle)
    await act(async () => { container.querySelector<HTMLButtonElement>('[aria-label="Open Bookmark Book"]')!.click(); await settle() })
    expect(container.querySelector('summary')?.textContent).toBe('Bookmarks (0)')
    const summary = container.querySelector('summary')!
    // Simulate browser features replacing text nodes without changing their visible text.
    summary.textContent = summary.textContent
    const range = document.createRange()
    range.selectNodeContents(container.querySelector('.book-content p')!)
    window.getSelection()!.removeAllRanges()
    window.getSelection()!.addRange(range)
    await act(async () => { container.querySelector<HTMLButtonElement>('.bookmark-button')!.click(); await settle() })
    expect((await getBook(stored.id))?.bookmarks).toHaveLength(1)
    expect(container.querySelector('summary')?.textContent).toBe('Bookmarks (1)')
    expect(container.querySelector('.bookmarks')?.textContent).toContain('Selected passage')
    await act(async () => { container.querySelector<HTMLButtonElement>('[aria-label="Remove bookmark 1"]')!.click(); await settle() })
    expect(container.querySelector('summary')?.textContent).toBe('Bookmarks (0)')
    expect((await getBook(stored.id))?.bookmarks).toHaveLength(0)
  } finally {
    window.getSelection()!.removeAllRanges()
    act(() => root.unmount())
    container.remove()
    await removeBook(stored.id)
  }
})

it('persists pinning and updates order only after successful opens and reimports', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  let now = 100
  vi.spyOn(Date, 'now').mockImplementation(() => now)
  const older: StoredBook = { id: 'order-older', title: 'Older', file: new Blob(['older']), chapter: 0, lastOpenedAt: 1 }
  const newer: StoredBook = { id: 'order-newer', title: 'Newer', file: new Blob(['newer']), chapter: 0, lastOpenedAt: 2 }
  const model: OpenBook = {
    title: 'Book', sections: [{ path: 'a', content: '<p>Text</p>' }], contents: [],
    chapters: [{ title: 'First', startSection: 0, startFragment: '', endSection: 1, endFragment: '' }],
    resources: new Map(), styles: [], usesFallback: false, warnings: [],
  }
  await addBook(older)
  await addBook(newer)
  const container = document.createElement('div')
  document.body.append(container)
  let root = createRoot(container)
  const settle = () => new Promise((resolve) => setTimeout(resolve, 40))
  const titles = () => Array.from(container.querySelectorAll('.book-title'), (element) => element.textContent)
  const click = async (label: string) => {
    await act(async () => {
      container.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!.click()
      await settle()
    })
  }
  try {
    act(() => root.render(createElement(App)))
    await act(settle)
    expect(titles()).toEqual(['Newer', 'Older'])
    vi.mocked(inspectBook).mockResolvedValue({ id: older.id, stored: older, model })
    await click('Open Older')
    expect((await getBook(older.id))?.lastOpenedAt).toBe(100)
    await click('EPUB Reader library')
    expect(titles()).toEqual(['Older', 'Newer'])
    await click('Pin Newer')
    expect(titles()).toEqual(['Newer', 'Older'])
    expect((await getBook(newer.id))?.pinned).toBe(true)

    act(() => root.unmount())
    root = createRoot(container)
    act(() => root.render(createElement(App)))
    await act(settle)
    expect(titles()).toEqual(['Newer', 'Older'])
    expect(container.querySelector('[aria-label="Unpin Newer"]')?.getAttribute('aria-pressed')).toBe('true')

    now = 200
    vi.mocked(inspectBook).mockRejectedValueOnce(new Error('Invalid EPUB'))
    await click('Open Older')
    expect((await getBook(older.id))?.lastOpenedAt).toBe(100)
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Invalid EPUB')

    vi.mocked(inspectBook).mockResolvedValue({ id: newer.id, stored: newer, model })
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!
    const file = new File(['newer'], 'newer.epub')
    Object.defineProperty(input, 'files', { configurable: true, value: { length: 1, item: () => file } })
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); await settle() })
    expect(await getBook(newer.id)).toMatchObject({ pinned: true, lastOpenedAt: 200 })
    await click('EPUB Reader library')
    await click('Unpin Newer')
    expect(await getBook(newer.id)).toMatchObject({ pinned: false, lastOpenedAt: 200 })
  } finally {
    act(() => root.unmount())
    container.remove()
    await removeBook(older.id)
    await removeBook(newer.id)
  }
})
