import { afterEach, describe, expect, it } from 'vitest'
import { clearBoostToken, setBoostToken } from '../boost/tokenStore.ts'
import { clearCache, createWrappedCache, getSharedCache } from '../data/cache.ts'
import type { CollectedData } from '../data/types.ts'
import { demoRepoStats } from '../repo/demo.ts'
import { resetReportCache, setReportCache } from '../repo/session.ts'
import { findSavedComparison, findSavedProfile, findSavedRepo } from './savedCopy.ts'

const year = new Date().getUTCFullYear()
const today = new Date().toISOString().slice(0, 10)
const data = (username: string, through = today) => ({ username, year, through, warnings: [] }) as unknown as CollectedData

afterEach(async () => {
  clearBoostToken()
  resetReportCache()
  await clearCache()
})

describe('findSavedProfile', () => {
  it('finds a usable public copy and ignores a stale one', async () => {
    const now = Date.now()
    await getSharedCache().results.set(data('mona'), now)
    await getSharedCache().results.set(data('hubot', `${year - 1}-12-31`), now)
    expect(await findSavedProfile('Mona', year, false)).toEqual({ storedAt: now })
    expect(await findSavedProfile('hubot', year, false)).toBeNull()
  })

  it('only answers for the mode the run will use: private and public-only copies are kept apart', async () => {
    setBoostToken('test-token', { login: 'mona', source: 'github' })
    const now = Date.now()
    await getSharedCache().results.set(data('mona'), now, { mode: 'boost-private', viewer: 'mona' })
    expect(await findSavedProfile('mona', year, true)).toEqual({ storedAt: now })
    expect(await findSavedProfile('mona', year, false)).toBeNull()
    await getSharedCache().results.set(data('mona'), now - 1, { mode: 'boost', viewer: 'mona' })
    expect(await findSavedProfile('mona', year, false)).toEqual({ storedAt: now - 1 })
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
