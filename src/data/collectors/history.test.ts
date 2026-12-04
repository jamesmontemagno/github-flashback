import { describe, expect, it } from 'vitest'
import { GitHubClient } from '../client.ts'
import { AbortedError } from '../errors.ts'
import { FALLBACK_YEAR_CAP, fetchYearHistory, parseYearTotals, toYearHistory } from './history.ts'

const NOW = new Date('2026-12-03T12:00:00Z')
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** A fake community API: `respond` sees the `y` query value and the login. */
function setup(respond: (y: string, login: string) => Response | Promise<Response>, signal?: AbortSignal) {
  const urls: URL[] = []
  const fetchImpl = ((input: RequestInfo | URL) => {
    const url = new URL(String(input))
    urls.push(url)
    return Promise.resolve(respond(url.searchParams.get('y') ?? '', decodeURIComponent(url.pathname.split('/').pop() ?? '')))
  }) as typeof fetch
  return { urls, client: new GitHubClient({ fetch: fetchImpl, signal }) }
}

const allPayload = {
  total: { '2011': 4, '2012': 1, '2013': 0, '2014': 18, '2026': 3_731 },
  contributions: [{ date: '2026-01-01', count: 4, level: 1 }],
}

describe('parseYearTotals', () => {
  it('reads the per-year totals of a y=all payload', () => {
    expect([...parseYearTotals(allPayload)]).toEqual([
      [2011, 4],
      [2012, 1],
      [2013, 0],
      [2014, 18],
      [2026, 3_731],
    ])
  })

  it('skips non-year keys and bad values but keeps the good ones', () => {
    const totals = parseYearTotals({ total: { lastYear: 9, '2024': 12.6, '2025': -3, '2023': 'x', '99999': 1 } })
    expect([...totals]).toEqual([[2024, 13]])
  })

  it.each([null, [], 'nope', {}, { total: [] }, { total: {} }, { total: { lastYear: 5 } }])('rejects %j', (payload) => {
    expect(() => parseYearTotals(payload)).toThrow(TypeError)
  })
})

describe('toYearHistory', () => {
  it('sorts oldest first and trims the leading empty years only', () => {
    const totals = new Map([
      [2022, 5],
      [2019, 0],
      [2020, 0],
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

  it('drops years from the future and before GitHub existed', () => {
    const totals = new Map([
      [1999, 50],
      [2025, 10],
      [2027, 4],
    ])
    expect(toYearHistory(totals, 2026)).toEqual([{ year: 2025, total: 10 }])
  })

  it('is null when there is nothing to chart', () => {
    expect(toYearHistory(new Map(), 2026)).toBeNull()
    expect(toYearHistory(new Map([[2024, 0], [2025, 0]]), 2026)).toBeNull()
  })
})

describe('fetchYearHistory', () => {
  it('uses a single y=all request and returns every year since the first contribution', async () => {
    const { client, urls } = setup(() => json(allPayload))
    const history = await fetchYearHistory(client, 'octocat', { now: NOW })

    expect(urls).toHaveLength(1)
    expect(urls[0]?.origin).toBe('https://github-contributions-api.jogruber.de')
    expect(urls[0]?.pathname).toBe('/v4/octocat')
    expect(urls[0]?.searchParams.get('y')).toBe('all')
    expect(history).toEqual([
      { year: 2011, total: 4 },
      { year: 2012, total: 1 },
      { year: 2013, total: 0 },
      { year: 2014, total: 18 },
      { year: 2026, total: 3_731 },
    ])
  })

  it('encodes the login and never sends credentials', async () => {
    const seen: RequestInit[] = []
    const client = new GitHubClient({
      token: 'ghp_secret',
      fetch: ((_input: RequestInfo | URL, init?: RequestInit) => {
        seen.push(init ?? {})
        return Promise.resolve(json(allPayload))
      }) as typeof fetch,
    })
    await fetchYearHistory(client, 'a b', { now: NOW })
    expect(JSON.stringify(seen)).not.toContain('ghp_secret')
    expect(seen[0]?.credentials).toBe('omit')
  })

  it('falls back to bounded per-year requests when y=all has an unusable body', async () => {
    const { client, urls } = setup((y) =>
      y === 'all' ? json({ nope: true }) : json({ total: { [y]: Number(y) - 2000 }, contributions: [] }),
    )
    const history = await fetchYearHistory(client, 'octocat', { now: NOW })

    expect(urls.map((u) => u.searchParams.get('y'))).toEqual(['all', ...Array.from({ length: FALLBACK_YEAR_CAP }, (_, i) => String(2026 - i))])
    expect(history).toHaveLength(FALLBACK_YEAR_CAP)
    expect(history?.[0]).toEqual({ year: 2019, total: 19 })
    expect(history?.at(-1)).toEqual({ year: 2026, total: 26 })
  })

  it('falls back when the service rejects the y=all parameter', async () => {
    const { client } = setup((y) => (y === 'all' ? json({ error: 'bad y' }, 400) : json({ total: { [y]: 3 } })))
    expect(await fetchYearHistory(client, 'octocat', { now: NOW })).toHaveLength(FALLBACK_YEAR_CAP)
  })

  it('stops the fallback at the first year that fails, so there is no hole in the middle', async () => {
    const { client } = setup((y) => {
      if (y === 'all') return json('garbage')
      if (y === '2023') return json({ error: 'boom' }, 400)
      return json({ total: { [y]: 10 } })
    })
    expect(await fetchYearHistory(client, 'octocat', { now: NOW })).toEqual([
      { year: 2024, total: 10 },
      { year: 2025, total: 10 },
      { year: 2026, total: 10 },
    ])
  })

  it.each([404, 429, 500, 503])('gives up quietly without more requests on HTTP %i', async (status) => {
    const { client, urls } = setup(() => json({ error: 'nope' }, status))
    expect(await fetchYearHistory(client, 'ghost', { now: NOW })).toBeNull()
    expect(urls).toHaveLength(1)
  })

  it('returns null when the network is down', async () => {
    const client = new GitHubClient({ fetch: (() => Promise.reject(new TypeError('Failed to fetch'))) as typeof fetch })
    expect(await fetchYearHistory(client, 'octocat', { now: NOW })).toBeNull()
  })

  it('returns null for an account with no contributions at all', async () => {
    const { client } = setup(() => json({ total: { '2024': 0, '2025': 0 } }))
    expect(await fetchYearHistory(client, 'newbie', { now: NOW })).toBeNull()
  })

  it('lets cancellation through', async () => {
    const controller = new AbortController()
    controller.abort()
    const { client } = setup(() => json(allPayload), controller.signal)
    await expect(fetchYearHistory(client, 'octocat', { now: NOW })).rejects.toBeInstanceOf(AbortedError)
  })
})
