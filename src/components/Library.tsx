import { useEffect, useRef, useState } from 'react'
import type { StoredBook } from '../types'

interface Props {
  books: StoredBook[]
  busy: boolean
  onImport: (file: File) => void
  onOpen: (book: StoredBook) => void
  onRemove: (book: StoredBook) => void
  onError: (message: string) => void
}

function Cover({ book }: { book: StoredBook }) {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!book.cover) {
      setUrl(undefined)
      return
    }
    const objectUrl = URL.createObjectURL(book.cover)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [book.cover])
  return (
    <div className="book-cover">
      {url ? <img src={url} alt="" /> : <div className="cover-placeholder"><span>EPUB</span><strong>{book.title}</strong></div>}
    </div>
  )
}

export function Library({ books, busy, onImport, onOpen, onRemove, onError }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  function acceptFiles(files: FileList | null) {
    if (!files || files.length !== 1) {
      onError('Choose one EPUB file at a time.')
      return
    }
    const file = files.item(0)
    if (!file) return
    if (!file.name.toLowerCase().endsWith('.epub')) {
      onError('Choose a file ending in .epub.')
      return
    }
    onImport(file)
  }

  return (
    <main className="library-shell">
      <div className="library-heading">
        <div><p className="eyebrow">YOUR READING SPACE</p><h1>Your library</h1>
          <p>Pick up where you left off, or open a book from your device.</p></div>
        <button className="primary-button" disabled={busy} onClick={() => input.current?.click()}>
          <span aria-hidden="true">＋</span> Open EPUB
        </button>
      </div>
      <input ref={input} className="visually-hidden" type="file" accept=".epub,application/epub+zip"
        onChange={(event) => { acceptFiles(event.currentTarget.files); event.currentTarget.value = '' }} />
      <div
        className={`drop-zone${dragging ? ' is-dragging' : ''}`}
        onDragOver={(event) => { event.preventDefault(); if (!busy) setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => { event.preventDefault(); setDragging(false); if (!busy) acceptFiles(event.dataTransfer.files) }}
      >
        <div className="drop-icon" aria-hidden="true">↥</div>
        <div><strong>Drop an EPUB here</strong><p>Or use Open EPUB to choose a file from your device.</p></div>
      </div>
      <div className="section-heading"><h2>Books</h2><span>{books.length} {books.length === 1 ? 'book' : 'books'}</span></div>
      {books.length === 0 ? (
        <div className="empty-library"><div aria-hidden="true">▤</div><h3>Your library is empty</h3><p>Open an EPUB to start reading.</p></div>
      ) : (
        <div className="book-grid">
          {books.map((book) => (
            <article className="book-card" key={book.id}>
              <button className="book-open" disabled={busy} onClick={() => onOpen(book)} aria-label={`Open ${book.title}`}>
                <Cover book={book} />
                <strong className="book-title">{book.title}</strong>
                <span className="book-author">{book.author || 'Unknown author'}</span>
              </button>
              <button className="remove-button" disabled={busy} onClick={() => onRemove(book)}
                aria-label={`Remove ${book.title} from library`}>Remove</button>
            </article>
          ))}
        </div>
      )}
      <p className="storage-note">Books stay in this browser on this site. Clearing browser data can remove your library and bookmarks; keep your original files.</p>
    </main>
  )
}
