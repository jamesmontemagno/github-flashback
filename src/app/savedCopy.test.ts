import { afterEach, describe, expect, it } from 'vitest'
import { clearBoostToken, setBoostToken } from '../boost/tokenStore.ts'
import { clearCache, createWrappedCache, getSharedCache } from '../data/cache.ts'
import { MAX_RETENTION_MS } from '../data/freshness.ts'
import type { CollectedData, Counted } from '../data/types.ts'
import { demoRepoStats } from '../repo/demo.ts'
import { resetReportCache, setReportCache } from '../repo/session.ts'
import { findSavedComparison, findSavedProfile, findSavedRepo } from './savedCopy.ts'

const year = new Date().getUTCFullYear()
const today = new Date().toISOString().slice(0, 10)
const exact = { total: 3, ok: true, incomplete: false }
const data = (username: string, through = today, commits: Counted = exact) =>
  ({ username, year, through, warnings: [], counts: { commits }, copilot: { coAuthoredCommits: exact } }) as unknown as CollectedData

afterEach(async () => {
  clearBoostToken()
  resetReportCache()
  await clearCache()
})

describe('findSavedProfile', () => {
  it('finds a public copy from an earlier UTC day, and none past retention', async () => {
    const now = Date.now()
    await getSharedCache().results.set(data('mona'), now)
    await getSharedCache().results.set(data('hubot', `${year}-01-01`), now - 2 * 86_400_000)
    await getSharedCache().results.set(data('octocat'), now - MAX_RETENTION_MS - 60_000)
    expect(await findSavedProfile('Mona', year, false)).toEqual({ storedAt: now })
    expect(await findSavedProfile('hubot', year, false)).toEqual({ storedAt: now - 2 * 86_400_000 })
    expect(await findSavedProfile('octocat', year, false)).toBeNull()
  })

  it('only answers for the mode the run will use: private and public-only copies are kept apart', async () => {
    setBoostToken('test-token', { login: 'mona', source: 'github' })
    const now = Date.now()
    await getSharedCache().results.set(data('mona'), now, { mode: 'boost-private', viewer: 'mona' })
    expect(await findSavedProfile('mona', year, true)).toEqual({ storedAt: now })
    expect(await findSavedProfile('mona', year, false)).toBeNull()
    await getSharedCache().results.set(data('mona'), now - 1, { mode: 'boost', viewer: 'mona' })
    expect(await findSavedProfile('mona', year, false)).toEqual({ storedAt: now - 1 })
    expect(await findSavedProfile('mona', year, true)).toEqual({ storedAt: now })
    setBoostToken('another-token', { login: 'hubot', source: 'github' })
    expect(await findSavedProfile('mona', year, true)).toBeNull()
    expect(await findSavedProfile('mona', year, false)).toBeNull()
  })

  it('does not offer a public-only copy for a private-inclusive request', async () => {
    setBoostToken('test-token', { login: 'mona', source: 'github' })
    const now = Date.now()
    await getSharedCache().results.set(data('mona'), now, { mode: 'boost', viewer: 'mona' })
    expect(await findSavedProfile('mona', year, false)).toEqual({ storedAt: now })
    expect(await findSavedProfile('mona', year, true)).toBeNull()
  })
})

describe('Fast and quick copies', () => {
  const estimate = (by: 'fast' | 'skip'): Counted => ({ total: 120, ok: true, incomplete: true, estimate: { matches: 140, checked: 100, distinct: 86, by } })

  it('only offers a Fast estimate to a Fast request, and keeps one the visitor skipped for both', async () => {
    const now = Date.now()
    await getSharedCache().results.set(data('mona', today, estimate('fast')), now)
    expect(await findSavedProfile('mona', year, false)).toBeNull()
    expect(await findSavedProfile('mona', year, false, true)).toEqual({ storedAt: now })
    await getSharedCache().results.set(data('hubot', today, estimate('skip')), now)
    expect(await findSavedProfile('hubot', year, false)).toEqual({ storedAt: now })
  })

  it('answers a comparison from a quick copy but never a profile', async () => {
    const now = Date.now()
    await getSharedCache().results.set(data('mona', today, estimate('fast')), now, { mode: 'public', quick: true })
    expect(await findSavedProfile('mona', year, false, true)).toBeNull()
    expect(await findSavedComparison('mona', 'hubot', year)).toEqual({ storedAt: now, count: 1 })
  })
})

describe('findSavedComparison', () => {
  it('reports how many people are saved and the oldest copy', async () => {
    const now = Date.now()
    expect(await findSavedComparison('mona', 'hubot', year)).toBeNull()
    await getSharedCache().results.set(data('mona'), now)
    expect(await findSavedComparison('mona', 'hubot', year)).toEqual({ storedAt: now, count: 1 })
    await getSharedCache().results.set(data('hubot'), now - 5)
    expect(await findSavedComparison('mona', 'hubot', year)).toEqual({ storedAt: now - 5, count: 2 })
  })
})

describe('findSavedRepo', () => {
  it('finds a usable saved report', async () => {
    const browser = createWrappedCache({ indexedDB: null })
    setReportCache(browser)
    const stats = { ...demoRepoStats(2024), demo: false }
    expect(await findSavedRepo(stats.repo.owner, stats.repo.name, 2024)).toBeNull()
    const storedAt = Date.now()
    await browser.repos.set(stats, storedAt)
    expect(await findSavedRepo(stats.repo.owner, stats.repo.name, 2024)).toEqual({ storedAt })
  })
})
