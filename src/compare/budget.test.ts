import { describe, expect, it } from 'vitest'
import {
  ANONYMOUS_SEARCH_SECONDS,
  assessBudget,
  CORE_COST_PER_USER,
  estimateSeconds,
  fetchRateLimit,
  parseRateLimit,
  QUICK_SEARCHES_PER_USER,
  SECONDS_PER_UNCACHED_USER,
} from './budget.ts'

const body = (remaining: number, reset = 1_800_000_000) => ({ resources: { core: { limit: 60, remaining, reset, used: 60 - remaining } } })

describe('parseRateLimit', () => {
  it('reads the core bucket', () => {
    expect(parseRateLimit(body(42))).toEqual({ remaining: 42, limit: 60, resetAt: 1_800_000_000 })
  })

  it('returns null for anything that is not a rate-limit payload', () => {
    expect(parseRateLimit(null)).toBeNull()
    expect(parseRateLimit('nope')).toBeNull()
    expect(parseRateLimit({})).toBeNull()
    expect(parseRateLimit({ resources: { core: { remaining: 'many', limit: 60, reset: 1 } } })).toBeNull()
  })
})

describe('fetchRateLimit', () => {
  it('parses a successful response', async () => {
    const snapshot = await fetchRateLimit(async () => new Response(JSON.stringify(body(7)), { status: 200 }))
    expect(snapshot?.remaining).toBe(7)
  })

  it('never throws: a failed preflight is just "unknown"', async () => {
    expect(await fetchRateLimit(async () => new Response('', { status: 500 }))).toBeNull()
    expect(
      await fetchRateLimit(async () => {
        throw new TypeError('Failed to fetch')
      }),
    ).toBeNull()
    expect(await fetchRateLimit(async () => new Response('not json', { status: 200 }))).toBeNull()
  })

  it('asks the free rate_limit endpoint', async () => {
    let seen = ''
    await fetchRateLimit(async (url) => {
      seen = url
      return new Response(JSON.stringify(body(60)))
    })
    expect(seen).toBe('https://api.github.com/rate_limit')
  })
})

describe('assessBudget', () => {
  const snapshot = (remaining: number) => ({ remaining, limit: 60, resetAt: 1_800_000_000 })

  it('is fine when there is room for both profiles', () => {
    const result = assessBudget({ snapshot: snapshot(60), uncached: 2, authenticated: false })
    expect(result.ok).toBe(true)
    expect(result.needed).toBe(2 * CORE_COST_PER_USER)
  })

  it('blocks when the remaining quota is clearly too low and reports the reset time', () => {
    const result = assessBudget({ snapshot: snapshot(CORE_COST_PER_USER * 2 - 1), uncached: 2, authenticated: false })
    expect(result.ok).toBe(false)
    expect(result.resetAt).toBe(1_800_000_000)
    expect(result.remaining).toBe(CORE_COST_PER_USER * 2 - 1)
  })

  it('only needs budget for profiles that are not cached', () => {
    expect(assessBudget({ snapshot: snapshot(10), uncached: 1, authenticated: false }).ok).toBe(true)
    expect(assessBudget({ snapshot: snapshot(0), uncached: 0, authenticated: false }).ok).toBe(true)
  })

  it('does not block when the quota is unknown or a token is in use', () => {
    expect(assessBudget({ snapshot: null, uncached: 2, authenticated: false }).ok).toBe(true)
    expect(assessBudget({ snapshot: snapshot(0), uncached: 2, authenticated: true }).ok).toBe(true)
  })
})

describe('estimateSeconds', () => {
  it('scales with uncached profiles and is zero with a token', () => {
    expect(estimateSeconds(0, false)).toBe(0)
    expect(estimateSeconds(2, false)).toBe(2 * SECONDS_PER_UNCACHED_USER)
    expect(SECONDS_PER_UNCACHED_USER).toBe(QUICK_SEARCHES_PER_USER * ANONYMOUS_SEARCH_SECONDS)
    expect(estimateSeconds(2, true)).toBe(0)
  })
})
