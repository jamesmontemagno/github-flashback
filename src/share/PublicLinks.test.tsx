import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setAuthConfigForTests } from '../auth/config.ts'
import { clearBoostToken, setBoostToken } from '../boost/tokenStore.ts'
import { sampleStats } from '../stats/sample.ts'
import { resetActivityCountsForTests } from '../stats/activityApi.ts'
import { PublicLinkCard } from './PublicLinkCard.tsx'

const warm = vi.fn<(login: string, year: number) => Promise<{ url: string | null }>>()
const fetchShare = vi.fn(async () => null)
const unpublish = vi.fn<(login: string, year: number) => Promise<void>>()
vi.mock('./publicShareApi.ts', () => ({
  canPublishPublicShare: () => true,
  canPublishSnapshot: () => false,
  knownPublicShareLink: () => null,
  publicShareHref: () => 'https://example.com/#/share/octocat?year=2025',
  prepareWrappedShare: async () => null,
  publishPublicShare: async () => 'https://example.com/#/share/octocat?year=2025',
  warmPublicShare: (login: string, year: number) => warm(login, year),
  unpublishPublicShare: (login: string, year: number) => unpublish(login, year),
  fetchPublicShare: () => fetchShare(),
}))
import { PublicLinksManager } from './PublicLinksManager.tsx'
import { PublicLinkPanel } from './PublicLinkPanel.tsx'
import PublicShareScreen from './PublicShareScreen.tsx'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
let host: HTMLDivElement
let root: Root
const noop = () => undefined
const link = 'https://example.com/#/share/octocat?year=2025'
const cardProps = { stats: sampleStats('heavy'), link, previewLink: link, busy: null, copied: false, privateRun: false, onPublish: noop, onCopy: noop, onUpdate: noop }
const buttons = () => [...host.querySelectorAll('button')]
const button = (label: string) => buttons().find((b) => b.textContent?.includes(label))

beforeEach(() => {
  vi.stubEnv('VITE_PUBLIC_SHARE_LINKS_ENABLED', 'true')
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 503 })))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  clearBoostToken()
  setAuthConfigForTests(null)
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  fetchShare.mockClear()
  warm.mockReset()
  unpublish.mockReset()
})

describe('PublicLinkCard', () => {
  it('leads with Create public link before publishing', async () => {
    await act(async () => root.render(<PublicLinkCard {...cardProps} mode="ready" canManage={false} onUnpublish={noop} />))
    expect(host.querySelector('[data-testid="share-publish"]')?.textContent).toContain('Create public link')
    expect(button('Unpublish')).toBeUndefined()
  })

  it('offers unpublish on a live link only to its owner', async () => {
    const onUnpublish = vi.fn()
    await act(async () => root.render(<PublicLinkCard {...cardProps} mode="live" canManage onUnpublish={onUnpublish} />))
    expect(host.querySelector<HTMLInputElement>('[data-testid="share-link"]')?.value).toBe(link)
    await act(async () => button('Unpublish')!.click())
    expect(onUnpublish).toHaveBeenCalledOnce()
    await act(async () => root.render(<PublicLinkCard {...cardProps} mode="live" canManage={false} onUnpublish={onUnpublish} />))
    expect(button('Unpublish')).toBeUndefined()
  })

  it('shows how many Unwrapped reports are already public', async () => {
    setAuthConfigForTests({ clientId: 'client', brokerUrl: 'https://broker.example' })
    resetActivityCountsForTests()
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ wrapped: 900, compare: 0, repo: 0, shared: 1234 }), { status: 200 })))
    await act(async () => root.render(<PublicLinkCard {...cardProps} mode="ready" canManage={false} onUnpublish={noop} />))
    await act(async () => new Promise((r) => setTimeout(r, 0)))
    expect(host.querySelector('[data-testid="share-public-count"]')?.textContent).toContain('1,234 public snapshots published to date')
    await act(async () => root.render(<PublicLinkCard {...cardProps} mode="live" canManage onUnpublish={noop} />))
    expect(host.querySelector('[data-testid="share-public-count"]')?.textContent).toContain('one of 1,234 developers')
    resetActivityCountsForTests()
  })

  it('always shows a number on a live link, counting the owner', async () => {
    setAuthConfigForTests({ clientId: 'client', brokerUrl: 'https://broker.example' })
    resetActivityCountsForTests()
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ wrapped: 3, compare: 0, repo: 0, shared: 0 }), { status: 200 })))
    await act(async () => root.render(<PublicLinkCard {...cardProps} mode="live" canManage onUnpublish={noop} />))
    await act(async () => new Promise((r) => setTimeout(r, 0)))
    expect(host.querySelector('[data-testid="share-public-count"]')?.textContent).toContain('1 of 1 developer')
    resetActivityCountsForTests()
  })
})

describe('PublicLinksManager', () => {
  it('asks signed-out visitors to sign in', async () => {
    setAuthConfigForTests({ clientId: 'client', brokerUrl: 'https://broker.example' })
    await act(async () => root.render(<PublicLinksManager />))
    expect(button('Sign in with GitHub')).toBeDefined()
    expect(warm).not.toHaveBeenCalled()
  })

  it('lists published years and unpublishes one after confirming', async () => {
    setAuthConfigForTests({ clientId: 'client', brokerUrl: 'https://broker.example' })
    setBoostToken('ghu_abcdefghijklmnopqrstuvwxyz', { login: 'octocat', source: 'github' })
    vi.stubGlobal('confirm', vi.fn(() => true))
    warm.mockImplementation(async (_login, year) => ({ url: year === 2025 ? link : null }))
    unpublish.mockResolvedValue()
    await act(async () => root.render(<PublicLinksManager />))

    await vi.waitFor(() => expect(button('Unpublish 2025')).toBeDefined())
    expect(host.querySelectorAll('li')).toHaveLength(1)
    await act(async () => button('Unpublish 2025')!.click())

    expect(unpublish).toHaveBeenCalledWith('octocat', 2025)
    expect(host.textContent).toContain('You have no published links.')
    expect(host.querySelector('[role="status"]')?.textContent).toContain('Your 2025 link has been unpublished.')
  })
})

describe('PublicLinkPanel', () => {
  it('shows the live public link with copy and open actions', async () => {
    setAuthConfigForTests({ clientId: 'client', brokerUrl: 'https://broker.example' })
    warm.mockResolvedValue({ url: link })
    await act(async () => root.render(<PublicLinkPanel stats={sampleStats('heavy')} />))
    await vi.waitFor(() => expect(host.querySelector<HTMLInputElement>('[data-testid="share-link"]')?.value).toBe(link))
    expect(host.querySelector('[data-testid="share-public-card"]')?.getAttribute('data-mode')).toBe('live')
    expect(button('Copy link')).toBeDefined()
  })

  it('asks signed-out visitors to sign in so they can publish', async () => {
    setAuthConfigForTests({ clientId: 'client', brokerUrl: 'https://broker.example' })
    warm.mockResolvedValue({ url: null })
    await act(async () => root.render(<PublicLinkPanel stats={sampleStats('heavy')} />))
    expect(host.querySelector('[data-testid="share-public-card"]')?.getAttribute('data-mode')).toBe('signin')
    expect(button('Sign in with GitHub')).toBeDefined()
  })

  it('renders nothing when public links are not available', async () => {
    warm.mockResolvedValue({ url: null })
    await act(async () => root.render(<PublicLinkPanel stats={sampleStats('heavy')} />))
    expect(host.innerHTML).toBe('')
  })

  it('keeps the historical total but no publishing controls or lookups with sign-in configured and sharing off', async () => {
    vi.stubEnv('VITE_PUBLIC_SHARE_LINKS_ENABLED', undefined)
    setAuthConfigForTests({ clientId: 'client', brokerUrl: 'https://broker.example' })
    resetActivityCountsForTests()
    const fetcher = vi.fn(async () => Response.json({ wrapped: 6, compare: 1, repo: 2, shared: 3 }))
    vi.stubGlobal('fetch', fetcher)
    await act(async () => root.render(<PublicLinkPanel stats={sampleStats('heavy')} />))
    expect(host.textContent).toContain('3 public snapshots published to date')
    expect(host.querySelector('button, a, [data-testid="share-public-card"]')).toBeNull()
    expect(warm).not.toHaveBeenCalled()
    expect(fetcher).toHaveBeenCalledExactlyOnceWith('https://broker.example/api/stats', expect.anything())
    resetActivityCountsForTests()
  })
})

describe('PublicShareScreen', () => {
  it('invites visitors to create their own when a link is unpublished', async () => {
    setAuthConfigForTests({ clientId: 'client', brokerUrl: 'https://broker.example' })
    await act(async () => root.render(<PublicShareScreen username="octocat" year={2026} />))
    expect(host.textContent).toContain('not public right now')
    expect(host.querySelector('[data-testid="public-wrap-missing-cta"] a')?.textContent).toContain('Create your own Unwrapped')
  })

  it('explains disabled links without fetching the snapshot or blaming the owner', async () => {
    vi.stubEnv('VITE_PUBLIC_SHARE_LINKS_ENABLED', undefined)
    setAuthConfigForTests({ clientId: 'client', brokerUrl: 'https://broker.example' })
    await act(async () => root.render(<PublicShareScreen username="octocat" year={2026} />))
    expect(host.querySelector('h1')?.textContent).toBe('Public snapshot links are disabled')
    expect(host.querySelector('[data-testid="public-wrap-missing-cta"] a')?.getAttribute('href')).toBe('#/')
    expect(fetchShare).not.toHaveBeenCalled()
  })
})
