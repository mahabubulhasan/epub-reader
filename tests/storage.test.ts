import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { addBook, getBook, listBooks, markBookOpened, removeBook, removeBookmark, saveReadingPlace, saveScrollPosition, setBookPinned } from '../src/storage'
import type { StoredBook } from '../src/types'

describe('local library', () => {
  it('keeps one copy of a reimported file and retains its saved place', async () => {
    const book: StoredBook = { id: 'same-file', title: 'Book', file: new Blob(['book']), chapter: 0 }
    await addBook(book)
    await saveReadingPlace(book.id, 2, { id: 'one', chapter: 2, selected: 'passage', before: '', after: '' })
    const existing = await addBook(book)
    expect(existing.chapter).toBe(2)
    expect(existing.bookmarks?.[0]?.selected).toBe('passage')
    expect((await listBooks()).filter((item) => item.id === book.id)).toHaveLength(1)
    await removeBook(book.id)
    expect((await listBooks()).find((item) => item.id === book.id)).toBeUndefined()
  })

  it('associates a remote URL with an existing book without losing reading state', async () => {
    const book: StoredBook = { id: 'remote-duplicate', title: 'Book', file: new Blob(['book']), chapter: 0 }
    await addBook(book)
    try {
      await saveReadingPlace(book.id, 2, { id: 'one', chapter: 2, selected: 'passage', before: '', after: '' })
      await setBookPinned(book.id, true)
      await addBook({ ...book, sourceUrl: 'https://example.com/book.epub' })
      expect(await getBook(book.id)).toMatchObject({
        sourceUrl: 'https://example.com/book.epub', chapter: 2, pinned: true,
        bookmarks: [{ id: 'one', selected: 'passage' }],
      })
    } finally {
      await removeBook(book.id)
    }
  })

  it('retains existing bookmarks and removes only the chosen bookmark across reloads', async () => {
    const book: StoredBook = {
      id: 'bookmarks', title: 'Book', file: new Blob(['book']), chapter: 0,
      bookmark: { chapter: 0, selected: 'old passage', before: '', after: '' },
    }
    await addBook(book)
    const updated = await saveReadingPlace(book.id, 1, {
      id: 'new', chapter: 1, selected: 'new passage', before: '', after: '',
    })
    expect(updated.bookmarks?.map((mark) => mark.selected)).toEqual(['old passage', 'new passage'])
    await removeBookmark(book.id, 'legacy')
    const saved = (await listBooks()).find((item) => item.id === book.id)!
    expect(saved.chapter).toBe(1)
    expect(saved.bookmarks?.map((mark) => mark.selected)).toEqual(['new passage'])
    expect(saved.bookmark).toBeUndefined()
    await removeBook(book.id)
  })

  it('rejects bookmark removal for a missing book', async () => {
    await expect(removeBookmark('missing-book', 'missing-mark')).rejects.toThrow()
  })

  it('removes a legacy bookmark without resurrecting it on reload', async () => {
    const book: StoredBook = {
      id: 'legacy-book', title: 'Book', file: new Blob(['book']), chapter: 0,
      bookmark: { chapter: 0, selected: 'old passage', before: '', after: '' },
    }
    await addBook(book)
    expect((await listBooks()).find((item) => item.id === book.id)?.bookmarks?.[0]?.id).toBe('legacy')
    await removeBookmark(book.id, 'legacy')
    const saved = (await listBooks()).find((item) => item.id === book.id)!
    expect(saved.bookmarks).toEqual([])
    expect(saved.bookmark).toBeUndefined()
    await removeBook(book.id)
  })

  it('persists the scroll position for its chapter without overwriting a newer chapter', async () => {
    const book: StoredBook = { id: 'position', title: 'Book', file: new Blob(['book']), chapter: 0 }
    await addBook(book)
    await saveScrollPosition(book.id, 0, 420)
    expect(await getBook(book.id)).toMatchObject({ chapter: 0, scrollY: 420 })
    await saveReadingPlace(book.id, 1)
    await saveScrollPosition(book.id, 0, 900)
    expect(await getBook(book.id)).toMatchObject({ chapter: 1, scrollY: 0 })
    await saveScrollPosition(book.id, 1, 180)
    await saveReadingPlace(book.id, 1, { id: 'mark', chapter: 1, selected: 'text', before: '', after: '' })
    expect(await getBook(book.id)).toMatchObject({ chapter: 1, scrollY: 180 })
    await removeBook(book.id)
  })

  it('persists pin and open details without losing reading state or legacy bookmarks', async () => {
    const book: StoredBook = {
      id: 'details', title: 'Book', file: new Blob(['book']), chapter: 2, scrollY: 100,
      bookmark: { chapter: 2, selected: 'text', before: '', after: '' },
    }
    await addBook(book)
    try {
      await setBookPinned(book.id, true)
      const opened = await markBookOpened(book.id)
      expect(opened.lastOpenedAt).toEqual(expect.any(Number))
      expect(await getBook(book.id)).toMatchObject({
        pinned: true, lastOpenedAt: opened.lastOpenedAt, chapter: 2, scrollY: 100,
        bookmarks: [{ id: 'legacy', selected: 'text' }],
      })
      await setBookPinned(book.id, false)
      expect(await getBook(book.id)).toMatchObject({ pinned: false, lastOpenedAt: opened.lastOpenedAt })
    } finally {
      await removeBook(book.id)
    }
    await expect(setBookPinned(book.id, true)).rejects.toThrow()
    await expect(markBookOpened(book.id)).rejects.toThrow()
  })
})
