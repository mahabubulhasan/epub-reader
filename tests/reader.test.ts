import { act, createElement, StrictMode } from 'react'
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

  it('opens the selected chapter text in Google Translate', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      act(() => root.render(createElement(Reader, { translationLanguage: 'bn',
        book, stored: { id: 'book', title: 'Book', file: new Blob(), chapter: 0 }, busy: false, darkMode: false,
        onLibrary: vi.fn(), onChapter: vi.fn(), onBookmark: vi.fn(), onRemoveBookmark: vi.fn(), onPosition: vi.fn(),
      })))
      const translate = container.querySelector<HTMLButtonElement>('[aria-label="Translate"]')!
      act(() => translate.click())
      expect(container.textContent).toContain('Select a passage entirely within the chapter')
      expect(open).not.toHaveBeenCalled()

      const longText = document.createTextNode('x'.repeat(5001))
      container.querySelector('.book-content')!.append(longText)
      const longRange = document.createRange()
      longRange.selectNodeContents(longText)
      window.getSelection()!.removeAllRanges()
      window.getSelection()!.addRange(longRange)
      act(() => translate.click())
      expect(container.textContent).toContain('Select at most 5,000 characters')
      expect(open).not.toHaveBeenCalled()
      longText.remove()

      const text = container.querySelector('.book-content p')!.firstChild!
      const range = document.createRange()
      range.selectNodeContents(text)
      const selection = window.getSelection()!
      selection.removeAllRanges()
      selection.addRange(range)
      act(() => translate.click())
      const url = new URL(open.mock.calls[0]![0] as string)
      expect(url.origin).toBe('https://translate.google.com')
      expect(Object.fromEntries(url.searchParams)).toEqual({ sl: 'auto', tl: 'bn', text: 'First passage', op: 'translate' })
      expect(open).toHaveBeenCalledExactlyOnceWith(url.href, '_blank', 'noopener,noreferrer')
      expect(container.querySelector('dialog')).toBeNull()

      const outside = document.createElement('p')
      outside.textContent = 'Outside the chapter'
      container.append(outside)
      range.selectNodeContents(outside)
      selection.removeAllRanges()
      selection.addRange(range)
      act(() => translate.click())
      expect(open).toHaveBeenCalledOnce()
      outside.remove()
      selection.removeAllRanges()
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })

  it('updates the browser title for each chapter and restores it when leaving the reader', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    const originalTitle = document.title
    document.title = 'EPUB Reader'
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const stored: StoredBook = { id: 'book', title: 'Book', file: new Blob(), chapter: 0 }
    const render = (chapter: number) => root.render(createElement(StrictMode, null, createElement(Reader, { translationLanguage: 'bn',
      book, stored: { ...stored, chapter }, busy: false, darkMode: false,
      onLibrary: vi.fn(), onChapter: vi.fn(), onBookmark: vi.fn(), onRemoveBookmark: vi.fn(), onPosition: vi.fn(),
    })))
    try {
      act(() => render(0))
      expect(document.title).toBe('First - Book - EPUB Reader')
      act(() => render(1))
      expect(document.title).toBe('Second - Book - EPUB Reader')
      act(() => render(10))
      expect(document.title).toBe('EPUB Reader')
      act(() => render(0))
      act(() => root.render(null))
      expect(document.title).toBe('EPUB Reader')
    } finally {
      act(() => root.unmount())
      document.title = originalTitle
      container.remove()
    }
  })

  it('expands the active chapter, allows manual expansion, and resets when the active chapter changes', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const tocBook: OpenBook = {
      ...book,
      contents: [
        { ...book.contents[0]!, children: [{ title: 'First section', path: 'first.xhtml', fragment: '', children: [] }] },
        { ...book.contents[1]!, children: [{ title: 'Second section', path: 'second.xhtml', fragment: '', children: [] }] },
      ],
    }
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const render = (chapter: number) => root.render(createElement(Reader, { translationLanguage: 'bn',
      book: tocBook, stored: { id: 'book', title: 'Book', file: new Blob(), chapter }, busy: false, darkMode: false,
      onLibrary: vi.fn(), onChapter: vi.fn(), onBookmark: vi.fn(), onRemoveBookmark: vi.fn(), onPosition: vi.fn(),
    }))
    const toggle = (chapter: number) => container.querySelector<HTMLButtonElement>(
      `[aria-controls="contents-chapter-${chapter}-subheadings"]`,
    )!
    try {
      act(() => render(0))
      expect(toggle(0).getAttribute('aria-expanded')).toBe('true')
      expect(toggle(1).getAttribute('aria-expanded')).toBe('false')
      expect(container.textContent).toContain('First section')
      expect(container.textContent).not.toContain('Second section')

      act(() => toggle(1).click())
      expect(toggle(0).getAttribute('aria-expanded')).toBe('true')
      expect(toggle(1).getAttribute('aria-expanded')).toBe('true')
      act(() => toggle(0).click())
      expect(toggle(0).getAttribute('aria-expanded')).toBe('false')
      expect(toggle(1).getAttribute('aria-expanded')).toBe('true')

      const expandAll = container.querySelector<HTMLButtonElement>('[aria-label="Expand all chapters"]')!
      const collapseAll = container.querySelector<HTMLButtonElement>('[aria-label="Collapse all chapters"]')!
      act(() => expandAll.click())
      expect(toggle(0).getAttribute('aria-expanded')).toBe('true')
      expect(toggle(1).getAttribute('aria-expanded')).toBe('true')
      act(() => collapseAll.click())
      expect(toggle(0).getAttribute('aria-expanded')).toBe('false')
      expect(toggle(1).getAttribute('aria-expanded')).toBe('false')

      act(() => render(1))
      expect(toggle(0).getAttribute('aria-expanded')).toBe('false')
      expect(toggle(1).getAttribute('aria-expanded')).toBe('true')
      act(() => toggle(1).click())
      expect(toggle(1).getAttribute('aria-expanded')).toBe('false')
      act(() => render(0))
      expect(toggle(0).getAttribute('aria-expanded')).toBe('true')
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })

  it('restores the saved position instead of an older bookmark', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    let frame: FrameRequestCallback | undefined
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => { frame = callback; return 1 })
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const stored: StoredBook = {
      id: 'book', title: 'Book', file: new Blob(), chapter: 0, scrollY: 420,
      bookmarks: [{ id: 'old', chapter: 0, selected: 'First passage', before: '', after: '' }],
    }
    const onPosition = vi.fn()
    act(() => root.render(createElement(Reader, { translationLanguage: 'bn',
      book, stored, busy: false, darkMode: false, onLibrary: vi.fn(), onChapter: vi.fn(),
      onBookmark: vi.fn(), onRemoveBookmark: vi.fn(), onPosition,
    })))
    act(() => window.dispatchEvent(new Event('scroll')))
    expect(onPosition).not.toHaveBeenCalled()
    expect(frame).toBeDefined()
    act(() => frame!(0))
    expect(scroll).toHaveBeenCalledExactlyOnceWith({ top: 420, behavior: 'instant' })
    expect(container.textContent).not.toContain('Your saved passage is selected')
    act(() => root.unmount())
    container.remove()
  })

  it('saves the latest scroll position and flushes it when leaving the reader', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.useFakeTimers()
    const onPosition = vi.fn()
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const stored: StoredBook = { id: 'book', title: 'Book', file: new Blob(), chapter: 1 }
    try {
      act(() => root.render(createElement(Reader, { translationLanguage: 'bn',
        book, stored, busy: false, darkMode: false, onLibrary: vi.fn(), onChapter: vi.fn(),
        onBookmark: vi.fn(), onRemoveBookmark: vi.fn(), onPosition,
      })))
      vi.stubGlobal('scrollY', 120)
      act(() => window.dispatchEvent(new Event('scroll')))
      vi.stubGlobal('scrollY', 250)
      act(() => window.dispatchEvent(new Event('scroll')))
      act(() => vi.advanceTimersByTime(250))
      expect(onPosition).toHaveBeenCalledExactlyOnceWith('book', 1, 250)
      vi.stubGlobal('scrollY', 380)
      act(() => window.dispatchEvent(new Event('scroll')))
      act(() => root.unmount())
      expect(onPosition).toHaveBeenLastCalledWith('book', 1, 380)
    } finally {
      vi.useRealTimers()
      container.remove()
    }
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
      const render = (chapter: number) => root.render(createElement(Reader, { translationLanguage: 'bn',
        book, stored: { ...stored, chapter }, busy: false, darkMode: false,
        onLibrary: vi.fn(), onChapter, onBookmark: vi.fn(), onRemoveBookmark: vi.fn(), onPosition: vi.fn(),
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
    act(() => root.render(createElement(Reader, { translationLanguage: 'bn',
      book, stored, busy: false, darkMode: false, onLibrary: vi.fn(), onChapter: vi.fn(), onBookmark: vi.fn(), onRemoveBookmark: vi.fn(), onPosition: vi.fn(),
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
        bookmarks: [{ id: 'mark', chapter: 1, selected: 'Second passage', before: '', after: '' }],
      }
      const container = document.createElement('div')
      document.body.append(container)
      const root = createRoot(container)
      const render = (chapter: number) => root.render(createElement(Reader, { translationLanguage: 'bn',
        book: targetBook, stored: { ...stored, chapter }, busy: false, darkMode: false,
        onLibrary: vi.fn(), onChapter: vi.fn(), onBookmark: vi.fn(), onRemoveBookmark: vi.fn(), onPosition: vi.fn(),
      }))
      try {
        act(() => render(0))
        if (label === 'Part') {
          const disclosure = container.querySelector<HTMLButtonElement>('[aria-controls="contents-chapter-1-subheadings"]')
          expect(disclosure).toBeDefined()
          act(() => disclosure!.click())
        }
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
        bookmarks: [{ id: 'mark', chapter: 1, selected: 'Second passage', before: '', after: '' }],
      }
      const container = document.createElement('div')
      document.body.append(container)
      const root = createRoot(container)
      act(() => root.render(createElement(Reader, { translationLanguage: 'bn',
        book, stored, busy: false, darkMode: false, onLibrary: vi.fn(), onChapter, onBookmark: vi.fn(), onRemoveBookmark: vi.fn(), onPosition: vi.fn(),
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

    act(() => root.render(createElement(Reader, { translationLanguage: 'bn',
      book: { ...book, styles: ['@import "https://example.invalid/style.css";'] },
      stored, busy: false, darkMode: false, onLibrary: vi.fn(), onChapter: vi.fn(), onBookmark: vi.fn(), onRemoveBookmark: vi.fn(), onPosition: vi.fn(),
    })))
    expect(container.textContent).toContain('First passage')
    expect(container.textContent).not.toContain('Using Edge Read Aloud')
    expect(container.textContent).not.toContain('Some book styles were removed')
    expect(container.textContent).not.toContain('Unsafe external resources are blocked')
    expect(warning).toHaveBeenCalled()

    act(() => root.unmount())
    container.remove()
  })

  it('switches book colors with the theme without replacing the chapter content', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const styledBook = { ...book, styles: ['p { color: black; background-color: white; font-style: italic; }'] }
    const stored: StoredBook = { id: 'book', title: 'Book', file: new Blob(), chapter: 0 }
    const render = (darkMode: boolean) => root.render(createElement(Reader, { translationLanguage: 'bn',
      book: styledBook, stored, busy: false, darkMode, onLibrary: vi.fn(), onChapter: vi.fn(),
      onBookmark: vi.fn(), onRemoveBookmark: vi.fn(), onPosition: vi.fn(),
    }))
    try {
      act(() => render(false))
      const paragraph = container.querySelector('.book-content p')
      expect(container.querySelector('.reading-body style')?.textContent).toContain('color: black')
      act(() => render(true))
      const dark = container.querySelector('.reading-body style')?.textContent
      expect(dark).not.toContain('color:')
      expect(dark).toContain('font-style: italic')
      expect(container.querySelector('.book-content p')).toBe(paragraph)
      act(() => render(false))
      expect(container.querySelector('.reading-body style')?.textContent).toContain('color: black')
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })

  it('shows individual bookmarks and removes the selected one', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const remove = vi.fn().mockResolvedValue(undefined)
    const onChapter = vi.fn()
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const stored: StoredBook = {
      id: 'book', title: 'Book', file: new Blob(), chapter: 0,
      bookmarks: [
        { id: 'first', chapter: 0, selected: 'First passage', before: '', after: '' },
        { id: 'second', chapter: 1, selected: 'Second passage', before: '', after: '' },
      ],
    }
    const render = (value: StoredBook) => root.render(createElement(Reader, { translationLanguage: 'bn',
      book, stored: value, busy: false, darkMode: false, onLibrary: vi.fn(), onChapter,
      onBookmark: vi.fn(), onRemoveBookmark: remove, onPosition: vi.fn(),
    }))
    act(() => render(stored))
    expect(container.querySelector('summary')?.textContent).toBe('Bookmarks (2)')
    expect(container.querySelector('.bookmarks')?.textContent).toContain('First passage')
    expect(container.querySelector('.bookmarks')?.textContent).toContain('Second passage')
    const go = container.querySelector<HTMLButtonElement>('[aria-label="Go to bookmark 2"]')!
    act(() => go.click())
    expect(onChapter).toHaveBeenCalledExactlyOnceWith(1)
    const button = container.querySelector<HTMLButtonElement>('[aria-label="Remove bookmark 1"]')!
    await act(async () => button.click())
    expect(remove).toHaveBeenCalledExactlyOnceWith('first')
    act(() => render({ ...stored, bookmarks: [stored.bookmarks![1]!] }))
    expect(container.querySelector('summary')?.textContent).toBe('Bookmarks (1)')
    expect(container.querySelector('.bookmarks')?.textContent).not.toContain('First passage')
    expect(container.querySelector('.bookmarks')?.textContent).toContain('Second passage')
    act(() => root.unmount())
    container.remove()
  })

  it('copies and downloads all bookmarks as the same escaped Markdown and reports clipboard errors', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const createObjectURL = vi.fn().mockReturnValue('blob:bookmarks')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL })
    const clickLink = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const exportBook: OpenBook = {
      ...book, title: 'Book [notes]',
      chapters: [book.chapters[0]!, { ...book.chapters[1]!, title: 'Second *part*' }],
    }
    const stored: StoredBook = {
      id: 'book', title: 'Book', file: new Blob(), chapter: 0,
      bookmarks: [
        { id: 'first', chapter: 1, selected: 'Hello *world*\n  <tag>\n\n# line', before: '', after: '' },
        { id: 'second', chapter: 9, selected: 'Another passage.', before: '', after: '' },
      ],
    }
    const render = (value: StoredBook) => root.render(createElement(Reader, { translationLanguage: 'bn',
      book: exportBook, stored: value, busy: false, darkMode: false, onLibrary: vi.fn(), onChapter: vi.fn(),
      onBookmark: vi.fn(), onRemoveBookmark: vi.fn(), onPosition: vi.fn(),
    }))
    try {
      act(() => render({ ...stored, bookmarks: [] }))
      expect(container.querySelector<HTMLButtonElement>('[aria-label="Copy bookmarks as Markdown"]')!.disabled).toBe(true)
      expect(container.querySelector<HTMLButtonElement>('[aria-label="Download bookmarks as Markdown"]')!.disabled).toBe(true)
      act(() => render(stored))
      await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Copy bookmarks as Markdown"]')!.click())
      const expected = '# Book \\[notes\\]\n\n## Second \\*part\\*\n\n> Hello \\*world\\*\n> &#32;&#32;&lt;tag&gt;\n> \n> \\# line\n\n## Chapter 10\n\n> Another passage\\.\n'
      expect(writeText).toHaveBeenCalledExactlyOnceWith(expected)
      vi.useFakeTimers()
      act(() => container.querySelector<HTMLButtonElement>('[aria-label="Download bookmarks as Markdown"]')!.click())
      const blob: Blob = createObjectURL.mock.calls[0]![0]
      act(() => vi.advanceTimersByTime(1000))
      expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:bookmarks')
      vi.useRealTimers()
      const downloaded = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(reader.error)
        reader.readAsText(blob)
      })
      expect(downloaded).toBe(expected)
      expect(blob.type).toBe('text/markdown;charset=utf-8')
      expect(clickLink.mock.contexts[0]?.download).toBe('Book [notes]-bookmarks.md')
      writeText.mockRejectedValueOnce(new Error('Permission denied'))
      await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Copy bookmarks as Markdown"]')!.click())
      expect(container.querySelector('.floating-notice')?.textContent).toContain('Could not copy bookmarks: Permission denied')
    } finally {
      act(() => root.unmount())
      vi.useRealTimers()
      container.remove()
    }
  })

  it('saves the selected passage with the floating Bookmark button and reports missing selection', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const onBookmark = vi.fn().mockResolvedValue(undefined)
    const stored: StoredBook = { id: 'book', title: 'Book', file: new Blob(), chapter: 0 }
    try {
      act(() => root.render(createElement(Reader, { translationLanguage: 'bn',
        book, stored, busy: false, darkMode: false, onLibrary: vi.fn(), onChapter: vi.fn(),
        onBookmark, onRemoveBookmark: vi.fn(), onPosition: vi.fn(),
      })))
      const button = container.querySelector<HTMLButtonElement>('[aria-label="Bookmark"]')!
      expect(button.textContent).toBe('Bookmark')
      expect(button.getAttribute('aria-label')).toBe('Bookmark')
      expect(button.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
      window.getSelection()!.removeAllRanges()
      await act(async () => button.click())
      expect(container.querySelector('.floating-bookmark [role="status"]')?.textContent).toContain('Select a passage')
      act(() => container.querySelector<HTMLButtonElement>('[aria-label="Dismiss message"]')!.click())
      expect(container.querySelector('.floating-bookmark [role="status"]')).toBeNull()
      expect(container.querySelector('.bookmark-button')).not.toBeNull()
      const paragraph = container.querySelector('.book-content p')!
      const range = document.createRange()
      range.selectNodeContents(paragraph)
      window.getSelection()!.addRange(range)
      await act(async () => button.click())
      expect(onBookmark).toHaveBeenCalledWith(expect.objectContaining({ chapter: 0, selected: 'First passage' }))
      expect(container.querySelector('.floating-bookmark [role="status"]')?.textContent).toContain('Passage marked')
      act(() => container.querySelector<HTMLButtonElement>('[aria-label="Dismiss message"]')!.click())
      expect(container.querySelector('.floating-bookmark [role="status"]')).toBeNull()
    } finally {
      window.getSelection()!.removeAllRanges()
      act(() => root.unmount())
      container.remove()
    }
  })

  it('fades and hides bookmark confirmation, restarting the timer for another save without hiding errors', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.useFakeTimers()
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const onBookmark = vi.fn().mockResolvedValue(undefined)
    const stored: StoredBook = { id: 'book', title: 'Book', file: new Blob(), chapter: 0 }
    try {
      act(() => root.render(createElement(Reader, { translationLanguage: 'bn',
        book, stored, busy: false, darkMode: false, onLibrary: vi.fn(), onChapter: vi.fn(),
        onBookmark, onRemoveBookmark: vi.fn(), onPosition: vi.fn(),
      })))
      const range = document.createRange()
      range.selectNodeContents(container.querySelector('.book-content p')!)
      window.getSelection()!.removeAllRanges()
      window.getSelection()!.addRange(range)
      const button = container.querySelector<HTMLButtonElement>('[aria-label="Bookmark"]')!
      await act(async () => button.click())
      act(() => vi.advanceTimersByTime(2800))
      await act(async () => button.click())
      act(() => vi.advanceTimersByTime(300))
      expect(container.querySelector('.floating-notice')?.classList.contains('is-fading')).toBe(false)
      act(() => vi.advanceTimersByTime(2700))
      expect(container.querySelector('.floating-notice')?.classList.contains('is-fading')).toBe(true)
      act(() => vi.advanceTimersByTime(400))
      expect(container.querySelector('.floating-notice')).toBeNull()

      await act(async () => button.click())
      act(() => vi.advanceTimersByTime(3100))
      onBookmark.mockRejectedValueOnce(new Error('Storage unavailable'))
      await act(async () => button.click())
      act(() => vi.advanceTimersByTime(4000))
      expect(container.querySelector('.floating-notice')?.textContent).toContain('Storage unavailable')
      expect(container.querySelector('.floating-notice')?.classList.contains('is-fading')).toBe(false)
    } finally {
      window.getSelection()!.removeAllRanges()
      act(() => root.unmount())
      vi.useRealTimers()
      container.remove()
    }
  })

  it('reports a bookmark removal failure without hiding the bookmark', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const stored: StoredBook = {
      id: 'book', title: 'Book', file: new Blob(), chapter: 0,
      bookmarks: [{ id: 'mark', chapter: 1, selected: 'Second passage', before: '', after: '' }],
    }
    act(() => root.render(createElement(Reader, { translationLanguage: 'bn',
      book, stored, busy: false, darkMode: false, onLibrary: vi.fn(), onChapter: vi.fn(),
      onBookmark: vi.fn(), onRemoveBookmark: vi.fn().mockRejectedValue(new Error('Storage unavailable')), onPosition: vi.fn(),
    })))
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Remove bookmark 1"]')!.click())
    expect(container.textContent).toContain('Could not remove bookmark: Storage unavailable')
    expect(container.querySelector('.bookmarks')?.textContent).toContain('Second passage')
    act(() => root.unmount())
    container.remove()
  })
})
