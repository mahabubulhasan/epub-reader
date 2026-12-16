import type { Bookmark, StoredBook } from './types'

const databaseName = 'local-epub-library'
const storeName = 'books'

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
    request.onsuccess = () => set(request.result as StoredBook[])
  })
}

export function addBook(book: StoredBook): Promise<StoredBook> {
  return transaction('readwrite', (store, set) => {
    const request = store.get(book.id)
    request.onsuccess = () => {
      if (request.result) {
        set(request.result as StoredBook)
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

export function saveReadingPlace(id: string, chapter: number, bookmark?: Bookmark): Promise<StoredBook> {
  return transaction('readwrite', (store, set) => {
    const request = store.get(id)
    request.onsuccess = () => {
      const book = request.result as StoredBook | undefined
      if (!book) {
        store.transaction.abort()
        return
      }
      const updated = { ...book, chapter, ...(bookmark ? { bookmark } : {}) }
      store.put(updated)
      set(updated)
    }
  })
}
