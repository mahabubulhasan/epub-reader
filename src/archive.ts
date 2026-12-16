import { BlobReader, ZipReader } from '@zip.js/zip.js'
import JSZip from 'jszip'
import { resolveBookHref } from './navigation'

export const MAX_COMPRESSED = 50 * 1024 * 1024
export const MAX_EXPANDED = 250 * 1024 * 1024

export interface ValidatedArchive {
  bytes: ArrayBuffer
  zip: JSZip
  packagePath: string
  packageDocument: Document
  warnings: string[]
}

function parseXml(text: string, label: string): Document {
  const document = new DOMParser().parseFromString(text, 'application/xml')
  if (document.querySelector('parsererror')) throw new Error(`Invalid ${label}.`)
  return document
}

function validPath(path: string): boolean {
  return !!path && !path.startsWith('/') && !path.includes('\\') &&
    !path.includes('\0') && !path.split('/').some((part) => part === '.' || part === '..')
}

export async function validateArchive(file: Blob): Promise<ValidatedArchive> {
  if (file.size > MAX_COMPRESSED) throw new Error('The EPUB exceeds the 50 MiB file limit.')
  const reader = new ZipReader(new BlobReader(file), { useWebWorkers: false })
  const safe = new JSZip()
  const sizes = new Map<string, number>()
  let expanded = 0
  try {
    for (const entry of await reader.getEntries()) {
      if (entry.directory) continue
      if (!validPath(entry.filename) || sizes.has(entry.filename)) {
        throw new Error('The EPUB contains an unsafe or duplicate archive path.')
      }
      if (entry.encrypted) throw new Error('Encrypted EPUB files are not supported.')
      const chunks: ArrayBuffer[] = []
      let size = 0
      await entry.getData(new WritableStream<Uint8Array>({
        write(chunk) {
          if (expanded + chunk.byteLength > MAX_EXPANDED) {
            throw new Error('The EPUB exceeds the 250 MiB expanded size limit.')
          }
          expanded += chunk.byteLength
          size += chunk.byteLength
          chunks.push(Uint8Array.from(chunk).buffer)
        },
      }), { useWebWorkers: false, checkSignature: true })
      sizes.set(entry.filename, size)
      safe.file(entry.filename, new Blob(chunks).arrayBuffer())
    }
  } finally {
    await reader.close()
  }

  const bytes = await safe.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' })
  const zip = await JSZip.loadAsync(bytes)
  let used = 0
  const charge = (path: string) => {
    const size = sizes.get(path)
    if (size === undefined) throw new Error(`The EPUB is missing ${path}.`)
    used += size
    if (used > MAX_EXPANDED) throw new Error('Repeated EPUB content exceeds the 250 MiB expanded size limit.')
  }
  const readXml = async (path: string, label: string) => {
    charge(path)
    const entry = zip.file(path)
    if (!entry) throw new Error(`The EPUB is missing ${label}.`)
    return parseXml(await entry.async('text'), label)
  }

  const container = await readXml('META-INF/container.xml', 'container metadata')
  charge('META-INF/container.xml')
  const packagePath = container.querySelector('rootfile')?.getAttribute('full-path')
  if (!packagePath || !validPath(packagePath)) throw new Error('The EPUB has an invalid package path.')
  const packageDocument = await readXml(packagePath, 'package metadata')
  charge(packagePath)
  charge(packagePath)
  const folder = packagePath.slice(0, packagePath.lastIndexOf('/') + 1)
  const manifest = new Map<string, { path: string; href: string; type: string; properties: string }>()
  for (const item of packageDocument.querySelectorAll('manifest > item')) {
    const id = item.getAttribute('id')
    const href = item.getAttribute('href')
    if (id && href) {
      if (manifest.has(id) || id === '__proto__' || Object.hasOwn(Object.prototype, id)) {
        throw new Error('The EPUB contains an unsafe or duplicate manifest identifier.')
      }
      manifest.set(id, {
        path: folder + href,
        href,
        type: item.getAttribute('media-type') ?? '',
        properties: item.getAttribute('properties') ?? '',
      })
    }
  }
  for (const item of packageDocument.querySelectorAll('spine > itemref')) {
    const entry = manifest.get(item.getAttribute('idref') ?? '')
    if (entry && zip.file(entry.path)) charge(entry.path)
  }
  for (const entry of manifest.values()) {
    if ((entry.type.startsWith('image') || entry.type === 'text/css') && zip.file(entry.path)) charge(entry.path)
  }
  const ncx = [...manifest.values()].find((item) => item.type === 'application/x-dtbncx+xml')
  const nav = [...manifest.values()].find((item) => item.properties.split(/\s+/).includes('nav'))
  if (ncx && zip.file(ncx.path)) charge(ncx.path)
  const contents = nav ?? ncx
  if (contents) {
    const resolved = resolveBookHref(packagePath, contents.href).path
    if (zip.file(resolved)) charge(resolved)
  }
  const coverId = packageDocument.querySelector("metadata meta[name='cover']")?.getAttribute('content')
  const cover = coverId ? manifest.get(coverId) : undefined
  if (cover && zip.file(cover.path)) charge(cover.path)

  const warnings: string[] = []
  if (zip.file('META-INF/encryption.xml')) {
    const encryption = await readXml('META-INF/encryption.xml', 'encryption metadata')
    for (const method of encryption.getElementsByTagNameNS('*', 'EncryptionMethod')) {
      const algorithm = method.getAttribute('Algorithm')
      if (algorithm !== 'http://www.idpf.org/2008/embedding' &&
          algorithm !== 'http://ns.adobe.com/pdf/enc#RC') {
        throw new Error('DRM-protected or encrypted EPUB files are not supported.')
      }
      warnings.push('Some embedded fonts are protected and may not display.')
    }
  }
  return { bytes, zip, packagePath, packageDocument, warnings }
}
