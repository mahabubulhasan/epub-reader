import 'fake-indexeddb/auto'
import { act, createElement, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../src/App'

describe('appearance preference', () => {
  afterEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('switches modes and restores the selected mode after reopening', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    localStorage.clear()
    const container = document.createElement('div')
    document.body.append(container)
    let root = createRoot(container)
    const settle = () => new Promise((resolve) => setTimeout(resolve, 20))
    try {
      act(() => root.render(createElement(StrictMode, null, createElement(App))))
      await act(settle)
      const toggle = () => container.querySelector<HTMLButtonElement>('[aria-label="Dark mode"]')!
      expect(container.querySelector('.app')?.getAttribute('data-theme')).toBe('light')
      act(() => toggle().click())
      expect(toggle().getAttribute('aria-pressed')).toBe('true')
      expect(container.querySelector('.app')?.getAttribute('data-theme')).toBe('dark')
      expect(localStorage.getItem('epub-reader-theme')).toBe('dark')
      act(() => root.unmount())
      root = createRoot(container)
      act(() => root.render(createElement(StrictMode, null, createElement(App))))
      await act(settle)
      expect(container.querySelector('.app')?.getAttribute('data-theme')).toBe('dark')
      act(() => toggle().click())
      expect(container.querySelector('.app')?.getAttribute('data-theme')).toBe('light')
      expect(localStorage.getItem('epub-reader-theme')).toBe('light')
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })

  it('reports a storage failure without preventing the theme change', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Storage unavailable') })
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      act(() => root.render(createElement(App)))
      await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
      act(() => container.querySelector<HTMLButtonElement>('[aria-label="Dark mode"]')!.click())
      expect(container.querySelector('.app')?.getAttribute('data-theme')).toBe('dark')
      expect(container.querySelector('[role="alert"]')?.textContent).toContain('Could not save appearance preference')
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })

  it('reports invalid and unsaved translation language preferences', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    localStorage.setItem('epub-reader-translation-language', 'invalid')
    const container = document.createElement('div')
    document.body.append(container)
    const root = createRoot(container)
    try {
      act(() => root.render(createElement(App)))
      await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
      const select = container.querySelector<HTMLSelectElement>('#translation-language')!
      expect(select.value).toBe('bn')
      expect(container.querySelector('.settings-dialog [role="alert"]')?.textContent).toContain('invalid')

      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Storage unavailable') })
      act(() => {
        select.value = 'en'
        select.dispatchEvent(new Event('change', { bubbles: true }))
      })
      expect(select.value).toBe('en')
      expect(container.querySelector('.settings-dialog [role="alert"]')?.textContent).toContain('Could not save translation language')
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })
})
