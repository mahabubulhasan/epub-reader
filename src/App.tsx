import { useEffect, useRef, useState } from 'react'
import { Library } from './components/Library'
import { Reader } from './components/Reader'
import { inspectBook } from './epub'
import { fetchRemoteBook } from './remote'
import { addBook, getBook, listBooks, markBookOpened, removeBook, removeBookmark, saveReadingPlace, saveScrollPosition, setBookPinned } from './storage'
import type { Bookmark, OpenBook, StoredBook } from './types'

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

type Theme = 'light' | 'dark'
const themeKey = 'epub-reader-theme'
const languageKey = 'epub-reader-translation-language'
const translationLanguages = [
  ['ar', 'Arabic'],
  ['bn', 'Bangla (Bengali)'],
  ['zh-CN', 'Chinese (Simplified)'],
  ['zh-TW', 'Chinese (Traditional)'],
  ['nl', 'Dutch'],
  ['en', 'English'],
  ['fr', 'French'],
  ['de', 'German'],
  ['hi', 'Hindi'],
  ['id', 'Indonesian'],
  ['it', 'Italian'],
  ['ja', 'Japanese'],
  ['ko', 'Korean'],
  ['ms', 'Malay'],
  ['fa', 'Persian'],
  ['pt', 'Portuguese'],
  ['pa', 'Punjabi'],
  ['ru', 'Russian'],
  ['es', 'Spanish'],
  ['ta', 'Tamil'],
  ['th', 'Thai'],
  ['tr', 'Turkish'],
  ['ur', 'Urdu'],
  ['vi', 'Vietnamese'],
] as const
type TranslationLanguage = (typeof translationLanguages)[number][0]

function isTranslationLanguage(value: string): value is TranslationLanguage {
  return translationLanguages.some(([code]) => code === value)
}

function setAddressBookUrl(sourceUrl?: string) {
  const address = new URL(window.location.href)
  if (sourceUrl) address.searchParams.set('url', sourceUrl)
  else address.searchParams.delete('url')
  window.history.replaceState(window.history.state, '', address)
}

export default function App() {
  const [books, setBooks] = useState<StoredBook[]>([])
  const [active, setActive] = useState<{ stored: StoredBook; model: OpenBook }>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [theme, setTheme] = useState<Theme>('light')
  const [themeError, setThemeError] = useState('')
  const [translationLanguage, setTranslationLanguage] = useState<TranslationLanguage>('bn')
  const [languageError, setLanguageError] = useState('')
  const settingsDialog = useRef<HTMLDialogElement>(null)
  const pendingPositions = useRef<Promise<void>>(Promise.resolve())
  const initialUrlHandled = useRef(false)

  useEffect(() => {
    try {
      const saved = localStorage.getItem(themeKey)
      if (saved === 'light' || saved === 'dark') setTheme(saved)
      else if (saved !== null) setThemeError('The saved appearance preference is invalid; using light mode.')
    } catch (failure) {
      setThemeError(`Could not load appearance preference: ${message(failure)}`)
    }
  }, [])

  useEffect(() => {
    try {
      const saved = localStorage.getItem(languageKey)
      if (saved !== null && isTranslationLanguage(saved)) setTranslationLanguage(saved)
      else if (saved !== null) setLanguageError('The saved translation language is invalid; using Bangla.')
    } catch (failure) {
      setLanguageError(`Could not load translation language: ${message(failure)}`)
    }
  }, [])

  function changeTranslationLanguage(value: string) {
    if (!isTranslationLanguage(value)) {
      setLanguageError('That translation language is not supported.')
      return
    }
    setTranslationLanguage(value)
    try {
      localStorage.setItem(languageKey, value)
      setLanguageError('')
    } catch (failure) {
      setLanguageError(`Could not save translation language: ${message(failure)}`)
    }
  }

  function toggleTheme() {
    const next = theme === 'light' ? 'dark' : 'light'
    setTheme(next)
    try {
      localStorage.setItem(themeKey, next)
      setThemeError('')
    } catch (failure) {
      setThemeError(`Could not save appearance preference: ${message(failure)}`)
    }
  }

  useEffect(() => {
    let active = true
    listBooks().then((items) => { if (active) setBooks(items) })
      .catch((failure: unknown) => { if (active) setError(`Could not load the library: ${message(failure)}`) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (initialUrlHandled.current) return
    initialUrlHandled.current = true
    const url = new URL(window.location.href).searchParams.get('url')
    if (url !== null) void importUrl(url)
  }, [])

  async function importBook(file: Blob, name: string, sourceUrl?: string) {
    const inspected = await inspectBook(file, name)
    const added = await addBook({ ...inspected.stored, ...(sourceUrl ? { sourceUrl } : {}) })
    if (!inspected.model.chapters[added.chapter]) throw new Error('The saved chapter is no longer available.')
    const stored = await markBookOpened(added.id)
    setBooks(await listBooks())
    setAddressBookUrl(sourceUrl)
    setActive({ stored, model: inspected.model })
  }

  async function importFile(file: File) {
    setBusy(true)
    setError('')
    try {
      await pendingPositions.current
      await importBook(file, file.name)
    } catch (failure) {
      setError(`Could not open this EPUB: ${message(failure)}`)
    } finally {
      setBusy(false)
    }
  }

  async function importUrl(url: string) {
    setBusy(true)
    setError('')
    try {
      await pendingPositions.current
      const remote = await fetchRemoteBook(url)
      await importBook(remote.file, remote.name, remote.url)
    } catch (failure) {
      setError(`Could not open this EPUB URL: ${message(failure)}`)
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
      const opened = await markBookOpened(current.id)
      setBooks((books) => books.map((book) => book.id === opened.id ? opened : book))
      setAddressBookUrl(opened.sourceUrl)
      setActive({ stored: opened, model: inspected.model })
    } catch (failure) {
      setError(`Could not open ${stored.title}: ${message(failure)}`)
    } finally {
      setBusy(false)
    }
  }

  async function togglePin(stored: StoredBook) {
    setBusy(true)
    setError('')
    try {
      const updated = await setBookPinned(stored.id, !stored.pinned)
      setBooks((books) => books.map((book) => book.id === updated.id ? updated : book))
    } catch (failure) {
      setError(`Could not update the pinned book: ${message(failure)}`)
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

  function showLibrary() {
    setAddressBookUrl()
    setActive(undefined)
  }

  return (
    <div className="app" data-theme={theme}>
      <header className="app-header">
        <button className="brand" onClick={showLibrary} aria-label="EPUB Reader library">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 5.2c-2.5-1.7-5.2-2-8-1.2v11.8c2.8-.8 5.5-.5 8 1.2V5.2Z" />
              <path d="M12 5.2c2.5-1.7 5.2-2 8-1.2v11.8c-2.8-.8-5.5-.5-8 1.2V5.2Z" />
              <path d="M17.1 4.9v5.2l-1.6-1.2-1.6 1.2V5.5" />
            </svg>
          </span><span>epub<span className="brand-accent">reader</span></span>
        </button>
        <div className="header-right">
          <span className="privacy-indicator"><i /> Stored in this browser</span>
          <button className="theme-toggle" type="button" aria-label="Dark mode" aria-pressed={theme === 'dark'} onClick={toggleTheme}>
            {theme === 'dark' ? (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z" />
              </svg>
            )}
          </button>
          <button className="settings-toggle" type="button" aria-label="Settings" onClick={() => settingsDialog.current?.showModal()}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="3" />
              <path d="M10 2h4l.5 2.5 1.8.8 2.2-1.4 2.8 2.8-1.4 2.2.8 1.8 2.5.5v4l-2.5.5-.8 1.8 1.4 2.2-2.8 2.8-2.2-1.4-1.8.8-.5 2.5h-4l-.5-2.5-1.8-.8-2.2 1.4-2.8-2.8 1.4-2.2-.8-1.8-2.5-.5v-4l2.5-.5.8-1.8-1.4-2.2 2.8-2.8 2.2 1.4 1.8-.8Z" transform="translate(0 -1)" />
            </svg>
          </button>
        </div>
      </header>
      <dialog ref={settingsDialog} className="settings-dialog" aria-labelledby="settings-title">
        <div className="settings-heading">
          <h2 id="settings-title">Settings</h2>
          <button type="button" aria-label="Close settings" onClick={() => settingsDialog.current?.close()}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
        <label htmlFor="translation-language">Default translation language</label>
        <select id="translation-language" value={translationLanguage} onChange={(event) => changeTranslationLanguage(event.target.value)}>
          {translationLanguages.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </select>
        <p>Changes are saved automatically in this browser.</p>
        {languageError && <p className="error-message" role="alert">{languageError}</p>}
      </dialog>
      {themeError && <div className="global-error" role="alert"><span>{themeError}</span><button onClick={() => setThemeError('')} aria-label="Dismiss appearance error">×</button></div>}
      {error && <div className="global-error" role="alert"><span>{error}</span><button onClick={() => setError('')} aria-label="Dismiss error">×</button></div>}
      {busy && <div className="busy-indicator" role="status">Working with your book…</div>}
      {active ? (
        <Reader book={active.model} stored={active.stored} busy={busy} darkMode={theme === 'dark'} translationLanguage={translationLanguage} onLibrary={showLibrary}
          onChapter={(chapter) => { void changeChapter(chapter) }} onBookmark={saveBookmark} onRemoveBookmark={deleteBookmark}
          onPosition={savePosition} />
      ) : (
        <Library books={books} busy={busy} onImport={(file) => { void importFile(file) }} onImportUrl={(url) => { void importUrl(url) }}
          onOpen={(book) => { void openBook(book) }} onRemove={(book) => { void remove(book) }}
          onTogglePin={(book) => { void togglePin(book) }} onError={setError} />
      )}
    </div>
  )
}
