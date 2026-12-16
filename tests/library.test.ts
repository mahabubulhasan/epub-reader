import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Library } from '../src/components/Library'

describe('library import control', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('opens the file picker and accepts a dropped EPUB through the same control', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const onImport = vi.fn()
    const onError = vi.fn()
    try {
      act(() => root.render(createElement(Library, {
        books: [], busy: false, onImport, onError, onOpen: vi.fn(), onRemove: vi.fn(),
      })))
      const input = container.querySelector<HTMLInputElement>('input[type="file"]')!
      const picker = vi.spyOn(input, 'click').mockImplementation(() => {})
      const button = container.querySelector<HTMLButtonElement>('.drop-zone')!
      act(() => button.click())
      expect(picker).toHaveBeenCalledOnce()

      const file = new File(['book'], 'sample.epub')
      const drop = new Event('drop', { bubbles: true, cancelable: true })
      Object.defineProperty(drop, 'dataTransfer', { value: { files: { length: 1, item: () => file } } })
      act(() => button.dispatchEvent(drop))
      expect(drop.defaultPrevented).toBe(true)
      expect(onImport).toHaveBeenCalledExactlyOnceWith(file)
      expect(onError).not.toHaveBeenCalled()
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })

  it('prevents dropping files while another operation is busy', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    const onImport = vi.fn()
    try {
      act(() => root.render(createElement(Library, {
        books: [], busy: true, onImport, onError: vi.fn(), onOpen: vi.fn(), onRemove: vi.fn(),
      })))
      const button = container.querySelector<HTMLButtonElement>('.drop-zone')!
      const drop = new Event('drop', { bubbles: true, cancelable: true })
      Object.defineProperty(drop, 'dataTransfer', { value: { files: { length: 1, item: () => new File([], 'book.epub') } } })
      act(() => button.dispatchEvent(drop))
      expect(button.disabled).toBe(true)
      expect(drop.defaultPrevented).toBe(true)
      expect(onImport).not.toHaveBeenCalled()
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })
})
