import { MAX_COMPRESSED } from './archive'

export async function fetchRemoteBook(value: string): Promise<{ file: Blob; name: string; url: string }> {
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    throw new Error('Enter a valid HTTP or HTTPS EPUB URL.')
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('Enter an HTTP or HTTPS EPUB URL without embedded credentials.')
  }
  url.hash = ''
  let response: Response
  try {
    response = await fetch(url.href, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' })
  } catch {
    throw new Error('Could not fetch the EPUB. Check the URL, network connection, and whether the host permits cross-origin access (CORS).')
  }
  if (!response.ok) throw new Error(`The EPUB host returned HTTP ${response.status}.`)
  const length = response.headers.get('content-length')
  if (length && Number(length) > MAX_COMPRESSED) {
    await response.body?.cancel()
    throw new Error('The EPUB exceeds the 50 MiB file limit.')
  }
  if (!response.body) throw new Error('The EPUB response has no readable body.')
  const reader = response.body.getReader()
  const chunks: BlobPart[] = []
  let size = 0
  try {
    while (true) {
      const { done, value: chunk } = await reader.read()
      if (done) break
      size += chunk.byteLength
      if (size > MAX_COMPRESSED) {
        await reader.cancel()
        throw new Error('The EPUB exceeds the 50 MiB file limit.')
      }
      chunks.push(Uint8Array.from(chunk))
    }
  } finally {
    reader.releaseLock()
  }
  return { file: new Blob(chunks, { type: 'application/epub+zip' }), name: url.pathname.split('/').pop() || 'Untitled EPUB', url: url.href }
}
