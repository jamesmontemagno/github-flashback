import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createWrappedCache, type WrappedCache } from '../data/cache.ts'
import { computeRepoStats } from './compute.ts'
import { demoRepoRaw, demoRepoStats } from './demo.ts'
import {
  cacheReport,
  clearCachedReports,
  forgetCachedReport,
  getCachedReport,
  isCompleteReport,
  loadSavedReport,
  resetReportCache,
  setReportCache,
} from './session.ts'
import { CO_AUTHOR_SCAN_VERSION } from './types.ts'

const DAY = 86_400_000
const START = new Date('2026-03-12T12:00:00Z')
let browser: WrappedCache

/** Lets the fire-and-forget save in `cacheReport` land. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
const advance = (ms: number) => vi.setSystemTime(new Date(Date.now() + ms))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(START)
  browser = createWrappedCache({ indexedDB: null })
  setReportCache(browser)
})

afterEach(() => {
  clearCachedReports()
  resetReportCache()
  vi.useRealTimers()
})

describe('incomplete snapshots', () => {
  const partial = () => ({ ...demoRepoStats(2024, START), warnings: ['GitHub is still computing contributor stats'] })

  it('expire after a minute instead of keeping unavailable numbers for the whole tab', () => {
    const stats = partial()
    cacheReport(stats, false)
    advance(59_000)
    expect(getCachedReport(stats.repo.owner, stats.repo.name, 2024)).toBe(stats)
    advance(2_000)
    expect(getCachedReport(stats.repo.owner, stats.repo.name, 2024)).toBeUndefined()
  })

  it('are only reused for the same kind of visit, and saved in the browser only for an explicit reopen', async () => {
    const stats = partial()
    cacheReport(stats, true)
    await settle()
    expect(getCachedReport(stats.repo.owner, stats.repo.name, 2024, true)).toBe(stats)
    expect(getCachedReport(stats.repo.owner, stats.repo.name, 2024, false)).toBeUndefined()
    expect((await browser.repos.get(stats.repo.owner, stats.repo.name, 2024))?.stats).toEqual(stats)
    expect(await loadSavedReport(stats.repo.owner, stats.repo.name, 2024)).toBeUndefined()
    expect((await loadSavedReport(stats.repo.owner, stats.repo.name, 2024, { fallback: true }))?.stats).toEqual(stats)
  })
})

describe('complete reports', () => {
  it('are reused on signed-out visits while fresh and dropped from memory on refresh', () => {
    const stats = demoRepoStats(2024, START)
    expect(isCompleteReport(stats)).toBe(true)
    cacheReport(stats, true)
    advance(29 * DAY)
    expect(getCachedReport(stats.repo.owner, stats.repo.name, 2024, false)).toBe(stats)
    advance(2 * DAY)
    expect(getCachedReport(stats.repo.owner, stats.repo.name, 2024)).toBeUndefined()

    cacheReport(stats, false)
    forgetCachedReport(stats.repo.owner, stats.repo.name, 2024)
    expect(getCachedReport(stats.repo.owner, stats.repo.name, 2024)).toBeUndefined()
  })

  it('are saved in the browser with the time they were fetched, and come back into memory from there', async () => {
    const stats = demoRepoStats(2024, START)
    cacheReport(stats, false)
    await settle()
    clearCachedReports()

    advance(DAY)
    expect(await loadSavedReport(stats.repo.owner, stats.repo.name, 2024)).toEqual({ stats, storedAt: START.getTime() })
    expect(getCachedReport(stats.repo.owner, stats.repo.name, 2024)).toEqual(stats)
  })

  it('refreshes reports saved before star charts without removing the saved copy', async () => {
    const stats = demoRepoStats(2024, START)
    delete stats.starHistory
    const { owner, name } = stats.repo
    cacheReport(stats, false)
    await settle()

    expect(getCachedReport(owner, name, 2024)).toBeUndefined()
    expect(await loadSavedReport(owner, name, 2024)).toBeUndefined()
    expect((await loadSavedReport(owner, name, 2024, { fallback: true }))?.stats).toEqual(stats)
  })

  it.each([undefined, CO_AUTHOR_SCAN_VERSION + 1])('require a current scan for automatic signed-in reuse (saved version: %s)', async (version) => {
    const stats = demoRepoStats(2024, START)
    stats.budget.authenticated = true
    if (version !== undefined) stats.people.coAuthorScanVersion = version
    const { owner, name } = stats.repo
    await browser.repos.set(stats, START.getTime())
    advance(29 * DAY)

    expect(await loadSavedReport(owner, name, 2024, { authenticated: true })).toBeUndefined()
    expect((await loadSavedReport(owner, name, 2024, { fallback: true }))?.stats).toEqual(stats)
    expect(getCachedReport(owner, name, 2024, true)).toBeUndefined()
    expect(getCachedReport(owner, name, 2024)).toEqual(stats)
  })

  it('reuse a completed linked co-author scan on signed-in visits', async () => {
    const author = { login: 'ana', avatarUrl: null, isBot: false }
    const stats = computeRepoStats({
      ...demoRepoRaw(2024, START),
      budget: { requests: 20, rateLimitedUntil: null, authenticated: true },
      commitActivity: null,
      commits: { total: 1, incomplete: false },
      contributorStats: [{ ...author, weeks: [{ w: Date.parse('2024-03-03') / 1000, c: 1 }] }],
      contributorSample: {
        contributors: [{ ...author, contributions: 1 }],
        commits: 1, complete: true, unidentified: 0, coAuthors: 'included',
      },
    })
    const { owner, name } = stats.repo
    cacheReport(stats, true)
    await settle()
    clearCachedReports()

    expect((await loadSavedReport(owner, name, 2024, { authenticated: true }))?.stats).toEqual(stats)
    expect(getCachedReport(owner, name, 2024, true)).toEqual(stats)
  })

  it('stop being served once stale, but stay available as a rate-limit fallback until retention ends', async () => {
    const stats = demoRepoStats(2024, START)
    cacheReport(stats, false)
    await settle()
    clearCachedReports()
    const { owner, name } = stats.repo

    advance(31 * DAY)
    expect(await loadSavedReport(owner, name, 2024)).toBeUndefined()
    expect((await loadSavedReport(owner, name, 2024, { fallback: true }))?.storedAt).toBe(START.getTime())
    expect(getCachedReport(owner, name, 2024)).toBeUndefined()

    advance(60 * DAY)
    expect(await loadSavedReport(owner, name, 2024, { fallback: true })).toBeUndefined()
  })

  it('for the current year are refetched once the day they cover is over', async () => {
    const stats = demoRepoStats(2026, START)
    expect(stats.through).toBe('2026-03-12')
    cacheReport(stats, false)
    await settle()
    clearCachedReports()

    vi.setSystemTime(new Date('2026-03-12T23:00:00Z'))
    expect(await loadSavedReport(stats.repo.owner, stats.repo.name, 2026)).toBeDefined()
    vi.setSystemTime(new Date('2026-03-13T00:30:00Z'))
    expect(await loadSavedReport(stats.repo.owner, stats.repo.name, 2026)).toBeUndefined()
  })

  it('treat a broken browser cache as empty', async () => {
    setReportCache({
      ...browser,
      repos: { get: () => Promise.reject(new Error('quota')), set: () => Promise.reject(new Error('quota')) },
    })
    const stats = demoRepoStats(2024, START)
    cacheReport(stats, false)
    await settle()
    expect(getCachedReport(stats.repo.owner, stats.repo.name, 2024)).toBe(stats)
    expect(await loadSavedReport(stats.repo.owner, stats.repo.name, 2024)).toBeUndefined()
  })
})
