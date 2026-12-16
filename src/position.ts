import type { Bookmark } from './types'

export function bookmarkSelection(root: HTMLElement, chapter: number): Bookmark {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount !== 1 || selection.isCollapsed) {
    throw new Error('Select a passage in the chapter before saving a bookmark.')
  }
  const range = selection.getRangeAt(0)
  if (!root.contains(range.commonAncestorContainer)) {
    throw new Error('Select a passage entirely within the chapter.')
  }
  const selected = range.toString()
  const prefix = document.createRange()
  prefix.selectNodeContents(root)
  prefix.setEnd(range.startContainer, range.startOffset)
  const start = prefix.toString().length
  const text = root.textContent ?? ''
  if (!selected || text.slice(start, start + selected.length) !== selected) {
    throw new Error('The selected passage could not be saved. Try selecting it again.')
  }
  return {
    chapter,
    selected,
    before: text.slice(Math.max(0, start - 64), start),
    after: text.slice(start + selected.length, start + selected.length + 64),
  }
}

export function restoreBookmark(root: HTMLElement, bookmark: Bookmark): void {
  const text = root.textContent ?? ''
  const matches: number[] = []
  let at = text.indexOf(bookmark.selected)
  while (at !== -1) {
    const before = text.slice(Math.max(0, at - bookmark.before.length), at)
    const after = text.slice(at + bookmark.selected.length, at + bookmark.selected.length + bookmark.after.length)
    if (before === bookmark.before && after === bookmark.after) matches.push(at)
    at = text.indexOf(bookmark.selected, at + 1)
  }
  if (matches.length !== 1) {
    throw new Error('The saved passage could not be located uniquely. Navigate to it manually and save it again.')
  }
  const start = matches[0]!
  const end = start + bookmark.selected.length
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  let offset = 0
  let startSet = false
  let endSet = false
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const length = node.textContent?.length ?? 0
    if (!startSet && start >= offset && start < offset + length) {
      range.setStart(node, start - offset)
      startSet = true
    }
    if (startSet && end > offset && end <= offset + length) {
      range.setEnd(node, end - offset)
      endSet = true
      break
    }
    offset += length
  }
  if (!startSet || !endSet) throw new Error('The saved passage cannot be selected in this view.')
  const selection = window.getSelection()
  if (!selection) throw new Error('The browser could not restore the text selection.')
  selection.removeAllRanges()
  selection.addRange(range)
  const parent = range.startContainer.parentElement
  parent?.scrollIntoView({ block: 'center' })
}
