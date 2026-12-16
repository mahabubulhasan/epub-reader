import 'fake-indexeddb/auto'
import { act, createElement, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import App from '../src/App'
import { addBook, removeBook } from '../src/storage'
import type { OpenBook, StoredBook } from '../src/types'

vi.mock('../src/epub', () => ({ inspectBook: vi.fn() }))
import { inspectBook } from '../src/epub'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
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
