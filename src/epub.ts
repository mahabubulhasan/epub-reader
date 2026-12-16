import createDOMPurify from 'dompurify'
import { loadEpubBook } from 'epubix'
import { validateArchive } from './archive'
import { makeChapters, readContents, resolveBookHref } from './navigation'
import type { ContentsEntry, OpenBook, Section, StoredBook } from './types'

function decodeBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value)
  const result = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) result[index] = binary.charCodeAt(index)
  return result
}

function imageBlob(type: string, value: string | ArrayBuffer): Blob | undefined {
  const bytes = typeof value === 'string' ? decodeBase64(value) : new Uint8Array(value)
  if (type === 'image/svg+xml') {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    const purifier = createDOMPurify(window)
    const clean = purifier.sanitize(text, {
      USE_PROFILES: { svg: true },
      FORBID_TAGS: ['style', 'script', 'foreignObject', 'image'],
      FORBID_ATTR: ['style', 'href', 'xlink:href', 'src'],
    })
    if (!clean.includes('<svg')) return undefined
    return new Blob([clean], { type })
  }
  const signature = [...bytes.slice(0, 12)]
  const valid = (type === 'image/png' && signature.slice(0, 8).join(',') === '137,80,78,71,13,10,26,10') ||
    (type === 'image/jpeg' && signature.slice(0, 3).join(',') === '255,216,255') ||
    (type === 'image/gif' && new TextDecoder().decode(bytes.slice(0, 6)).startsWith('GIF8')) ||
    (type === 'image/webp' && new TextDecoder().decode(bytes.slice(0, 4)) === 'RIFF' &&
      new TextDecoder().decode(bytes.slice(8, 12)) === 'WEBP')
  return valid ? new Blob([Uint8Array.from(bytes)], { type }) : undefined
}

export async function inspectBook(file: File | Blob, fileName = 'Untitled EPUB'): Promise<{
  id: string
  model: OpenBook
  stored: StoredBook
}> {
  if (!crypto.subtle) throw new Error('Opening EPUBs requires HTTPS or localhost in a supported browser.')
  const archive = await validateArchive(file)
  const book = await loadEpubBook(archive.bytes)
  const expectedSections = archive.packageDocument.querySelectorAll('spine > itemref').length
  if (!book.chapters.length || book.chapters.length !== expectedSections) {
    throw new Error('The EPUB has missing or unsupported reading-order sections.')
  }
  const sections: Section[] = book.chapters.map((chapter) => ({
    path: resolveBookHref(archive.packagePath, chapter.href).path,
    content: chapter.content,
  }))
  const warnings = [...archive.warnings]
  let contents: ContentsEntry[]
  try {
    contents = await readContents(archive.zip, archive.packagePath, archive.packageDocument)
  } catch (error) {
    warnings.push(`The table of contents could not be used: ${error instanceof Error ? error.message : String(error)}`)
    contents = []
  }
  const { chapters, usesFallback } = makeChapters(sections, contents)
  if (usesFallback) {
    warnings.push('Reading-order sections are used because the table of contents does not define usable chapter boundaries.')
    contents = sections.map((section, index) => ({
      title: `Section ${index + 1}`,
      path: section.path,
      fragment: '',
      children: [],
    }))
  }

  const resources: OpenBook['resources'] = new Map()
  const styles: string[] = []
  let cover: Blob | undefined
  const items = [...archive.packageDocument.querySelectorAll('manifest > item')]
  const coverId = archive.packageDocument.querySelector("metadata meta[name='cover']")?.getAttribute('content')
  for (const item of items) {
    const id = item.getAttribute('id')
    const href = item.getAttribute('href')
    if (!id || !href) continue
    const resource = book.resources[id]
    if (!resource) continue
    if (resource.type === 'text/css' && typeof resource.content === 'string') {
      styles.push(resource.content)
      continue
    }
    if (!resource.type.startsWith('image/')) continue
    const image = imageBlob(resource.type, resource.content)
    if (!image) {
      warnings.push(`An unsupported or invalid image was omitted: ${href}`)
      continue
    }
    const path = resolveBookHref(archive.packagePath, href).path
    resources.set(path, { type: resource.type, data: image })
    if (id === coverId || item.getAttribute('properties')?.split(/\s+/).includes('cover-image')) cover = image
  }
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))
  const id = [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  const title = book.metadata.title?.trim() || fileName.replace(/\.epub$/i, '')
  const model: OpenBook = { title, sections, contents, chapters, resources, styles, usesFallback, warnings }
  const stored: StoredBook = {
    id,
    title,
    author: book.metadata.author?.trim(),
    file,
    cover,
    chapter: 0,
  }
  return { id, model, stored }
}
