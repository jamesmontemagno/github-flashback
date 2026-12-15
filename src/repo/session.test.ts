import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createWrappedCache, type WrappedCache } from '../data/cache.ts'
import { demoRepoStats } from './demo.ts'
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
  it('are reused for any visitor while fresh and dropped from memory on refresh', () => {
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
