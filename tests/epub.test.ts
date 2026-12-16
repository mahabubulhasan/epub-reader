import { beforeAll, describe, expect, it, vi } from 'vitest'
import { Blob as NodeBlob } from 'node:buffer'
import { webcrypto } from 'node:crypto'
import { inspectBook } from '../src/epub'
import { MAX_COMPRESSED, validateArchive } from '../src/archive'
import { findBookFragment, renderChapter } from '../src/content'
import { makeEpub } from './fixtures'

beforeAll(() => {
  vi.stubGlobal('Blob', NodeBlob)
  vi.stubGlobal('crypto', webcrypto)
})

describe('EPUB import', () => {
  it.each([2, 3] as const)('loads EPUB %s contents and retains reading order', async (version) => {
    const bytes = await makeEpub({ version })
    const { model, stored } = await inspectBook(new Blob([bytes]), 'book.epub')
    expect(stored.title).toBe('Test Book')
    expect(model.usesFallback).toBe(false)
    expect(model.contents.map((entry) => entry.title)).toEqual(['First', 'Second'])
    expect(model.contents[0]?.children[0]?.title).toBe('Part')
    const target = model.contents[0]!.children[0]!
    const rendered = renderChapter(model, model.chapters[0]!, false).content
    const section = rendered.querySelector('[data-book-section]')
    expect(section?.getAttribute('data-book-section')).toBe(target.path)
    expect(section && findBookFragment(section, target.fragment)?.textContent).toContain('First passage')
    expect(model.chapters[0]).toMatchObject({ startSection: 0, startFragment: 'first', endSection: 0, endFragment: 'second' })
    expect(model.chapters[1]).toMatchObject({ startSection: 0, startFragment: 'second', endSection: 2 })
    expect(model.sections[1]?.content).toContain('Second chapter continuation')
    expect(stored.cover).toBeInstanceOf(Blob)
  })

  it('rejects compressed files larger than the agreed limit', async () => {
    await expect(validateArchive(new Blob([new Uint8Array(MAX_COMPRESSED + 1)]))).rejects.toThrow('50 MiB')
  })

  it('rejects archive traversal and protected books', async () => {
    await expect(validateArchive(new Blob([await makeEpub({ unsafePath: true })]))).rejects.toThrow(/unsafe/i)
    await expect(validateArchive(new Blob([await makeEpub({ drm: true })]))).rejects.toThrow('DRM')
  })

  it('rejects books that amplify extraction through repeated spine references', async () => {
    const bytes = await makeEpub({ repeats: 260, textSize: 1024 * 1024 })
    await expect(validateArchive(new Blob([bytes]))).rejects.toThrow('Repeated EPUB content')
  })
})
