import { describe, expect, it, vi } from 'vitest'
import { filterStyles, findBookFragment, renderChapter } from '../src/content'
import type { OpenBook } from '../src/types'

describe('chapter rendering', () => {
  it('scopes safe styles and removes unsafe URLs and imports', () => {
    const result = filterStyles(['@import "https://example.invalid/x"; body { color: red; background: url(https://example.invalid/x); } p { font-size: 120%; color: u\\72l(https://example.invalid); }'])
    expect(result.css).not.toContain('example.invalid')
    expect(result.css).toContain('.book-content :is(body)')
    expect(result.css).toContain('font-size: 120%')
    expect(result.dropped).toBe(true)
  })

  it('omits book text and background colors in dark mode without removing other formatting', () => {
    const styles = ['p { color: black !important; background-color: white; font-weight: bold; }']
    expect(filterStyles(styles).css).toContain('color: black !important')
    const dark = filterStyles(styles, true)
    expect(dark.css).not.toContain('color:')
    expect(dark.css).toContain('font-weight: bold')
    expect(dark.dropped).toBe(false)
  })

  it('keeps prose while removing unsafe markup and optionally skips visual content', () => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:safe'), revokeObjectURL: vi.fn() }))
    const book: OpenBook = {
      title: 'Book', sections: [{
        path: 'chapter.xhtml',
        content: '<html><body><h1 id="start">Start</h1><p onclick="alert(1)">Prose</p><script>alert(1)</script><img src="https://example.invalid/x"><table><tr><td>Table text</td></tr></table><figure>Figure text</figure><h1 id="end">End</h1></body></html>',
      }],
      contents: [], chapters: [], resources: new Map(), styles: [], usesFallback: false, warnings: [],
    }
    const boundary = { title: 'Start', startSection: 0, startFragment: 'start', endSection: 0, endFragment: 'end' }
    const full = renderChapter(book, boundary, false).content
    expect(full.textContent).toContain('Prose')
    expect(full.textContent).toContain('Table text')
    expect(full.textContent).not.toContain('End')
    expect(full.querySelector('script, [onclick], [src^="http"]')).toBeNull()
    const text = renderChapter(book, boundary, true).content
    expect(text.textContent).toContain('Prose')
    expect(text.textContent).not.toContain('Table text')
    expect(text.textContent).not.toContain('Figure text')
  })

  it('preserves valid fragment targets even when their IDs are removed by sanitization', () => {
    const book: OpenBook = {
      title: 'Book', sections: [{
        path: 'chapter.xhtml',
        content: '<html><body><h1 id="part">Start</h1><p data-book-id="fake" data-book-section="other">Prose</p><h1 id="end">End</h1></body></html>',
      }],
      contents: [], chapters: [], resources: new Map(), styles: [], usesFallback: false, warnings: [],
    }
    const boundary = { title: 'Start', startSection: 0, startFragment: 'part', endSection: 0, endFragment: 'end' }
    const content = renderChapter(book, boundary, false).content
    expect(findBookFragment(content, 'part')?.textContent).toBe('Start')
    expect(findBookFragment(content, 'fake')).toBeUndefined()
    expect(content.querySelectorAll('[data-book-section]')).toHaveLength(1)
  })
})
