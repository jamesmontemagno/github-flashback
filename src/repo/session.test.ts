import { afterEach, describe, expect, it, vi } from 'vitest'
import { demoRepoStats } from './demo.ts'
import { cacheReport, clearCachedReports, forgetCachedReport, getCachedReport } from './session.ts'

afterEach(() => {
  clearCachedReports()
  vi.useRealTimers()
})

describe('repository report freshness', () => {
  it('expires an incomplete snapshot after a minute instead of keeping unavailable numbers for the whole tab', () => {
    vi.useFakeTimers()
    const stats = { ...demoRepoStats(2024), warnings: ['GitHub is still computing contributor stats'] }
    cacheReport(stats, false)
    vi.advanceTimersByTime(59_000)
    expect(getCachedReport(stats.repo.owner, stats.repo.name, 2024)).toBe(stats)
    vi.advanceTimersByTime(2_000)
    expect(getCachedReport(stats.repo.owner, stats.repo.name, 2024)).toBeUndefined()
  })

  it('reuses a complete report for at most five minutes and supports an explicit refresh', () => {
    vi.useFakeTimers()
    const stats = demoRepoStats(2024)
    cacheReport(stats, false)
    vi.advanceTimersByTime(299_000)
    expect(getCachedReport(stats.repo.owner, stats.repo.name, 2024)).toBe(stats)
    vi.advanceTimersByTime(2_000)
    expect(getCachedReport(stats.repo.owner, stats.repo.name, 2024)).toBeUndefined()
    cacheReport(stats, false)
    forgetCachedReport(stats.repo.owner, stats.repo.name, 2024)
    expect(getCachedReport(stats.repo.owner, stats.repo.name, 2024)).toBeUndefined()
  })
})
