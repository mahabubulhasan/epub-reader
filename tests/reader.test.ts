import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Reader } from '../src/components/Reader'
import type { OpenBook, StoredBook } from '../src/types'

const book: OpenBook = {
  title: 'Book',
  sections: [
    { path: 'first.xhtml', content: '<p>First passage</p>' },
    { path: 'second.xhtml', content: '<p>Second passage</p>' },
  ],
  contents: [
    { title: 'First', path: 'first.xhtml', fragment: '', children: [] },
    { title: 'Second', path: 'second.xhtml', fragment: '', children: [] },
  ],
  chapters: [
    { title: 'First', startSection: 0, startFragment: '', endSection: 1, endFragment: '' },
    { title: 'Second', startSection: 1, startFragment: '', endSection: 2, endFragment: '' },
  ],
  resources: new Map(),
  styles: [],
  usesFallback: false,
  warnings: [],
}

describe('chapter navigation', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it.each(['Second', 'Next chapter →'])(
    'scrolls to the top after navigating with %s',
    (label) => {
      vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
      const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
      const onChapter = vi.fn()
      const container = document.createElement('div')
      document.body.append(container)
      const root = createRoot(container)
      const stored: StoredBook = { id: 'book', title: 'Book', file: new Blob(), chapter: 0 }
      const render = (chapter: number) => root.render(createElement(Reader, {
        book, stored: { ...stored, chapter }, busy: false,
        onLibrary: vi.fn(), onChapter, onBookmark: vi.fn(),
      }))
      act(() => render(0))
      const button = [...container.querySelectorAll('button')].find((item) => item.textContent === label)
      expect(button).toBeDefined()
      act(() => button!.click())
      expect(scroll).not.toHaveBeenCalled()
      act(() => render(1))
      expect(scroll).toHaveBeenCalledExactlyOnceWith({ top: 0, behavior: 'instant' })
      expect(container.textContent).toContain('Second passage')
      act(() => root.unmount())
      container.remove()
    },
  )

  it('scrolls to the top when selecting the current chapter', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const stored: StoredBook = { id: 'book', title: 'Book', file: new Blob(), chapter: 0 }
    act(() => root.render(createElement(Reader, {
      book, stored, busy: false, onLibrary: vi.fn(), onChapter: vi.fn(), onBookmark: vi.fn(),
    })))
    const button = [...container.querySelectorAll('button')].find((item) => item.textContent === 'First')
    expect(button).toBeDefined()
    act(() => button!.click())
    expect(scroll).toHaveBeenCalledExactlyOnceWith({ top: 0, behavior: 'instant' })
    act(() => root.unmount())
    container.remove()
  })

  it.each(['Part', 'Go to bookmark'])(
    'preserves the target location when navigating with %s',
    (label) => {
      vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
      const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
      const scrollIntoView = vi.fn()
      const original = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView')
      Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: scrollIntoView })
      const targetBook: OpenBook = {
        ...book,
        sections: [book.sections[0]!, { path: 'second.xhtml', content: '<p id="part">Second passage</p>' }],
        contents: [book.contents[0]!, {
          ...book.contents[1]!,
          children: [{ title: 'Part', path: 'second.xhtml', fragment: 'part', children: [] }],
        }],
      }
      const stored: StoredBook = {
        id: 'book', title: 'Book', file: new Blob(), chapter: 0,
        bookmark: { chapter: 1, selected: 'Second passage', before: '', after: '' },
      }
      const container = document.createElement('div')
      document.body.append(container)
      const root = createRoot(container)
      const render = (chapter: number) => root.render(createElement(Reader, {
        book: targetBook, stored: { ...stored, chapter }, busy: false,
        onLibrary: vi.fn(), onChapter: vi.fn(), onBookmark: vi.fn(),
      }))
      try {
        act(() => render(0))
        const button = [...container.querySelectorAll('button')].find((item) => item.textContent === label)
        expect(button).toBeDefined()
        act(() => button!.click())
        act(() => render(1))
        expect(scroll).not.toHaveBeenCalled()
        expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith({
          block: label === 'Part' ? 'start' : 'center',
        })
      } finally {
        act(() => root.unmount())
        container.remove()
        if (original) Object.defineProperty(Element.prototype, 'scrollIntoView', original)
        else Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
      }
    },
  )

  it.each(['Second', 'Next chapter →', 'Go to bookmark'])(
    'opens the chapter from %s without a confirmation',
    (label) => {
      vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
      const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
      const onChapter = vi.fn()
      const stored: StoredBook = {
        id: 'book', title: 'Book', file: new Blob(), chapter: 0,
        bookmark: { chapter: 1, selected: 'Second passage', before: '', after: '' },
      }
      const container = document.createElement('div')
      document.body.append(container)
      const root = createRoot(container)
      act(() => root.render(createElement(Reader, {
        book, stored, busy: false, onLibrary: vi.fn(), onChapter, onBookmark: vi.fn(),
      })))

      const button = [...container.querySelectorAll('button')].find((item) => item.textContent === label)
      expect(button).toBeDefined()
      act(() => button!.click())
      expect(confirm).not.toHaveBeenCalled()
      expect(onChapter).toHaveBeenCalledExactlyOnceWith(1)

      act(() => root.unmount())
      container.remove()
    },
  )

  it('omits the reader tips and filtered-style notices while retaining the chapter', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const stored: StoredBook = { id: 'book', title: 'Book', file: new Blob(), chapter: 0 }

    act(() => root.render(createElement(Reader, {
      book: { ...book, styles: ['@import "https://example.invalid/style.css";'] },
      stored, busy: false, onLibrary: vi.fn(), onChapter: vi.fn(), onBookmark: vi.fn(),
    })))
    expect(container.textContent).toContain('First passage')
    expect(container.textContent).not.toContain('Using Edge Read Aloud')
    expect(container.textContent).not.toContain('Some book styles were removed')
    expect(container.textContent).not.toContain('Unsafe external resources are blocked')
    expect(warning).toHaveBeenCalled()

    act(() => root.unmount())
    container.remove()
  })
})
