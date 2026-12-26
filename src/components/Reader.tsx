import { useEffect, useRef, useState } from 'react'
import { filterStyles, findBookFragment, renderChapter } from '../content'
import { bookmarkSelection, restoreBookmark } from '../position'
import type { Bookmark, ContentsEntry, OpenBook, SavedBookmark, StoredBook } from '../types'

interface Props {
  book: OpenBook
  stored: StoredBook
  busy: boolean
  darkMode: boolean
  translationLanguage: string
  onLibrary: () => void
  onChapter: (chapter: number) => void
  onBookmark: (bookmark: Bookmark) => Promise<void>
  onRemoveBookmark: (bookmarkId: string) => Promise<void>
  onPosition: (bookId: string, chapter: number, scrollY: number) => void
}

function markdownText(text: string): string {
  return text.replace(/[\\`*_{}\[\]()#+\-.!|~]/g, '\\$&')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function bookmarksMarkdown(book: OpenBook, bookmarks: SavedBookmark[]): string {
  const heading = (text: string) => markdownText(text.replace(/\s+/g, ' ').trim())
  const passages = bookmarks.map((bookmark) => {
    const title = book.chapters[bookmark.chapter]?.title ?? `Chapter ${bookmark.chapter + 1}`
    const quote = bookmark.selected.replace(/\r\n?/g, '\n').split('\n').map((line) => {
      const escaped = markdownText(line).replace(/^[ \t]+/, (space) =>
        space.replace(/ /g, '&#32;').replace(/\t/g, '&#9;'),
      )
      return `> ${escaped}`
    }).join('\n')
    return `## ${heading(title)}\n\n${quote}`
  })
  return `# ${heading(book.title)}\n\n${passages.join('\n\n')}\n`
}

function findEntry(root: HTMLElement, entry: ContentsEntry): Element | undefined {
  const section = [...root.querySelectorAll('[data-book-section]')].find((element) =>
    element.getAttribute('data-book-section') === entry.path,
  )
  if (!section || !entry.fragment) return section
  return findBookFragment(section, entry.fragment)
}

function ContentsList({ entries, onNavigate, chapter, level = 0, id }: {
  entries: ContentsEntry[]
  onNavigate: (chapter: number, entry: ContentsEntry, isChapter: boolean) => void
  chapter: number
  level?: number
  id?: string
}) {
  const [expansion, setExpansion] = useState(() => ({ chapter, expanded: new Set([chapter]) }))
  return (
    <>
      {level === 0 && (
        <div className="contents-controls" role="group" aria-label="Chapter expansion controls">
          <button type="button" aria-label="Expand all chapters" title="Expand all chapters"
            disabled={!entries.some((entry) => entry.children.length > 0)}
            onClick={() => setExpansion({ chapter, expanded: new Set(entries.flatMap((entry, index) =>
              entry.children.length > 0 ? [index] : [],
            ))})}>
            <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="2" width="12" height="12" rx="1" /><path d="M5 8h6M8 5v6" /></svg>
          </button>
          <button type="button" aria-label="Collapse all chapters" title="Collapse all chapters"
            disabled={!entries.some((entry) => entry.children.length > 0)}
            onClick={() => setExpansion({ chapter, expanded: new Set() })}>
            <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="2" width="12" height="12" rx="1" /><path d="M5 8h6" /></svg>
          </button>
        </div>
      )}
      <ol id={id} className={level ? 'contents-nested' : 'contents-list'}>
        {entries.map((entry, index) => {
          const chapterIndex = level ? chapter : index
          const expanded = expansion.chapter === chapter
            ? expansion.expanded.has(index)
            : chapter === index
          return (
            <li key={`${entry.path}:${entry.fragment}:${index}`}>
              {level === 0 ? (
                <div className="contents-chapter-row">
                  <button className={chapter === index ? 'contents-active contents-chapter-link' : 'contents-chapter-link'}
                    onClick={() => onNavigate(chapterIndex, entry, true)}>{entry.title}</button>
                  {entry.children.length > 0 && (
                    <button className="contents-chapter-toggle" type="button"
                      aria-label={`${expanded ? 'Collapse' : 'Expand'} ${entry.title} subheadings`}
                      aria-expanded={expanded}
                      aria-controls={`contents-chapter-${index}-subheadings`}
                      onClick={() => setExpansion((current) => {
                        const next = new Set(current.chapter === chapter ? current.expanded : [chapter])
                        if (expanded) next.delete(index)
                        else next.add(index)
                        return { chapter, expanded: next }
                      })}>
                      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5" /></svg>
                    </button>
                  )}
                </div>
              ) : (
                <button onClick={() => onNavigate(chapterIndex, entry, false)}>{entry.title}</button>
              )}
              {entry.children.length > 0 && (level !== 0 || expanded) && (
                <ContentsList entries={entry.children} onNavigate={onNavigate} chapter={chapterIndex} level={level + 1}
                  id={level === 0 ? `contents-chapter-${index}-subheadings` : undefined} />
              )}
            </li>
          )
        })}
      </ol>
    </>
  )
}

export function Reader({ book, stored, busy, darkMode, translationLanguage, onLibrary, onChapter, onBookmark, onRemoveBookmark, onPosition }: Props) {
  const root = useRef<HTMLElement>(null)
  const [textOnly, setTextOnly] = useState(false)
  const [message, setNotice] = useState<{ text: string; autoHide: boolean } | null>(null)
  const [fadingNotice, setFadingNotice] = useState(false)
  const [renderError, setRenderError] = useState('')
  const [css, setCss] = useState('')
  const [cssWarning, setCssWarning] = useState('')
  const pendingEntry = useRef<ContentsEntry | null>(null)
  const bookmarks = stored.bookmarks ?? []
  const savedScroll = typeof stored.scrollY === 'number' && Number.isFinite(stored.scrollY) && stored.scrollY >= 0
    ? stored.scrollY : null
  const initialScroll = useRef<number | null>(savedScroll)
  const restoringScroll = useRef(savedScroll !== null)
  const pendingBookmark = useRef<SavedBookmark | null>(savedScroll === null ? bookmarks.at(-1) ?? null : null)
  const previousChapter = useRef(stored.chapter)
  const positionCallback = useRef(onPosition)
  positionCallback.current = onPosition
  const chapter = book.chapters[stored.chapter]

  function setMessage(text: string, autoHide = false) {
    setFadingNotice(false)
    setNotice(text ? { text, autoHide } : null)
  }

  useEffect(() => {
    if (!chapter) return
    const previousTitle = document.title
    document.title = `${chapter.title} - ${book.title} - EPUB Reader`
    return () => { document.title = previousTitle }
  }, [book.title, chapter])

  useEffect(() => {
    if (!message?.autoHide) return
    const fadeTimer = window.setTimeout(() => setFadingNotice(true), 3000)
    const hideTimer = window.setTimeout(() => setNotice(null), 3400)
    return () => {
      window.clearTimeout(fadeTimer)
      window.clearTimeout(hideTimer)
    }
  }, [message])

  useEffect(() => {
    try {
      const result = filterStyles(book.styles, darkMode)
      setCss(result.css)
      setCssWarning('')
      if (result.dropped) console.warn('Some book styles were removed for safety; the layout may differ.')
    } catch (error) {
      setCss('')
      setCssWarning(`Book styles could not be used: ${error instanceof Error ? error.message : String(error)}`)
    }
  }, [book, darkMode])

  useEffect(() => {
    const element = root.current
    if (!element || !chapter) return
    const chapterChanged = previousChapter.current !== stored.chapter
    previousChapter.current = stored.chapter
    let urls: string[] = []
    let restoreFrame: number | undefined
    try {
      const rendered = renderChapter(book, chapter, textOnly)
      urls = rendered.urls
      element.replaceChildren(rendered.content)
      setRenderError('')
      if (initialScroll.current !== null && !chapterChanged) {
        const scrollY = initialScroll.current
        restoringScroll.current = true
        restoreFrame = window.requestAnimationFrame(() => {
          window.scrollTo({ top: scrollY, behavior: 'instant' })
          initialScroll.current = null
          restoringScroll.current = false
        })
      } else if (pendingEntry.current) {
        const target = findEntry(element, pendingEntry.current)
        if (target) target.scrollIntoView({ block: 'start' })
        else setMessage('That contents entry could not be located in the displayed chapter.')
        pendingEntry.current = null
      } else if (pendingBookmark.current?.chapter === stored.chapter) {
        try {
          restoreBookmark(element, pendingBookmark.current)
          setMessage('Your saved passage is selected. Start Edge Read Aloud from the selection.')
        } catch (error) {
          setMessage(error instanceof Error ? error.message : String(error))
        }
        pendingBookmark.current = null
      } else if (chapterChanged) {
        window.scrollTo({ top: 0, behavior: 'instant' })
      }
    } catch (error) {
      element.replaceChildren()
      setRenderError(error instanceof Error ? error.message : String(error))
    }
    return () => {
      if (restoreFrame !== undefined) window.cancelAnimationFrame(restoreFrame)
      restoringScroll.current = false
      for (const url of urls) URL.revokeObjectURL(url)
    }
  }, [book, chapter, stored.chapter, textOnly])

  useEffect(() => {
    let timer: number | undefined
    let pending: number | undefined
    function flush() {
      if (timer !== undefined) window.clearTimeout(timer)
      timer = undefined
      if (pending === undefined) return
      positionCallback.current(stored.id, stored.chapter, pending)
      pending = undefined
    }
    function onScroll() {
      if (restoringScroll.current) return
      pending = Math.max(0, window.scrollY)
      if (timer === undefined) timer = window.setTimeout(flush, 250)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [stored.id, stored.chapter])

  function navigate(index: number, entry?: ContentsEntry, isChapter = false) {
    if (busy) return
    if (index !== stored.chapter) {
      pendingEntry.current = isChapter ? null : entry ?? null
      pendingBookmark.current = null
      onChapter(index)
      return
    }
    if (isChapter) {
      window.scrollTo({ top: 0, behavior: 'instant' })
    } else if (entry && root.current) {
      const target = findEntry(root.current, entry)
      if (target) target.scrollIntoView({ block: 'start' })
      else setMessage('That contents entry could not be located in the displayed chapter.')
    }
  }

  async function mark() {
    if (!root.current) return
    try {
      await onBookmark(bookmarkSelection(root.current, stored.chapter))
      setMessage('Passage marked. It can be restored when you return.', true)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error))
    }
  }

  function translate() {
    const selection = window.getSelection()
    if (!root.current || !selection || selection.rangeCount !== 1 || selection.isCollapsed ||
      !root.current.contains(selection.getRangeAt(0).commonAncestorContainer)) {
      setMessage('Select a passage entirely within the chapter before translating.')
      return
    }
    const text = selection.toString().trim()
    if (!text) {
      setMessage('Select a passage containing text before translating.')
      return
    }
    if (text.length > 5000) {
      setMessage('Select at most 5,000 characters for Google Translate.')
      return
    }
    const url = new URL('https://translate.google.com/')
    url.search = new URLSearchParams({ sl: 'auto', tl: translationLanguage, text, op: 'translate' }).toString()
    setMessage('')
    window.open(url.href, '_blank', 'noopener,noreferrer')
  }

  function showBookmark(bookmark: SavedBookmark) {
    if (bookmark.chapter !== stored.chapter) {
      pendingEntry.current = null
      pendingBookmark.current = bookmark
      onChapter(bookmark.chapter)
    } else if (root.current) {
      try {
        restoreBookmark(root.current, bookmark)
        setMessage('Your saved passage is selected. Start Edge Read Aloud from the selection.')
      } catch (error) {
        setMessage(error instanceof Error ? error.message : String(error))
      }
    }
  }

  async function deleteBookmark(bookmark: SavedBookmark) {
    try {
      await onRemoveBookmark(bookmark.id)
      if (pendingBookmark.current?.id === bookmark.id) pendingBookmark.current = null
      setMessage('Bookmark removed.')
    } catch (error) {
      setMessage(`Could not remove bookmark: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  async function copyBookmarks() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard access requires a secure connection and browser permission.')
      await navigator.clipboard.writeText(bookmarksMarkdown(book, bookmarks))
      setMessage('Bookmarks copied as Markdown.', true)
    } catch (error) {
      setMessage(`Could not copy bookmarks: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  function downloadBookmarks() {
    let url: string | undefined
    try {
      const markdown = bookmarksMarkdown(book, bookmarks)
      url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }))
      const link = document.createElement('a')
      link.href = url
      const filename = book.title.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim().replace(/[. ]+$/, '').slice(0, 100)
      link.download = `${filename || 'book'}-bookmarks.md`
      link.click()
    } catch (error) {
      setMessage(`Could not download bookmarks: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      if (url) {
        const objectUrl = url
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
      }
    }
  }

  if (!chapter) return <main className="reader-error"><p role="alert">The saved chapter is no longer available.</p><button onClick={onLibrary}>Back to library</button></main>
  return (
    <div className="reader-layout">
      <aside className="reader-sidebar">
        <button className="back-button" onClick={onLibrary}>← <span>Library</span></button>
        <p className="eyebrow">CURRENT BOOK</p><h2>{book.title}</h2>
        {stored.author && <p className="sidebar-author">{stored.author}</p>}
        <div className="contents-heading"><span>CONTENTS</span><span>{book.chapters.length}</span></div>
        <nav aria-label="Table of contents">
          <ContentsList entries={book.contents} chapter={stored.chapter} onNavigate={navigate} />
        </nav>
      </aside>
      <main className="reading-pane">
        <div className="reader-toolbar">
          <span className="chapter-counter">CHAPTER {stored.chapter + 1} OF {book.chapters.length}</span>
          <div className="toolbar-actions">
            <button onClick={() => { const latest = bookmarks.at(-1); if (latest) showBookmark(latest) }} disabled={busy || bookmarks.length === 0}>Go to bookmark</button>
            <button className={textOnly ? 'selected-button' : ''} onClick={() => {
              if (!window.confirm('Stop Edge Read Aloud before changing the reading view. Continue?')) return
              setTextOnly(!textOnly)
              pendingBookmark.current = null
            }}>{textOnly ? 'Full view' : 'Text-only view'}</button>
          </div>
        </div>
        <div className="reading-body">
          <details className="bookmarks">
            <summary>{`Bookmarks (${bookmarks.length})`}</summary>
            <div className="bookmark-export">
              <button type="button" disabled={busy || bookmarks.length === 0} onClick={() => void copyBookmarks()} aria-label="Copy bookmarks as Markdown" title="Copy bookmarks as Markdown">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
                </svg>
              </button>
              <button type="button" disabled={busy || bookmarks.length === 0} onClick={downloadBookmarks} aria-label="Download bookmarks as Markdown" title="Download bookmarks as Markdown">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 3v12m-4-4 4 4 4-4M4 17v3h16v-3" />
                </svg>
              </button>
            </div>
            {bookmarks.length === 0 ? <p>No bookmarks yet.</p> : (
              <ul>
                {bookmarks.map((bookmark, index) => (
                  <li key={bookmark.id}>
                    <div className="bookmark-details">
                      <strong>{book.chapters[bookmark.chapter]?.title ?? `Chapter ${bookmark.chapter + 1}`}</strong>
                      <p>{bookmark.selected}</p>
                    </div>
                    <div className="bookmark-actions">
                      <button type="button" disabled={busy} onClick={() => showBookmark(bookmark)} aria-label={`Go to bookmark ${index + 1}`} title="Go to bookmark">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M5 12h14m-6-6 6 6-6 6" />
                        </svg>
                      </button>
                      <button type="button" disabled={busy} onClick={() => void deleteBookmark(bookmark)} aria-label={`Remove bookmark ${index + 1}`} title="Remove bookmark">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5" />
                        </svg>
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </details>
          {textOnly && <p className="notice">Text-only view hides identified tables, figures, and images. Some charts may not be recognized. Switch to full view to inspect them.</p>}
          {book.warnings.map((warning, index) => <p className="notice" key={index}>{warning}</p>)}
          {cssWarning && <p className="notice">{cssWarning}</p>}
          {renderError && <p className="error-message" role="alert">{renderError}</p>}
          {css && <style>{css}</style>}
          <article className="book-content" ref={root} aria-label={`Chapter: ${chapter.title}`} />
          <div className="chapter-navigation">
            <button disabled={busy || stored.chapter === 0} onClick={() => navigate(stored.chapter - 1)}>← Previous chapter</button>
            <button disabled={busy || stored.chapter === book.chapters.length - 1} onClick={() => navigate(stored.chapter + 1)}>Next chapter →</button>
          </div>
        </div>
      </main>
      <div className="floating-bookmark">
        {message && <div className={`notice floating-notice${fadingNotice ? ' is-fading' : ''}`}>
          <span role="status">{message.text}</span>
          <button type="button" className="dismiss-notice" onClick={() => setMessage('')} aria-label="Dismiss message">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>}
        <button className="bookmark-button" type="button" onMouseDown={(event) => event.preventDefault()}
          onClick={translate} disabled={busy} aria-label="Translate">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 5h12M10 3v2c0 5-2 8-6 10m3-7c1 3 3 5 6 6M14 20l4-10 4 10m-7-3h6" />
          </svg>
          <span className="bookmark-button-label" aria-hidden="true">Translate</span>
        </button>
        <button className="bookmark-button" type="button" onClick={() => void mark()} disabled={busy} aria-label="Bookmark">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M6 3h12v18l-6-4-6 4z" />
          </svg>
          <span className="bookmark-button-label" aria-hidden="true">Bookmark</span>
        </button>
      </div>
    </div>
  )
}
