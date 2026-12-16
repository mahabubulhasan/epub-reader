import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { addBook, listBooks, removeBook, saveReadingPlace } from '../src/storage'
import type { StoredBook } from '../src/types'

describe('local library', () => {
  it('keeps one copy of a reimported file and retains its saved place', async () => {
    const book: StoredBook = { id: 'same-file', title: 'Book', file: new Blob(['book']), chapter: 0 }
    await addBook(book)
    await saveReadingPlace(book.id, 2, { chapter: 2, selected: 'passage', before: '', after: '' })
    const existing = await addBook(book)
    expect(existing.chapter).toBe(2)
    expect(existing.bookmark?.selected).toBe('passage')
    expect((await listBooks()).filter((item) => item.id === book.id)).toHaveLength(1)
    await removeBook(book.id)
    expect((await listBooks()).find((item) => item.id === book.id)).toBeUndefined()
  })
})
