import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Library } from '../src/components/Library'
import type { StoredBook } from '../src/types'

describe('library import control', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  describe('library search and pagination', () => {
    afterEach(() => {
      vi.unstubAllGlobals()
    })

    it('paginates filtered titles and resets to the first page when searching', () => {
      vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
      const container = document.createElement('div')
      document.body.append(container)
      const root = createRoot(container)
      const books: StoredBook[] = Array.from({ length: 50 }, (_, index) => ({
        id: String(index), title: `Book ${String(index + 1).padStart(2, '0')}`,
        author: 'Other author', file: new Blob(), chapter: 0,
      }))
      const props = { books, busy: false, onImport: vi.fn(), onImportUrl: vi.fn(), onError: vi.fn(), onOpen: vi.fn(), onRemove: vi.fn(), onTogglePin: vi.fn() }
      const titles = () => Array.from(container.querySelectorAll('.book-title'), (element) => element.textContent)
      const search = (value: string) => {
        const input = container.querySelector<HTMLInputElement>('input[type="search"]')!
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
        act(() => {
          setter.call(input, value)
          input.dispatchEvent(new Event('input', { bubbles: true }))
        })
      }
      try {
        act(() => root.render(createElement(Library, props)))
        expect(titles()).toHaveLength(24)
        expect(titles()[0]).toBe('Book 01')
        const next = () => Array.from(container.querySelectorAll<HTMLButtonElement>('.library-pagination button'))[1]
        act(() => next().click())
        expect(titles()).toHaveLength(24)
        expect(titles()[0]).toBe('Book 25')
        act(() => next().click())
        expect(titles()).toEqual(['Book 49', 'Book 50'])
        expect(next().disabled).toBe(true)

        search(' bOoK 1 ')
        expect(titles()).toEqual(Array.from({ length: 10 }, (_, index) => `Book ${index + 10}`))
        expect(container.querySelector('.library-pagination')).toBeNull()
        search('other author')
        expect(container.textContent).toContain('No books found')
        search('BOOK')
        expect(titles()).toHaveLength(24)
        expect(titles()[0]).toBe('Book 01')
        act(() => next().click())
        act(() => next().click())
        act(() => root.render(createElement(Library, { ...props, books: books.slice(0, 25) })))
        expect(titles()).toEqual(['Book 25'])
        expect(container.querySelector('.library-pagination')?.textContent).toContain('Page 2 of 2')
        act(() => root.render(createElement(Library, props)))
        expect(titles()[0]).toBe('Book 25')
      } finally {
        act(() => root.unmount())
        container.remove()
      }
    })

    it('changes page size, resets the page, and restores the preference after remounting', () => {
      vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
      const container = document.createElement('div')
      document.body.append(container)
      let root = createRoot(container)
      const books: StoredBook[] = Array.from({ length: 75 }, (_, index) => ({
        id: String(index), title: `Book ${String(index + 1).padStart(2, '0')}`,
        file: new Blob(), chapter: 0,
      }))
      const props = { books, busy: false, onImport: vi.fn(), onImportUrl: vi.fn(), onError: vi.fn(), onOpen: vi.fn(), onRemove: vi.fn(), onTogglePin: vi.fn() }
      const titles = () => Array.from(container.querySelectorAll('.book-title'), (element) => element.textContent)
      const select = () => container.querySelector<HTMLSelectElement>('#library-page-size')!
      const next = () => container.querySelectorAll<HTMLButtonElement>('.library-pagination button')[1]
      try {
        act(() => root.render(createElement(Library, props)))
        expect(select().value).toBe('24')
        expect(Array.from(select().options, (option) => option.value)).toEqual(['12', '18', '24', '30', '36'])
        expect(titles()).toHaveLength(24)
        for (const size of [12, 18, 24, 30, 36]) {
          act(() => next().click())
          act(() => { select().value = String(size); select().dispatchEvent(new Event('change', { bubbles: true })) })
          expect(titles()).toHaveLength(size)
          expect(titles()[0]).toBe('Book 01')
          expect(container.querySelector('.library-pagination')?.textContent).toContain(`Page 1 of ${Math.ceil(75 / size)}`)
          expect(localStorage.getItem('epub-reader-books-per-page')).toBe(String(size))
        }
        act(() => next().click())
        expect(titles()[0]).toBe('Book 37')
        expect(titles()).toHaveLength(36)
        act(() => next().click())
        expect(titles()).toEqual(['Book 73', 'Book 74', 'Book 75'])
        act(() => root.unmount())
        root = createRoot(container)
        act(() => root.render(createElement(Library, props)))
        expect(select().value).toBe('36')
        expect(titles()).toHaveLength(36)
        const search = container.querySelector<HTMLInputElement>('input[type="search"]')!
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
        act(() => { setter.call(search, 'Book 1'); search.dispatchEvent(new Event('input', { bubbles: true })) })
        expect(titles()).toHaveLength(10)
        expect(container.querySelector('.library-pagination')).toBeNull()
      } finally {
        act(() => root.unmount())
        container.remove()
      }
    })

    it('reports invalid or unavailable saved preferences and failed saves', () => {
      vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
      localStorage.setItem('epub-reader-books-per-page', '99')
      const container = document.createElement('div')
      document.body.append(container)
      let root = createRoot(container)
      const onError = vi.fn()
      const props = { books: [], busy: false, onImport: vi.fn(), onImportUrl: vi.fn(), onError, onOpen: vi.fn(), onRemove: vi.fn(), onTogglePin: vi.fn() }
      try {
        act(() => root.render(createElement(Library, props)))
        expect(container.querySelector<HTMLSelectElement>('select')?.value).toBe('24')
        expect(onError).toHaveBeenCalledWith(expect.stringContaining('invalid'))
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Storage unavailable') })
        const select = container.querySelector<HTMLSelectElement>('select')!
        act(() => { select.value = '12'; select.dispatchEvent(new Event('change', { bubbles: true })) })
        expect(select.value).toBe('12')
        expect(onError).toHaveBeenCalledWith('Could not save books-per-page preference: Storage unavailable')
        act(() => root.unmount())
        vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('Storage unavailable') })
        root = createRoot(container)
        act(() => root.render(createElement(Library, props)))
        expect(container.querySelector<HTMLSelectElement>('select')?.value).toBe('24')
        expect(onError).toHaveBeenCalledWith('Could not load books-per-page preference: Storage unavailable')
      } finally {
        act(() => root.unmount())
        container.remove()
      }
    })
  })

  it('opens the file picker and accepts a dropped EPUB through the same control', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const onImport = vi.fn()
    const onError = vi.fn()
    try {
      act(() => root.render(createElement(Library, {
        books: [], busy: false, onImport, onImportUrl: vi.fn(), onError, onOpen: vi.fn(), onRemove: vi.fn(), onTogglePin: vi.fn(),
      })))
      const input = container.querySelector<HTMLInputElement>('input[type="file"]')!
      const picker = vi.spyOn(input, 'click').mockImplementation(() => {})
      const button = container.querySelector<HTMLButtonElement>('.drop-zone')!
      act(() => button.click())
      expect(picker).toHaveBeenCalledOnce()

      const file = new File(['book'], 'sample.epub')
      const drop = new Event('drop', { bubbles: true, cancelable: true })
      Object.defineProperty(drop, 'dataTransfer', { value: { files: { length: 1, item: () => file } } })
      act(() => button.dispatchEvent(drop))
      expect(drop.defaultPrevented).toBe(true)
      expect(onImport).toHaveBeenCalledExactlyOnceWith(file)
      expect(onError).not.toHaveBeenCalled()
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })

  it('prevents dropping files while another operation is busy', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const onImport = vi.fn()
    try {
      act(() => root.render(createElement(Library, {
        books: [], busy: true, onImport, onImportUrl: vi.fn(), onError: vi.fn(), onOpen: vi.fn(), onRemove: vi.fn(), onTogglePin: vi.fn(),
      })))
      const button = container.querySelector<HTMLButtonElement>('.drop-zone')!
      const drop = new Event('drop', { bubbles: true, cancelable: true })
      Object.defineProperty(drop, 'dataTransfer', { value: { files: { length: 1, item: () => new File([], 'book.epub') } } })
      act(() => button.dispatchEvent(drop))
      expect(button.disabled).toBe(true)
      expect(drop.defaultPrevented).toBe(true)
      expect(onImport).not.toHaveBeenCalled()
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })

  it('defaults to file import and offers the URL input through keyboard-accessible tabs', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const onImportUrl = vi.fn()
    try {
      act(() => root.render(createElement(Library, {
        books: [], busy: false, onImport: vi.fn(), onImportUrl, onError: vi.fn(), onOpen: vi.fn(), onRemove: vi.fn(), onTogglePin: vi.fn(),
      })))
      const fileTab = container.querySelector<HTMLButtonElement>('#import-file-tab')!
      const urlTab = container.querySelector<HTMLButtonElement>('#import-url-tab')!
      expect(fileTab.getAttribute('aria-selected')).toBe('true')
      expect(container.querySelector<HTMLElement>('#import-url-panel')!.hidden).toBe(true)
      act(() => { fileTab.focus(); fileTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })) })
      expect(urlTab.getAttribute('aria-selected')).toBe('true')
      expect(document.activeElement).toBe(urlTab)
      expect(container.querySelector<HTMLElement>('#import-file-panel')!.hidden).toBe(true)
      const input = container.querySelector<HTMLInputElement>('#epub-url')!
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      act(() => { setter.call(input, 'https://example.com/book.epub'); input.dispatchEvent(new Event('input', { bubbles: true })) })
      act(() => container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
      expect(onImportUrl).toHaveBeenCalledExactlyOnceWith('https://example.com/book.epub')
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })

  it('orders pinned and recently opened books before filtering and pagination', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const books: StoredBook[] = Array.from({ length: 26 }, (_, index) => ({
      id: String(index), title: `Title ${index}`, file: new Blob(), chapter: 0, lastOpenedAt: index + 1,
    }))
    books[0].pinned = true
    const onTogglePin = vi.fn()
    try {
      act(() => root.render(createElement(Library, {
        books, busy: false, onImport: vi.fn(), onImportUrl: vi.fn(), onError: vi.fn(), onOpen: vi.fn(), onRemove: vi.fn(), onTogglePin,
      })))
      const titles = () => Array.from(container.querySelectorAll('.book-title'), (element) => element.textContent)
      expect(titles()).toHaveLength(24)
      expect(titles().slice(0, 3)).toEqual(['Title 0', 'Title 25', 'Title 24'])
      const pin = container.querySelector<HTMLButtonElement>('[aria-label="Unpin Title 0"]')!
      expect(pin.getAttribute('aria-pressed')).toBe('true')
      act(() => pin.click())
      expect(onTogglePin).toHaveBeenCalledExactlyOnceWith(books[0])
      act(() => container.querySelectorAll<HTMLButtonElement>('.library-pagination button')[1].click())
      expect(titles()).toEqual(['Title 2', 'Title 1'])
    } finally {
      act(() => root.unmount())
      container.remove()
      vi.unstubAllGlobals()
    }
  })
})
