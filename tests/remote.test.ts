import { afterEach, expect, it, vi } from 'vitest'
import { MAX_COMPRESSED } from '../src/archive'
import { fetchRemoteBook } from '../src/remote'

afterEach(() => vi.unstubAllGlobals())

it('fetches HTTP URLs without credentials or a referrer', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response('book'))
  vi.stubGlobal('fetch', fetchMock)
  const result = await fetchRemoteBook(' https://example.com/book.epub?version=1#fragment ')
  expect(result).toMatchObject({ name: 'book.epub', url: 'https://example.com/book.epub?version=1' })
  expect(result.file.size).toBe(4)
  expect(fetchMock).toHaveBeenCalledWith(result.url, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' })
})

it('rejects invalid URLs, HTTP failures, and inaccessible hosts', async () => {
  const fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
  await expect(fetchRemoteBook('file:///book.epub')).rejects.toThrow('HTTP or HTTPS')
  await expect(fetchRemoteBook('https://user:pass@example.com/book.epub')).rejects.toThrow('credentials')
  expect(fetchMock).not.toHaveBeenCalled()
  fetchMock.mockResolvedValueOnce(new Response('', { status: 404 }))
  await expect(fetchRemoteBook('https://example.com/book.epub')).rejects.toThrow('HTTP 404')
  fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
  await expect(fetchRemoteBook('https://example.com/book.epub')).rejects.toThrow('CORS')
})

it('enforces the size limit even when the response omits its length', async () => {
  const cancel = vi.fn()
  const body = new ReadableStream<Uint8Array>({
    start(controller) { controller.enqueue(new Uint8Array(MAX_COMPRESSED + 1)) },
    cancel,
  })
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body)))
  await expect(fetchRemoteBook('https://example.com/book.epub')).rejects.toThrow('50 MiB')
  expect(cancel).toHaveBeenCalledOnce()
})
