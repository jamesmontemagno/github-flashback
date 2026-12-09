// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { sampleStats } from '../stats/sample.ts'
import { CardShareBar } from './CardShareBar.tsx'
import { setAuthConfigForTests } from '../auth/config.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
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
  setAuthConfigForTests(null)
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it('offers one-click network links for the open card and copies the card image before composing', async () => {
  setAuthConfigForTests({ clientId: 'client', brokerUrl: 'https://broker.example' })
  vi.stubEnv('VITE_PUBLIC_SHARE_LINKS_ENABLED', undefined)
  const fetcher = vi.fn()
  vi.stubGlobal('fetch', fetcher)
  const popup = { location: { href: '' } }
  vi.stubGlobal('open', vi.fn(() => popup))
  const write = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('ClipboardItem', class { items: unknown; constructor(items: unknown) { this.items = items } })
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write, writeText: vi.fn().mockResolvedValue(undefined) } })
  const blob = vi.fn(() => Promise.resolve(new Blob(['png'], { type: 'image/png' })))
  const onStatus = vi.fn()
  act(() => root.render(<CardShareBar stats={sampleStats('heavy')} blob={blob} onStatus={onStatus} />))

  const x = host.querySelector<HTMLAnchorElement>('[data-testid="card-share-x"]')!
  expect(x.href).toContain('x.com')
  expect(x.target).toBe('_blank')
  expect(host.querySelector('[data-testid="card-share-mastodon"]')).toBeNull()
  expect(host.querySelectorAll('.cg-net')).toHaveLength(4)
  expect(host.querySelector('[role="group"]')?.getAttribute('aria-labelledby')).toBe(host.querySelector('.cg-field__label')?.id)
  expect(host.querySelector('.cg-field__label')?.textContent).toBe('Share')
  expect(host.querySelector('details')).toBeNull()

  x.addEventListener('click', (e) => e.preventDefault())
  await act(async () => x.click())
  expect(blob).toHaveBeenCalled()
  expect(write).toHaveBeenCalledTimes(1)
  expect(onStatus).toHaveBeenCalledWith(expect.stringContaining('Image copied'))
  expect(decodeURIComponent(popup.location.href)).toContain('#/u/octocat?year=2025')
  expect(fetcher).not.toHaveBeenCalled()
})
