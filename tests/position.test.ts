import { describe, expect, it, vi } from 'vitest'
import { bookmarkSelection, restoreBookmark } from '../src/position'

describe('passage bookmarks', () => {
  it('saves and restores a selected passage with context', () => {
    const root = document.createElement('article')
    root.innerHTML = '<p>Before <em>chosen passage</em> after.</p>'
    document.body.append(root)
    const selected = root.querySelector('em')!.firstChild!
    const range = document.createRange()
    range.selectNodeContents(selected)
    const selection = window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
    const bookmark = bookmarkSelection(root, 1)
    selection.removeAllRanges()
    root.querySelector('em')!.scrollIntoView = vi.fn()
    restoreBookmark(root, bookmark)
    expect(selection.toString()).toBe('chosen passage')
    root.remove()
  })

  it('reports an ambiguous or missing saved passage', () => {
    const root = document.createElement('article')
    root.textContent = 'same same'
    expect(() => restoreBookmark(root, { chapter: 0, selected: 'same', before: '', after: '' })).toThrow('uniquely')
  })
})
