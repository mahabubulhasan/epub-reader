import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { StoredBook } from '../types'

const PAGE_SIZES = [12, 18, 24, 30, 36]
const DEFAULT_PAGE_SIZE = 24
const pageSizeKey = 'epub-reader-books-per-page'

interface Props {
  books: StoredBook[]
  busy: boolean
  onImport: (file: File) => void
  onImportUrl: (url: string) => void
  onOpen: (book: StoredBook) => void
  onRemove: (book: StoredBook) => void
  onTogglePin: (book: StoredBook) => void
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

export function Library({ books, busy, onImport, onImportUrl, onOpen, onRemove, onTogglePin, onError }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const fileTab = useRef<HTMLButtonElement>(null)
  const urlTab = useRef<HTMLButtonElement>(null)
  const [dragging, setDragging] = useState(false)
  const [importSource, setImportSource] = useState<'file' | 'url'>('file')
  const [url, setUrl] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const query = search.trim().toLowerCase()
  const filteredBooks = books.filter((book) => book.title.toLowerCase().includes(query))
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || (b.lastOpenedAt ?? 0) - (a.lastOpenedAt ?? 0))
  const totalPages = Math.max(1, Math.ceil(filteredBooks.length / pageSize))
  const currentPage = Math.min(page, totalPages)
  const visibleBooks = filteredBooks.slice((currentPage - 1) * pageSize, currentPage * pageSize)

  useEffect(() => {
    try {
      const saved = localStorage.getItem(pageSizeKey)
      if (saved !== null) {
        const size = Number(saved)
        if (PAGE_SIZES.includes(size)) setPageSize(size)
        else onError('The saved books-per-page preference is invalid; using 24.')
      }
    } catch (failure) {
      onError(`Could not load books-per-page preference: ${failure instanceof Error ? failure.message : String(failure)}`)
    }
  }, [onError])

  useEffect(() => {
    setPage((previous) => Math.min(previous, totalPages))
  }, [totalPages])

  function changePageSize(value: string) {
    const size = Number(value)
    if (!PAGE_SIZES.includes(size)) {
      onError('Invalid books-per-page selection.')
      return
    }
    setPageSize(size)
    setPage(1)
    try {
      localStorage.setItem(pageSizeKey, String(size))
    } catch (failure) {
      onError(`Could not save books-per-page preference: ${failure instanceof Error ? failure.message : String(failure)}`)
    }
  }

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

  function navigateImportTabs(event: KeyboardEvent<HTMLButtonElement>) {
    let next: 'file' | 'url'
    if (event.key === 'Home') next = 'file'
    else if (event.key === 'End') next = 'url'
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') next = importSource === 'file' ? 'url' : 'file'
    else return
    event.preventDefault()
    setImportSource(next)
    const nextTab = next === 'file' ? fileTab : urlTab
    nextTab.current?.focus()
  }

  return (
    <main className="library-shell">
      <div className="library-heading">
        <div><p className="eyebrow">YOUR READING SPACE</p><h1>Your library</h1>
          <p>Pick up where you left off, or open a book from your device or a URL.</p></div>
        <div className="import-card">
          <div className="import-tabs" role="tablist" aria-label="EPUB source">
            <button ref={fileTab} id="import-file-tab" type="button" role="tab" aria-selected={importSource === 'file'}
              aria-controls="import-file-panel" tabIndex={importSource === 'file' ? 0 : -1}
              onClick={() => setImportSource('file')} onKeyDown={navigateImportTabs}>Open EPUB</button>
            <button ref={urlTab} id="import-url-tab" type="button" role="tab" aria-selected={importSource === 'url'}
              aria-controls="import-url-panel" tabIndex={importSource === 'url' ? 0 : -1}
              onClick={() => setImportSource('url')} onKeyDown={navigateImportTabs}>Open from URL</button>
          </div>
          <div id="import-file-panel" className="import-panel" role="tabpanel" aria-labelledby="import-file-tab" hidden={importSource !== 'file'}>
            <button
              type="button"
              className={`drop-zone${dragging ? ' is-dragging' : ''}`}
              disabled={busy}
              onClick={() => input.current?.click()}
              onDragOver={(event) => { event.preventDefault(); if (!busy) setDragging(true) }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => { event.preventDefault(); setDragging(false); if (!busy) acceptFiles(event.dataTransfer.files) }}
            >
              <span className="import-card-header">
                <span className="import-card-icon" aria-hidden="true">＋</span>
                <span className="import-card-copy">
                  <strong>Open EPUB</strong>
                  <span>Choose or drop a file here.</span>
                </span>
              </span>
              <span className="import-file-action">Choose a file</span>
            </button>
          </div>
          <div id="import-url-panel" className="import-panel" role="tabpanel" aria-labelledby="import-url-tab" hidden={importSource !== 'url'}>
            <form className="import-url" onSubmit={(event) => {
              event.preventDefault()
              onImportUrl(url)
            }}>
              <div className="import-card-header">
                <span className="import-card-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M10 13a5 5 0 0 0 7.1 0l2.4-2.4a5 5 0 0 0-7.1-7.1L11 4.9" />
                    <path d="M14 11a5 5 0 0 0-7.1 0l-2.4 2.4a5 5 0 0 0 7.1 7.1l1.4-1.4" />
                  </svg>
                </span>
                <span className="import-card-copy">
                  <label htmlFor="epub-url">Open from URL</label>
                  <span id="epub-url-hint">Paste a direct link to an EPUB.</span>
                </span>
              </div>
              <div className="import-url-controls">
                <input id="epub-url" type="url" required disabled={busy} aria-describedby="epub-url-hint"
                  placeholder="https://example.com/book.epub" value={url}
                  onChange={(event) => setUrl(event.currentTarget.value)} />
                <button type="submit" disabled={busy}>Open</button>
              </div>
            </form>
          </div>
        </div>
      </div>
      <input ref={input} className="visually-hidden" type="file" accept=".epub,application/epub+zip"
        onChange={(event) => { acceptFiles(event.currentTarget.files); event.currentTarget.value = '' }} />
      <div className="library-controls">
        <div className="library-page-size">
          <label htmlFor="library-page-size">Books per page</label>
          <select id="library-page-size" value={pageSize} onChange={(event) => changePageSize(event.currentTarget.value)}>
            {PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
          </select>
        </div>
        <div className="library-search">
          <label htmlFor="library-search">Search by title</label>
          <input id="library-search" type="search" placeholder="Search books"
            value={search} onChange={(event) => { setSearch(event.currentTarget.value); setPage(1) }} />
        </div>
      </div>
      <div className="section-heading"><h2>Books</h2><span>{books.length} {books.length === 1 ? 'book' : 'books'}</span></div>
      {books.length === 0 ? (
        <div className="empty-library"><div aria-hidden="true">▤</div><h3>Your library is empty</h3><p>Open an EPUB to start reading.</p></div>
      ) : filteredBooks.length === 0 ? (
        <div className="empty-library"><h3>No books found</h3><p>Try a different title.</p></div>
      ) : (
        <>
          <div className="book-grid">
            {visibleBooks.map((book) => (
              <article className="book-card" key={book.id}>
                <button className="book-open" disabled={busy} onClick={() => onOpen(book)} aria-label={`Open ${book.title}`}>
                  <Cover book={book} />
                  <strong className="book-title">{book.title}</strong>
                  <span className="book-author">{book.author || 'Unknown author'}</span>
                </button>
                <div className="book-actions">
                  <button className="pin-button" type="button" disabled={busy} onClick={() => onTogglePin(book)}
                    aria-label={`${book.pinned ? 'Unpin' : 'Pin'} ${book.title}`} aria-pressed={!!book.pinned}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M8 3h8l-1 2v4l3 3v2H6v-2l3-3V5L8 3Z" />
                      <path d="M12 14v7" />
                    </svg>
                    {book.pinned ? 'Unpin' : 'Pin'}
                  </button>
                  <button className="remove-button" disabled={busy} onClick={() => onRemove(book)}
                    aria-label={`Remove ${book.title} from library`}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5" />
                    </svg>
                    Remove
                  </button>
                </div>
              </article>
            ))}
          </div>
          {totalPages > 1 && (
            <nav className="library-pagination" aria-label="Library pages">
              <button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Previous</button>
              <span>Page {currentPage} of {totalPages}</span>
              <button type="button" disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)}>Next</button>
            </nav>
          )}
        </>
      )}
      <p className="storage-note">Books stay in this browser on this site. Clearing browser data can remove your library and bookmarks; keep your original files.</p>
    </main>
  )
}
