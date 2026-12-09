import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ExperienceBreadcrumbs, SiteFooter } from './SiteChrome.tsx'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
let host: HTMLDivElement
let root: Root

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

it('does not show breadcrumbs on the home entry', () => {
  act(() => root.render(<ExperienceBreadcrumbs route={{ name: 'landing' }} />))
  expect(host.querySelector('nav')).toBeNull()
})

it('links results back to the home entry and identifies the current report', () => {
  act(() => root.render(<ExperienceBreadcrumbs route={{ name: 'results', username: 'mona', year: 2026 }} />))
  expect(host.querySelector('a')?.getAttribute('href')).toBe('#/')
  expect(host.querySelector('[aria-current="page"]')?.textContent).toBe('@mona · 2026')
})

it('shows privacy details under a Frequently asked questions heading', async () => {
  act(() => root.render(<SiteFooter />))
  await vi.dynamicImportSettled()
  await act(async () => {})
  expect(host.textContent).toContain('Frequently asked questions')
  const details = host.querySelector<HTMLDetailsElement>('#wrapped-data-details')
  expect(details).toBeInstanceOf(HTMLDetailsElement)
  expect(details?.querySelector('summary')?.textContent).toBe('Your data stays yours')
  expect(host.querySelectorAll('details')).toHaveLength(6)
  expect(host.textContent).toContain('How to read the stats')
  expect(host.textContent).toContain('Cached in your browser')
  expect(details?.textContent).toContain('Stats are fetched and computed inside your browser tab.')
  expect(host.querySelector('[data-testid="open-saved-button"]')).toBeNull()
})

it('places the saved Unwrapped action below the FAQ when enabled', async () => {
  act(() => root.render(<SiteFooter onSavedOpened={vi.fn()} />))
  await vi.dynamicImportSettled()
  await act(async () => {})

  const faq = host.querySelector('.wr-data-faq')!
  const openSaved = host.querySelector('[data-testid="open-saved-button"]')!
  expect(openSaved.textContent).toBe('Open a saved Unwrapped')
  expect(faq.compareDocumentPosition(openSaved)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
})
