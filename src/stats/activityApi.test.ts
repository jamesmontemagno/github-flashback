import { afterEach, describe, expect, it, vi } from 'vitest'
import { setAuthConfigForTests } from '../auth/config.ts'
import { clearBoostToken, setBoostToken } from '../boost/tokenStore.ts'
import {
  getActivityCounts,
  ACTIVITY_COUNTS_STORAGE_KEY,
  loadActivityCounts,
  recordActivity,
  resetActivityCountsForTests,
  subscribeActivityCounts,
} from './activityApi.ts'

afterEach(() => {
  resetActivityCountsForTests()
  setAuthConfigForTests(null)
  clearBoostToken()
  window.localStorage.clear()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('activityApi', () => {
  it('loads public totals and updates the in-memory count after an authenticated write', async () => {
    setAuthConfigForTests({ clientId: 'client', brokerUrl: 'https://broker.example' })
    const token = 'ghu_abcdefghijklmnopqrstuvwxyz'
    setBoostToken(token, { login: 'mona' })
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ wrapped: 4, compare: 7, repo: 2, shared: 3 }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ count: 8 }), { status: 200 }))
    vi.stubGlobal('fetch', fetch)

    await loadActivityCounts()
    await recordActivity('compare', token)

    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      'https://broker.example/api/stats',
      'https://broker.example/api/stats/compare',
    ])
    expect(fetch.mock.calls[1][1]).toMatchObject({ method: 'POST', headers: { Authorization: `Bearer ${token}` } })
    expect(getActivityCounts()).toEqual({ wrapped: 4, compare: 8, repo: 2, shared: 3 })

    resetActivityCountsForTests()
    await loadActivityCounts()
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(getActivityCounts()).toEqual({ wrapped: 4, compare: 8, repo: 2, shared: 3 })
  })

  it('merges and saves a successful write after reloading directly onto a report', async () => {
    const brokerUrl = 'https://broker.example'
    setAuthConfigForTests({ clientId: 'client', brokerUrl })
    const token = 'ghu_abcdefghijklmnopqrstuvwxyz'
    setBoostToken(token, { login: 'mona' })
    const initial = { wrapped: 4, compare: 7, repo: 2, shared: 3 }
    const updated = { ...initial, compare: 8 }
    window.localStorage.setItem(ACTIVITY_COUNTS_STORAGE_KEY, JSON.stringify({
      brokerUrl,
      counts: initial,
      expiresAt: Date.now() + 60_000,
    }))
    const fetch = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ count: 8 })))
    vi.stubGlobal('fetch', fetch)
    const listener = vi.fn(() => getActivityCounts())
    subscribeActivityCounts(listener)

    await recordActivity('compare', token)

    expect(getActivityCounts()).toEqual(updated)
    expect(listener.mock.results.map(({ value }) => value)).toEqual([updated])
    resetActivityCountsForTests()
    expect(await loadActivityCounts()).toEqual(updated)
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([`${brokerUrl}/api/stats/compare`])
  })

  it('reuses public totals across reloads for five minutes, then fetches fresh totals', async () => {
    vi.useFakeTimers()
    setAuthConfigForTests({ clientId: 'client', brokerUrl: 'https://broker.example' })
    const initial = { wrapped: 4, compare: 7, repo: 2, shared: 3 }
    const updated = { ...initial, wrapped: 5 }
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(initial)))
      .mockResolvedValueOnce(new Response(JSON.stringify(updated)))
    vi.stubGlobal('fetch', fetch)

    await loadActivityCounts()
    vi.advanceTimersByTime(5 * 60_000 - 1)
    expect(await loadActivityCounts()).toEqual(initial)
    resetActivityCountsForTests()
    expect(await loadActivityCounts()).toEqual(initial)
    expect(fetch).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(1)
    resetActivityCountsForTests()
    expect(await loadActivityCounts()).toEqual(updated)
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(fetch.mock.calls[0][1]).toMatchObject({ credentials: 'omit' })
  })

  it.each([
    'not json',
    JSON.stringify({ brokerUrl: 'https://broker.example', counts: { wrapped: 0 }, expiresAt: Date.now() + 60_000 }),
    JSON.stringify({ brokerUrl: 'https://other.example', counts: { wrapped: 0, compare: 0, repo: 0, shared: 0 }, expiresAt: Date.now() + 60_000 }),
    JSON.stringify({ brokerUrl: 'https://broker.example', counts: { wrapped: 0, compare: 0, repo: 0, shared: 0 }, expiresAt: 'tomorrow' }),
  ])('ignores malformed or other-broker cached totals: %s', async (saved) => {
    setAuthConfigForTests({ clientId: 'client', brokerUrl: 'https://broker.example' })
    window.localStorage.setItem(ACTIVITY_COUNTS_STORAGE_KEY, saved)
    const fetch = vi.fn().mockRejectedValue(new Error('offline'))
    vi.stubGlobal('fetch', fetch)

    expect(await loadActivityCounts()).toBeNull()
    expect(fetch).toHaveBeenCalledOnce()
    expect(getActivityCounts()).toBeNull()
  })

  it('keeps the in-memory cache when browser storage is blocked', async () => {
    setAuthConfigForTests({ clientId: 'client', brokerUrl: 'https://broker.example' })
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    const totals = { wrapped: 4, compare: 7, repo: 2, shared: 3 }
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(totals)))
    vi.stubGlobal('fetch', fetch)

    expect(await loadActivityCounts()).toEqual(totals)
    expect(await loadActivityCounts()).toEqual(totals)
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('does not request counters when the broker is not configured', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    await loadActivityCounts()
    expect(fetch).not.toHaveBeenCalled()
    expect(getActivityCounts()).toBeNull()
  })

  it('does not send an increment with a replaced or missing token', async () => {
    setAuthConfigForTests({ clientId: 'client', brokerUrl: 'https://broker.example' })
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    setBoostToken('ghu_abcdefghijklmnopqrstuvwxyz', { login: 'mona' })
    await recordActivity('wrapped', 'ghu_otherabcdefghijklmnopqrstuvwxyz')
    clearBoostToken()
    await recordActivity('wrapped', 'ghu_abcdefghijklmnopqrstuvwxyz')
    expect(fetch).not.toHaveBeenCalled()
  })
})
