import { afterEach, describe, expect, it, vi } from 'vitest'
import { setAuthConfigForTests } from '../auth/config.ts'
import { clearBoostToken, setBoostToken } from '../boost/tokenStore.ts'
import {
  getActivityCounts,
  loadActivityCounts,
  recordActivity,
  resetActivityCountsForTests,
} from './activityApi.ts'

afterEach(() => {
  resetActivityCountsForTests()
  setAuthConfigForTests(null)
  clearBoostToken()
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
