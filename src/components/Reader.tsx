import { useEffect, useRef, useState } from 'react'
import { filterStyles, findBookFragment, renderChapter } from '../content'
import { bookmarkSelection, restoreBookmark } from '../position'
import type { Bookmark, ContentsEntry, OpenBook, StoredBook } from '../types'

interface Props {
  book: OpenBook
  stored: StoredBook
  busy: boolean
  onLibrary: () => void
  onChapter: (chapter: number) => void
  onBookmark: (bookmark: Bookmark) => Promise<void>
}

function findEntry(root: HTMLElement, entry: ContentsEntry): Element | undefined {
  const section = [...root.querySelectorAll('[data-book-section]')].find((element) =>
    element.getAttribute('data-book-section') === entry.path,
  )
  if (!section || !entry.fragment) return section
  return findBookFragment(section, entry.fragment)
}

function ContentsList({ entries, onNavigate, chapter, level = 0 }: {
  entries: ContentsEntry[]
  onNavigate: (chapter: number, entry: ContentsEntry, isChapter: boolean) => void
  chapter: number
  level?: number
}) {
  return (
    <ol className={level ? 'contents-nested' : 'contents-list'}>
      {entries.map((entry, index) => {
        const chapterIndex = level ? chapter : index
        return (
          <li key={`${entry.path}:${entry.fragment}:${index}`}>
            <button className={level === 0 && chapter === index ? 'contents-active' : ''}
              onClick={() => onNavigate(chapterIndex, entry, level === 0)}>{entry.title}</button>
            {entry.children.length > 0 && <ContentsList entries={entry.children} onNavigate={onNavigate} chapter={chapterIndex} level={level + 1} />}
          </li>
        )
      })}
    </ol>
  )
}

export function Reader({ book, stored, busy, onLibrary, onChapter, onBookmark }: Props) {
  const root = useRef<HTMLElement>(null)
  const [textOnly, setTextOnly] = useState(false)
  const [message, setMessage] = useState('')
  const [renderError, setRenderError] = useState('')
  const [css, setCss] = useState('')
  const [cssWarning, setCssWarning] = useState('')
  const pendingEntry = useRef<ContentsEntry | null>(null)
  const restoreRequested = useRef(true)
  const previousChapter = useRef(stored.chapter)
  const chapter = book.chapters[stored.chapter]

  useEffect(() => {
    try {
      const result = filterStyles(book.styles)
      setCss(result.css)
      setCssWarning('')
      if (result.dropped) console.warn('Some book styles were removed for safety; the layout may differ.')
    } catch (error) {
      setCss('')
      setCssWarning(`Book styles could not be used: ${error instanceof Error ? error.message : String(error)}`)
    }
  }, [book])

  useEffect(() => {
    const element = root.current
    if (!element || !chapter) return
    const chapterChanged = previousChapter.current !== stored.chapter
    previousChapter.current = stored.chapter
    let urls: string[] = []
    try {
      const rendered = renderChapter(book, chapter, textOnly)
      urls = rendered.urls
      element.replaceChildren(rendered.content)
      setRenderError('')
      if (pendingEntry.current) {
        const target = findEntry(element, pendingEntry.current)
        if (target) target.scrollIntoView({ block: 'start' })
        else setMessage('That contents entry could not be located in the displayed chapter.')
        pendingEntry.current = null
      } else if (restoreRequested.current && stored.bookmark?.chapter === stored.chapter) {
        try {
          restoreBookmark(element, stored.bookmark)
          setMessage('Your saved passage is selected. Start Edge Read Aloud from the selection.')
        } catch (error) {
          setMessage(error instanceof Error ? error.message : String(error))
        }
        restoreRequested.current = false
      } else if (chapterChanged) {
        window.scrollTo({ top: 0, behavior: 'instant' })
      }
    } catch (error) {
      element.replaceChildren()
      setRenderError(error instanceof Error ? error.message : String(error))
    }
    return () => { for (const url of urls) URL.revokeObjectURL(url) }
  }, [book, chapter, stored.chapter, textOnly])

  function navigate(index: number, entry?: ContentsEntry, isChapter = false) {
    if (busy) return
    if (index !== stored.chapter) {
      pendingEntry.current = isChapter ? null : entry ?? null
      restoreRequested.current = false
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
      setMessage('Passage marked. It can be restored when you return.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error))
    }
  }

  function showBookmark() {
    if (!stored.bookmark) return
    if (stored.bookmark.chapter !== stored.chapter) {
      pendingEntry.current = null
      restoreRequested.current = true
      onChapter(stored.bookmark.chapter)
    } else if (root.current) {
      try {
        restoreBookmark(root.current, stored.bookmark)
        setMessage('Your saved passage is selected. Start Edge Read Aloud from the selection.')
      } catch (error) {
        setMessage(error instanceof Error ? error.message : String(error))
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
            <button onClick={() => void mark()} disabled={busy}>Mark passage</button>
            <button onClick={showBookmark} disabled={busy || !stored.bookmark}>Go to bookmark</button>
            <button className={textOnly ? 'selected-button' : ''} onClick={() => {
              if (!window.confirm('Stop Edge Read Aloud before changing the reading view. Continue?')) return
              setTextOnly(!textOnly)
              restoreRequested.current = false
            }}>{textOnly ? 'Full view' : 'Text-only view'}</button>
          </div>
        </div>
        <div className="reading-body">
          {textOnly && <p className="notice">Text-only view hides identified tables, figures, and images. Some charts may not be recognized. Switch to full view to inspect them.</p>}
          {book.warnings.map((warning, index) => <p className="notice" key={index}>{warning}</p>)}
          {cssWarning && <p className="notice">{cssWarning}</p>}
          {message && <p className="notice" role="status">{message}</p>}
          {renderError && <p className="error-message" role="alert">{renderError}</p>}
          {css && <style>{css}</style>}
          <article className="book-content" ref={root} aria-label={`Chapter: ${chapter.title}`} />
          <div className="chapter-navigation">
            <button disabled={busy || stored.chapter === 0} onClick={() => navigate(stored.chapter - 1)}>← Previous chapter</button>
            <button disabled={busy || stored.chapter === book.chapters.length - 1} onClick={() => navigate(stored.chapter + 1)}>Next chapter →</button>
          </div>
        </div>
      </main>
    </div>
  )
}
