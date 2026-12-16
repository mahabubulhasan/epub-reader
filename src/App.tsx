import { useEffect, useRef, useState } from 'react'
import { Library } from './components/Library'
import { Reader } from './components/Reader'
import { inspectBook } from './epub'
import { addBook, getBook, listBooks, removeBook, removeBookmark, saveReadingPlace, saveScrollPosition } from './storage'
import type { Bookmark, OpenBook, StoredBook } from './types'

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export default function App() {
  const [books, setBooks] = useState<StoredBook[]>([])
  const [active, setActive] = useState<{ stored: StoredBook; model: OpenBook }>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pendingPositions = useRef<Promise<void>>(Promise.resolve())

  useEffect(() => {
    let active = true
    listBooks().then((items) => { if (active) setBooks(items) })
      .catch((failure: unknown) => { if (active) setError(`Could not load the library: ${message(failure)}`) })
    return () => { active = false }
  }, [])

  async function importBook(file: File) {
    setBusy(true)
    setError('')
    try {
      await pendingPositions.current
      const inspected = await inspectBook(file, file.name)
      const stored = await addBook(inspected.stored)
      setBooks(await listBooks())
      setActive({ stored, model: inspected.model })
    } catch (failure) {
      setError(`Could not open this EPUB: ${message(failure)}`)
    } finally {
      setBusy(false)
    }
  }

  async function openBook(stored: StoredBook) {
    setBusy(true)
    setError('')
    try {
      await pendingPositions.current
      const current = await getBook(stored.id)
      if (!current) throw new Error('The book is no longer in the library.')
      const inspected = await inspectBook(current.file, current.title)
      if (inspected.id !== current.id) throw new Error('The saved book does not match its library record.')
      if (!inspected.model.chapters[current.chapter]) throw new Error('The saved chapter is no longer available.')
      setActive({ stored: current, model: inspected.model })
    } catch (failure) {
      setError(`Could not open ${stored.title}: ${message(failure)}`)
    } finally {
      setBusy(false)
    }
  }

  async function remove(stored: StoredBook) {
    if (!window.confirm(`Remove "${stored.title}" and its bookmarks from this browser? The original file will not be deleted.`)) return
    setBusy(true)
    setError('')
    try {
      await pendingPositions.current
      await removeBook(stored.id)
      setBooks(await listBooks())
    } catch (failure) {
      setError(`Could not remove the book: ${message(failure)}`)
    } finally {
      setBusy(false)
    }
  }

  async function changeChapter(chapter: number) {
    if (!active) return
    setBusy(true)
    setError('')
    try {
      const stored = await saveReadingPlace(active.stored.id, chapter)
      setActive({ ...active, stored })
      setBooks((books) => books.map((book) => book.id === stored.id ? stored : book))
    } catch (failure) {
      setError(`Could not save your place: ${message(failure)}`)
    } finally {
      setBusy(false)
    }
  }

  async function saveBookmark(bookmark: Bookmark) {
    if (!active) throw new Error('No book is currently open.')
    setBusy(true)
    try {
      const stored = await saveReadingPlace(active.stored.id, active.stored.chapter, { ...bookmark, id: crypto.randomUUID() })
      setActive({ ...active, stored })
      setBooks((books) => books.map((book) => book.id === stored.id ? stored : book))
    } finally {
      setBusy(false)
    }
  }

  async function deleteBookmark(bookmarkId: string) {
    if (!active) throw new Error('No book is currently open.')
    setBusy(true)
    try {
      const stored = await removeBookmark(active.stored.id, bookmarkId)
      setActive({ ...active, stored })
      setBooks((books) => books.map((book) => book.id === stored.id ? stored : book))
    } finally {
      setBusy(false)
    }
  }

  function savePosition(bookId: string, chapter: number, scrollY: number) {
    pendingPositions.current = pendingPositions.current
      .then(() => saveScrollPosition(bookId, chapter, scrollY))
      .catch((failure: unknown) => setError(`Could not save your reading position: ${message(failure)}`))
  }

  return (
    <div className="app">
      <header className="app-header">
        <button className="brand" onClick={() => setActive(undefined)} aria-label="EPUB Reader library">
          <span className="brand-mark" aria-hidden="true">▧</span><span>epub<span className="brand-accent">reader</span></span>
        </button>
        <div className="header-right"><span className="privacy-indicator"><i /> Stored in this browser</span><span className="profile-mark" aria-hidden="true">R</span></div>
      </header>
      {error && <div className="global-error" role="alert"><span>{error}</span><button onClick={() => setError('')} aria-label="Dismiss error">×</button></div>}
      {busy && <div className="busy-indicator" role="status">Working with your book…</div>}
      {active ? (
        <Reader book={active.model} stored={active.stored} busy={busy} onLibrary={() => setActive(undefined)}
          onChapter={(chapter) => { void changeChapter(chapter) }} onBookmark={saveBookmark} onRemoveBookmark={deleteBookmark}
          onPosition={savePosition} />
      ) : (
        <Library books={books} busy={busy} onImport={(file) => { void importBook(file) }}
          onOpen={(book) => { void openBook(book) }} onRemove={(book) => { void remove(book) }} onError={setError} />
      )}
    </div>
  )
}
