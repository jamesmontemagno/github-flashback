import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ExperienceBreadcrumbs, SiteFooter, SiteHeader } from './SiteChrome.tsx'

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

it('keeps sign-in and account controls out of the site header', () => {
  act(() => root.render(<SiteHeader />))
  expect(host.querySelector('.wr-header__account')).toBeNull()
  expect(host.textContent).not.toMatch(/sign in|sign out/i)
})

it('links results back to the home entry and identifies the current report', () => {
  act(() => root.render(<ExperienceBreadcrumbs route={{ name: 'results', username: 'mona', year: 2026 }} />))
  expect(host.querySelector('a')?.getAttribute('href')).toBe('#/')
  expect(host.querySelector('[aria-current="page"]')?.textContent).toBe('@mona · 2026')
})

it('shows privacy details under a Frequently asked questions heading', async () => {
  act(() => root.render(<SiteFooter />))
  // The FAQ is lazy: resolve its Suspense boundaries inside act.
  await act(async () => {
    await vi.dynamicImportSettled()
  })
  expect(host.textContent).toContain('Frequently asked questions')
  const details = host.querySelector<HTMLDetailsElement>('#wrapped-data-details')
  expect(details).toBeInstanceOf(HTMLDetailsElement)
  expect(details?.querySelector('summary')?.textContent).toBe('Your data stays yours')
  expect(host.querySelectorAll('details')).toHaveLength(7)
  expect(host.textContent).toContain('Is this an official GitHub product?')
  expect(host.textContent).toContain('not affiliated with, endorsed by, or sponsored by GitHub, Inc.')
  expect(host.textContent).toContain('How to read the stats')
  expect(host.textContent).toContain('Cached in your browser')
  expect(details?.textContent).toContain('Stats are fetched and computed inside your browser tab.')
  expect(host.querySelector('[data-testid="open-saved-button"]')).toBeNull()
})
