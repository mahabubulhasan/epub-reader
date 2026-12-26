import type { SavedBookmark, StoredBook } from './types'

const databaseName = 'local-epub-library'
const storeName = 'books'

function normalizeBook(book: StoredBook): StoredBook {
  if (!book.bookmark) return book
  const { bookmark, ...rest } = book
  return {
    ...rest,
    bookmarks: [...(book.bookmarks ?? []), { ...bookmark, id: 'legacy' }],
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore(storeName, { keyPath: 'id' })
    }
    request.onerror = () => reject(request.error ?? new Error('Could not open browser storage.'))
    request.onblocked = () => reject(new Error('Close other reader tabs to finish the storage upgrade.'))
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close()
      resolve(request.result)
    }
  })
}

async function transaction<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore, setResult: (result: T) => void) => void,
): Promise<T> {
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode)
    let result: T
    run(tx.objectStore(storeName), (value) => { result = value })
    tx.oncomplete = () => { db.close(); resolve(result) }
    tx.onabort = () => { db.close(); reject(tx.error ?? new Error('Browser storage operation was cancelled.')) }
  })
}

export function listBooks(): Promise<StoredBook[]> {
  return transaction('readonly', (store, set) => {
    const request = store.getAll()
    request.onsuccess = () => set((request.result as StoredBook[]).map(normalizeBook))
  })
}

export function getBook(id: string): Promise<StoredBook | undefined> {
  return transaction('readonly', (store, set) => {
    const request = store.get(id)
    request.onsuccess = () => {
      const book = request.result as StoredBook | undefined
      set(book ? normalizeBook(book) : undefined)
    }
  })
}

export function addBook(book: StoredBook): Promise<StoredBook> {
  return transaction('readwrite', (store, set) => {
    const request = store.get(book.id)
    request.onsuccess = () => {
      if (request.result) {
        const existing = normalizeBook(request.result as StoredBook)
        const updated = book.sourceUrl ? { ...existing, sourceUrl: book.sourceUrl } : existing
        if (book.sourceUrl && book.sourceUrl !== existing.sourceUrl) store.put(updated)
        set(updated)
      } else {
        store.add(book)
        set(book)
      }
    }
  })
}

export function removeBook(id: string): Promise<void> {
  return transaction('readwrite', (store, set) => {
    store.delete(id)
    set(undefined)
  })
}

function updateBookDetails(id: string, details: Pick<StoredBook, 'lastOpenedAt' | 'pinned'>): Promise<StoredBook> {
  return transaction('readwrite', (store, set) => {
    const request = store.get(id)
    request.onsuccess = () => {
      const book = request.result as StoredBook | undefined
      if (!book) {
        store.transaction.abort()
        return
      }
      const updated = { ...normalizeBook(book), ...details }
      store.put(updated)
      set(updated)
    }
  })
}

export function markBookOpened(id: string): Promise<StoredBook> {
  return updateBookDetails(id, { lastOpenedAt: Date.now() })
}

export function setBookPinned(id: string, pinned: boolean): Promise<StoredBook> {
  return updateBookDetails(id, { pinned })
}

export function saveReadingPlace(id: string, chapter: number, bookmark?: SavedBookmark): Promise<StoredBook> {
  return transaction('readwrite', (store, set) => {
    const request = store.get(id)
    request.onsuccess = () => {
      const book = request.result as StoredBook | undefined
      if (!book) {
        store.transaction.abort()
        return
      }
      const current = normalizeBook(book)
      const updated = {
        ...current,
        chapter,
        ...(chapter !== current.chapter ? { scrollY: 0 } : {}),
        ...(bookmark ? { bookmarks: [...(current.bookmarks ?? []), bookmark] } : {}),
      }
      store.put(updated)
      set(updated)
    }
  })
}

export function saveScrollPosition(id: string, chapter: number, scrollY: number): Promise<void> {
  if (!Number.isFinite(scrollY) || scrollY < 0) return Promise.reject(new Error('Invalid reading position.'))
  return transaction('readwrite', (store, set) => {
    const request = store.get(id)
    request.onsuccess = () => {
      const book = request.result as StoredBook | undefined
      if (!book) {
        store.transaction.abort()
        return
      }
      if (book.chapter === chapter) store.put({ ...book, scrollY })
      set(undefined)
    }
  })
}

export function removeBookmark(id: string, bookmarkId: string): Promise<StoredBook> {
  return transaction('readwrite', (store, set) => {
    const request = store.get(id)
    request.onsuccess = () => {
      const book = request.result as StoredBook | undefined
      if (!book) {
        store.transaction.abort()
        return
      }
      const current = normalizeBook(book)
      const updated = { ...current, bookmarks: (current.bookmarks ?? []).filter((bookmark) => bookmark.id !== bookmarkId) }
      store.put(updated)
      set(updated)
    }
  })
}
