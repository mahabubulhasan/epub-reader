import createDOMPurify from 'dompurify'
import postcss from 'postcss'
import { resolveBookHref } from './navigation'
import type { ChapterBoundary, OpenBook } from './types'

const allowedProperties = new Set([
  'color', 'background-color', 'font-family', 'font-size', 'font-style', 'font-weight',
  'line-height', 'letter-spacing', 'text-align', 'text-decoration', 'text-indent',
  'white-space', 'word-break', 'overflow-wrap', 'margin', 'margin-top', 'margin-bottom',
  'margin-left', 'margin-right', 'padding', 'padding-top', 'padding-bottom',
  'padding-left', 'padding-right', 'border', 'border-color', 'border-style',
  'border-width', 'border-collapse', 'vertical-align', 'width', 'height', 'max-width',
])

export function filterStyles(styles: string[], darkMode = false): { css: string; dropped: boolean } {
  let dropped = false
  const output: string[] = []
  for (const text of styles) {
    let root
    try {
      root = postcss.parse(text)
    } catch (error) {
      throw new Error('A book stylesheet could not be parsed.', { cause: error })
    }
    root.walkAtRules((rule) => { dropped = true; rule.remove() })
    root.walkComments((comment) => { comment.remove() })
    root.walkRules((rule) => {
      if (!/^[\w\s.#>+~,:*-]+$/.test(rule.selector) || rule.parent?.type !== 'root') {
        dropped = true
        rule.remove()
        return
      }
      rule.selector = `.book-content :is(${rule.selector})`
      rule.walkDecls((declaration) => {
        if (!allowedProperties.has(declaration.prop.toLowerCase()) ||
            !/^[\w\s#.,%+-]+$/.test(declaration.value)) {
          dropped = true
          declaration.remove()
        } else if (darkMode && ['color', 'background-color'].includes(declaration.prop.toLowerCase())) {
          declaration.remove()
        }
      })
      if (!rule.nodes.length) rule.remove()
    })
    output.push(root.toString())
  }
  return { css: output.join('\n'), dropped }
}

export function findBookFragment(root: ParentNode, id: string): Element | undefined {
  return [...root.querySelectorAll('[data-book-id], a[data-book-name]')].find((element) =>
    element.getAttribute('data-book-id') === id || element.getAttribute('data-book-name') === id,
  )
}

function cleanSection(
  html: string,
  sectionPath: string,
  resources: OpenBook['resources'],
  urls: string[],
): DocumentFragment {
  const purifier = createDOMPurify(window)
  const assets = new Map<string, Blob>()
  purifier.addHook('beforeSanitizeAttributes', (node) => {
    if (!(node instanceof Element)) return
    node.removeAttribute('data-book-asset')
    node.removeAttribute('data-book-section')
    node.removeAttribute('data-book-id')
    node.removeAttribute('data-book-name')
    const id = node.getAttribute('id')
    const name = node.localName.toLowerCase() === 'a' ? node.getAttribute('name') : null
    if (id) node.setAttribute('data-book-id', id)
    if (name) node.setAttribute('data-book-name', name)
    if (node.localName.toLowerCase() !== 'img') return
    const source = node.getAttribute('src')
    if (!source) return
    try {
      const { path } = resolveBookHref(sectionPath, source)
      const asset = resources.get(path)
      if (asset) {
        const key = String(assets.size)
        assets.set(key, asset.data)
        node.setAttribute('data-book-asset', key)
      }
    } catch (error) {
      console.warn('An external or invalid EPUB image was blocked.', error)
    }
  })
  const fragment = purifier.sanitize(html, {
    RETURN_DOM_FRAGMENT: true,
    USE_PROFILES: { html: true, svg: true },
    FORBID_TAGS: ['style', 'script', 'form', 'input', 'button', 'textarea', 'select', 'iframe', 'object', 'embed', 'foreignObject', 'image'],
    FORBID_ATTR: ['style', 'src', 'srcset', 'href', 'xlink:href'],
    ADD_ATTR: ['data-book-asset'],
  })
  if (!fragment) throw new Error('The chapter could not be sanitized.')
  for (const element of fragment.querySelectorAll('*')) {
    for (const attribute of [...element.attributes]) {
      if (/url\s*\(/i.test(attribute.value) && !/^url\(#[\w-]+\)$/i.test(attribute.value)) {
        element.removeAttribute(attribute.name)
      }
    }
  }
  for (const image of fragment.querySelectorAll('img[data-book-asset]')) {
    const asset = assets.get(image.getAttribute('data-book-asset') ?? '')
    image.removeAttribute('data-book-asset')
    if (asset) {
      const url = URL.createObjectURL(asset)
      urls.push(url)
      image.setAttribute('src', url)
    }
  }
  return fragment
}

export function renderChapter(
  book: OpenBook,
  chapter: ChapterBoundary,
  textOnly: boolean,
): { content: DocumentFragment; urls: string[] } {
  const result = document.createDocumentFragment()
  const urls: string[] = []
  try {
    const last = Math.min(chapter.endSection, book.sections.length - 1)
    for (let index = chapter.startSection; index <= last; index++) {
      if (index === chapter.endSection && !chapter.endFragment) break
      const section = book.sections[index]
      if (!section) throw new Error('The chapter refers to a missing section.')
      const fragment = cleanSection(section.content, section.path, book.resources, urls)
      const range = document.createRange()
      range.selectNodeContents(fragment)
      if (index === chapter.startSection && chapter.startFragment) {
        const start = findBookFragment(fragment, chapter.startFragment)
        if (!start) throw new Error('The chapter start could not be restored after cleaning.')
        range.setStartBefore(start)
      }
      if (index === chapter.endSection && chapter.endFragment) {
        const end = findBookFragment(fragment, chapter.endFragment)
        if (!end) throw new Error('The chapter end could not be restored after cleaning.')
        range.setEndBefore(end)
      }
      const part = range.cloneContents()
      if (textOnly) {
        for (const visual of part.querySelectorAll('table, figure, img, svg, canvas, [role="img"]')) visual.remove()
      }
      const wrapper = document.createElement('section')
      wrapper.dataset.bookSection = section.path
      wrapper.append(part)
      result.append(wrapper)
    }
    return { content: result, urls }
  } catch (error) {
    for (const url of urls) URL.revokeObjectURL(url)
    throw error
  }
}
