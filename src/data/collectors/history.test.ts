import { describe, expect, it } from 'vitest'
import { GitHubClient } from '../client.ts'
import { AbortedError } from '../errors.ts'
import { makeContext } from './context.ts'
import { parseGraphqlCalendar } from './calendar.ts'
import { fetchYearHistory, historyQuery, parseYearTotals, toYearHistory } from './history.ts'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const yearsOf = (query: string) => [...query.matchAll(/y(\d{4}): contributionsCollection/g)].map((m) => Number(m[1]))

/** A fake GraphQL endpoint that answers every aliased year with `total(year)`. */
function setup(total: (year: number) => number | null, init: { status?: number; signal?: AbortSignal } = {}) {
  const bodies: { query: string; variables: Record<string, unknown> }[] = []
  const headers: Headers[] = []
  const fetchImpl = ((_input: RequestInfo | URL, request?: RequestInit) => {
    const body = JSON.parse(String(request?.body)) as { query: string; variables: Record<string, unknown> }
    bodies.push(body)
    headers.push(new Headers(request?.headers))
    if (init.status) return Promise.resolve(json({ message: 'nope' }, init.status))
    const user: Record<string, unknown> = {}
    for (const year of yearsOf(body.query)) {
      const value = total(year)
      user[`y${year}`] = value === null ? null : { contributionCalendar: { totalContributions: value } }
    }
    return Promise.resolve(json({ data: { user } }))
  }) as typeof fetch
  const client = new GitHubClient({ token: 'ghp_secret', fetch: fetchImpl, signal: init.signal })
  const ctx = makeContext(client, 'octocat', 2025, { from: '2025-01-01', to: '2025-12-31' }, {
    warn: () => undefined,
    noteRateLimited: () => undefined,
    viewer: 'octocat',
  })
  return { ctx, bodies, headers }
}

describe('historyQuery', () => {
  it('asks for one aliased calendar total per year, bounded by that year', () => {
    const query = historyQuery([2024, 2025])
    expect(yearsOf(query)).toEqual([2024, 2025])
    expect(query).toContain('from:"2024-01-01T00:00:00Z",to:"2024-12-31T23:59:59Z"')
    expect(query).toContain('user(login:$login)')
  })
})

describe('signed-in calendars', () => {
  it('requests days only for the selected year and never asks for private details', () => {
    const query = historyQuery([2024, 2025], '2025-02-10')
    expect(query.match(/contributionDays/g)).toHaveLength(1)
    expect(query).toContain('to:"2025-02-10T23:59:59Z"')
    expect(query).not.toMatch(/restrictedContributionsCount|totalCommitContributions|repository\b/)
  })

  it('accepts a quiet day but rejects gaps, repeated dates, invalid counts, and mismatched totals', () => {
    const span = { from: '2025-01-01', to: '2025-01-02' }
    const first = { date: span.from, contributionCount: 0, contributionLevel: 'NONE' }
    const last = { date: span.to, contributionCount: 7, contributionLevel: 'FOURTH_QUARTILE' }
    const parse = (days: unknown[], total = 7) => parseGraphqlCalendar({ totalContributions: total, weeks: [{ contributionDays: days }] }, span)
    expect(parse([first, last])).toEqual([{ date: span.from, count: 0, level: 0 }, { date: span.to, count: 7, level: 4 }])
    expect(parse([last])).toBeNull()
    expect(parse([first, first, last])).toBeNull()
    expect(parse([{ ...first, contributionCount: null }, last])).toBeNull()
    expect(parse([first, last], 8)).toBeNull()
  })
})

describe('parseYearTotals', () => {
  it('reads every aliased year, skipping bad values and other keys', () => {
    const totals = parseYearTotals({
      user: {
        y2023: { contributionCalendar: { totalContributions: 12.6 } },
        y2024: { contributionCalendar: { totalContributions: -3 } },
        y2025: null,
        login: 'octocat',
      },
    })
    expect([...totals]).toEqual([[2023, 13]])
  })

  it.each([null, {}, { user: null }, { user: {} }, { user: { y2024: null } }])('rejects %j', (payload) => {
    expect(() => parseYearTotals(payload)).toThrow(TypeError)
  })
})

describe('toYearHistory', () => {
  it('sorts oldest first and trims the leading empty years only', () => {
    const totals = new Map([
      [2022, 5],
      [2019, 0],
      [2021, 0],
      [2023, 0],
      [2024, 7],
    ])
    expect(toYearHistory(totals, 2026)).toEqual([
      { year: 2022, total: 5 },
      { year: 2023, total: 0 },
      { year: 2024, total: 7 },
    ])
  })

  it('drops years from the future and before GitHub existed, and is null with nothing to chart', () => {
    expect(toYearHistory(new Map([[1999, 50], [2025, 10], [2027, 4]]), 2026)).toEqual([{ year: 2025, total: 10 }])
    expect(toYearHistory(new Map([[2024, 0]]), 2026)).toBeNull()
  })
})

describe('fetchYearHistory', () => {
  it('sends one authenticated GraphQL query covering the join year through the wrapped year', async () => {
    const { ctx, bodies, headers } = setup((year) => year - 2000)
    const history = await fetchYearHistory(ctx, '2021-06-01T00:00:00Z')

    expect(bodies).toHaveLength(1)
    expect(yearsOf(bodies[0].query)).toEqual([2021, 2022, 2023, 2024, 2025])
    expect(bodies[0].variables).toEqual({ login: 'octocat' })
    expect(headers[0].get('authorization')).toBe('Bearer ghp_secret')
    expect(history?.history).toEqual([
      { year: 2021, total: 21 },
      { year: 2022, total: 22 },
      { year: 2023, total: 23 },
      { year: 2024, total: 24 },
      { year: 2025, total: 25 },
    ])
  })

  it('never asks for years before 2007', async () => {
    const { ctx, bodies } = setup(() => 1)
    await fetchYearHistory(ctx, '2001-01-01T00:00:00Z')
    expect(yearsOf(bodies[0].query)[0]).toBe(2007)
  })

  it('is null for an account with no contributions, or one created after the wrapped year', async () => {
    expect((await fetchYearHistory(setup(() => 0).ctx, '2024-01-01T00:00:00Z'))?.history).toBeNull()
    const later = setup(() => 5)
    expect(await fetchYearHistory(later.ctx, '2026-02-01T00:00:00Z')).toBeNull()
    expect(later.bodies).toHaveLength(0)
  })

  it('throws on an unusable answer so the caller can warn', async () => {
    await expect(fetchYearHistory(setup(() => null).ctx, '2024-01-01T00:00:00Z')).rejects.toThrow()
    await expect(fetchYearHistory(setup(() => 1, { status: 500 }).ctx, '2024-01-01T00:00:00Z')).rejects.toThrow()
  })

  it('lets cancellation through', async () => {
    const controller = new AbortController()
    controller.abort()
    await expect(fetchYearHistory(setup(() => 1, { signal: controller.signal }).ctx, '2024-01-01T00:00:00Z')).rejects.toBeInstanceOf(AbortedError)
  })
})
