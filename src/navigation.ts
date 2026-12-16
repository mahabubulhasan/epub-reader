import type JSZip from 'jszip'
import type { ChapterBoundary, ContentsEntry, Section } from './types'

const origin = 'https://epub.invalid/'

export function resolveBookHref(basePath: string, href: string): { path: string; fragment: string } {
  const url = new URL(href, new URL(basePath, origin))
  if (url.origin !== new URL(origin).origin || url.search) throw new Error('External book links are not supported.')
  return { path: decodeURIComponent(url.pathname.slice(1)), fragment: decodeURIComponent(url.hash.slice(1)) }
}

function parseDocument(text: string, type: DOMParserSupportedType): Document {
  const document = new DOMParser().parseFromString(text, type)
  if (document.querySelector('parsererror')) throw new Error('The table of contents is invalid.')
  return document
}

export async function readContents(zip: JSZip, packagePath: string, opf: Document): Promise<ContentsEntry[]> {
  const items = [...opf.querySelectorAll('manifest > item')]
  const nav = items.find((item) => item.getAttribute('properties')?.split(/\s+/).includes('nav'))
  const ncx = items.find((item) => item.getAttribute('media-type') === 'application/x-dtbncx+xml')
  const item = nav ?? ncx
  if (!item) return []
  const href = item.getAttribute('href')
  if (!href) throw new Error('The table of contents has no path.')
  const { path } = resolveBookHref(packagePath, href)
  const file = zip.file(path)
  if (!file) throw new Error('The table of contents file is missing.')
  const document = parseDocument(await file.async('text'), nav ? 'application/xhtml+xml' : 'application/xml')

  if (nav) {
    const element = [...document.getElementsByTagNameNS('*', 'nav')].find((candidate) =>
      candidate.getAttributeNS('http://www.idpf.org/2007/ops', 'type')?.split(/\s+/).includes('toc') ||
      candidate.getAttribute('role') === 'doc-toc',
    )
    const root = element && [...element.children].find((child) => child.localName === 'ol')
    if (!root) return []
    const parseList = (list: Element): ContentsEntry[] => [...list.children]
      .filter((child) => child.localName === 'li')
      .map((child) => {
        const anchor = [...child.children].find((part) => part.localName === 'a')
        const nested = [...child.children].find((part) => part.localName === 'ol')
        const target = anchor?.getAttribute('href')
        if (!anchor || !target) throw new Error('The table of contents has an unsupported entry.')
        return {
          title: anchor.textContent?.trim() || 'Untitled',
          ...resolveBookHref(path, target),
          children: nested ? parseList(nested) : [],
        }
      })
    return parseList(root)
  }

  const navMap = document.getElementsByTagNameNS('*', 'navMap')[0]
  if (!navMap) return []
  const parsePoints = (parent: Element): ContentsEntry[] => [...parent.children]
    .filter((child) => child.localName === 'navPoint')
    .map((point) => {
      const label = [...point.children].find((child) => child.localName === 'navLabel')
      const content = [...point.children].find((child) => child.localName === 'content')
      const target = content?.getAttribute('src')
      if (!target) throw new Error('The table of contents has an unsupported entry.')
      return {
        title: label?.textContent?.trim() || 'Untitled',
        ...resolveBookHref(path, target),
        children: parsePoints(point),
      }
    })
  return parsePoints(navMap)
}

export function makeChapters(
  sections: Section[],
  contents: ContentsEntry[],
): { chapters: ChapterBoundary[]; usesFallback: boolean } {
  const fallback = () => ({
    usesFallback: true,
    chapters: sections.map((_, index) => ({
      title: `Section ${index + 1}`,
      startSection: index,
      startFragment: '',
      endSection: index + 1,
      endFragment: '',
    })),
  })
  if (!contents.length) return fallback()
  const docs = sections.map((section) => parseDocument(section.content, 'application/xhtml+xml'))
  const positions = contents.map((entry) => {
    const section = sections.findIndex((part) => part.path === entry.path)
    if (section < 0) return null
    const document = docs[section]
    if (!document) return null
    if (!entry.fragment) return { section, order: -1, fragment: '' }
    const elements = [...document.querySelectorAll('[id], a[name]')]
    const matches = elements.filter((element) =>
      element.id === entry.fragment || element.getAttribute('name') === entry.fragment,
    )
    if (matches.length !== 1) return null
    return { section, order: elements.indexOf(matches[0]!), fragment: entry.fragment }
  })
  for (let index = 0; index < positions.length; index++) {
    const current = positions[index]
    const previous = positions[index - 1]
    if (!current || (previous && (current.section < previous.section ||
      (current.section === previous.section && current.order <= previous.order)))) return fallback()
  }
  return {
    usesFallback: false,
    chapters: contents.map((entry, index) => {
      const start = positions[index]!
      const end = positions[index + 1]
      return {
        title: entry.title,
        startSection: start.section,
        startFragment: start.fragment,
        endSection: end?.section ?? sections.length,
        endFragment: end?.fragment ?? '',
      }
    }),
  }
}
