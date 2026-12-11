import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setAuthConfigForTests } from '../auth/config.ts'
import { clearBoostToken, setBoostToken } from '../boost/tokenStore.ts'
import { sampleStats } from '../stats/sample.ts'
import { PublicLinkCard } from './PublicLinkCard.tsx'
import { publicSnapshotFor, type PublicWrappedSnapshot } from './publicSnapshot.ts'

const warm = vi.fn<(login: string, year: number) => Promise<{ url: string | null }>>()
const fetchShare = vi.fn<() => Promise<PublicWrappedSnapshot | null>>(async () => null)
const unpublish = vi.fn<(login: string, year: number) => Promise<void>>()
vi.mock('./publicShareApi.ts', async (importOriginal) => ({
  ...await importOriginal<typeof import('./publicShareApi.ts')>(),
  canPublishPublicShare: () => true,
  canPublishSnapshot: () => false,
  knownPublicShareLink: () => null,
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

  it('does not request the community snapshot count for publish or live controls', async () => {
    setAuthConfigForTests({ clientId: 'client', brokerUrl: 'https://broker.example' })
    await act(async () => root.render(<PublicLinkCard {...cardProps} mode="ready" canManage={false} onUnpublish={noop} />))
    await act(async () => root.render(<PublicLinkCard {...cardProps} mode="live" canManage onUnpublish={noop} />))
    expect(fetch).not.toHaveBeenCalled()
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

  it('renders nothing and skips snapshot and counter lookups with sign-in configured and sharing off', async () => {
    vi.stubEnv('VITE_PUBLIC_SHARE_LINKS_ENABLED', undefined)
    setAuthConfigForTests({ clientId: 'client', brokerUrl: 'https://broker.example' })
    await act(async () => root.render(<PublicLinkPanel stats={sampleStats('heavy')} />))
    expect(host.innerHTML).toBe('')
    expect(warm).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('PublicShareScreen', () => {
  it.each([1, 2])('copies the canonical snapshot link rather than the viewer URL (v%i)', async (version) => {
    setAuthConfigForTests({ clientId: 'client', brokerUrl: 'https://broker.example' })
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const stats = sampleStats('heavy', 2024)
    fetchShare.mockResolvedValueOnce(version === 2 ? publicSnapshotFor(stats) : {
      schemaVersion: 1, username: stats.username, year: stats.year, generatedAt: stats.generatedAt,
      displayName: null, avatarUrl: stats.profile.avatarUrl, languages: [], archetype: stats.archetype,
      totals: { contributions: 1, commits: 1, pullRequests: 0, issuesOpened: 0, activeDays: 1, longestStreakDays: 1 },
    })
    await act(async () => root.render(<PublicShareScreen username="Octocat" year={2024} />))
    await act(async () => button('Copy this link')!.click())
    expect(writeText).toHaveBeenCalledWith('https://githubflashback.com/#/share/octocat?year=2024')
  })

  it('does not show a suppressed PR count as zero in public highlights', async () => {
    setAuthConfigForTests({ clientId: 'client', brokerUrl: 'https://broker.example' })
    const stats = sampleStats('heavy', 2024)
    stats.totals.pullRequests = { value: 0, provenance: 'unavailable' }
    fetchShare.mockResolvedValueOnce(publicSnapshotFor(stats))
    await act(async () => root.render(<PublicShareScreen username="octocat" year={2024} />))
    const prs = [...host.querySelectorAll('.public-wrap-stat')].find((stat) => stat.textContent?.includes('Pull requests'))
    expect(prs?.querySelector('strong')?.textContent).toBe('n/a')
  })

  it('invites visitors to create their own when a link is unpublished', async () => {
    setAuthConfigForTests({ clientId: 'client', brokerUrl: 'https://broker.example' })
    await act(async () => root.render(<PublicShareScreen username="octocat" year={2026} />))
    expect(host.textContent).toContain('not public right now')
    expect(host.querySelector('[data-testid="public-wrap-missing-cta"] a')?.textContent).toContain('Create your own Flashback')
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
