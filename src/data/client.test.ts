import { describe, expect, it, vi } from 'vitest'
import { createWrappedCache } from './cache.ts'
import { GitHubClient, GitHubRequestCoordinator, type ClientOptions, type WaitNotice } from './client.ts'
import { AbortedError, HttpError, InvalidTokenError, NetworkError, RateLimitError } from './errors.ts'
import { createFakeClock, createMockGitHub, jsonResponse, searchBody, USERNAME, type MockOptions } from './__fixtures__/mockGitHub.ts'

const identity = (json: unknown) => json
const SEARCH = '/search/issues?q=type%3Apr&per_page=1'
const USER = `/users/${USERNAME}`

describe('shared comparison request budget', () => {
  it('lets the second profile take a turn before draining searches queued by the first', async () => {
    let release!: () => void
    const pending = new Promise<void>((resolve) => { release = resolve })
    const sent: string[] = []
    const clock = createFakeClock()
    const fetchImpl: typeof fetch = async (input) => {
      const path = new URL(String(input)).pathname
      sent.push(path)
      if (path === '/a-1') await pending
      return jsonResponse({})
    }
    const coordinator = new GitHubRequestCoordinator({ authenticated: true })
    const options = { token: 'token', fetch: fetchImpl, now: clock.now, sleep: clock.sleep, coordinator }
    const a = new GitHubClient(options)
    const b = new GitHubClient(options)
    const first = a.get('/a-1', identity, { resource: 'search' })
    await vi.waitFor(() => expect(sent).toEqual(['/a-1']))
    const rest = [
      a.get('/a-2', identity, { resource: 'search' }),
      a.get('/a-3', identity, { resource: 'search' }),
      b.get('/b-1', identity, { resource: 'search' }),
      b.get('/b-2', identity, { resource: 'search' }),
    ]
    release()
    await Promise.all([first, ...rest])
    expect(sent).toEqual(['/a-1', '/b-1', '/a-2', '/b-2', '/a-3'])
  })

  it('does not refill a shared primary budget when an older response arrives late', async () => {
    let release!: () => void
    const pending = new Promise<void>((resolve) => { release = resolve })
    const fetchImpl: typeof fetch = async (input) => {
      const older = String(input).endsWith('/older')
      if (older) await pending
      return jsonResponse({}, { headers: {
        'x-ratelimit-resource': 'core', 'x-ratelimit-limit': '5000',
        'x-ratelimit-remaining': older ? '4999' : '4998', 'x-ratelimit-reset': '2000000000',
      } })
    }
    const coordinator = new GitHubRequestCoordinator({ authenticated: true })
    const a = new GitHubClient({ token: 'token', fetch: fetchImpl, coordinator })
    const b = new GitHubClient({ token: 'token', fetch: fetchImpl, coordinator })
    const older = a.get('/older', identity)
    await b.get('/newer', identity)
    release()
    await older
    expect(a.rateLimit().remaining).toBe(4998)
    expect(b.rateLimit().remaining).toBe(4998)
  })

  it.each(['core', 'graphql'] as const)('caps combined %s concurrency and retains per-client request counts', async (resource) => {
    let active = 0
    let peak = 0
    let release!: () => void
    const pending = new Promise<void>((resolve) => { release = resolve })
    const fetchImpl = vi.fn(async () => {
      active++
      peak = Math.max(peak, active)
      await pending
      active--
      return jsonResponse({ data: { ok: true } })
    })
    const coordinator = new GitHubRequestCoordinator({ authenticated: true })
    const a = new GitHubClient({ token: 'token', fetch: fetchImpl, coordinator })
    const b = new GitHubClient({ token: 'token', fetch: fetchImpl, coordinator })
    const request = (client: GitHubClient) => resource === 'graphql'
      ? client.graphql('query { viewer { login } }', {}, identity)
      : client.get('/user', identity)
    const jobs = Array.from({ length: 4 }, () => [request(a), request(b)]).flat()
    await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(3))
    expect(peak).toBe(3)
    release()
    await Promise.all(jobs)
    expect(peak).toBe(3)
    expect(a.requestsMade).toBe(4)
    expect(b.requestsMade).toBe(4)
  })

  it('paces Search across both clients and attributes waits to the requesting side', async () => {
    const clock = createFakeClock()
    const sentAt: number[] = []
    const fetchImpl = vi.fn(async () => {
      sentAt.push(clock.now())
      return jsonResponse(searchBody(1))
    })
    const coordinator = new GitHubRequestCoordinator({ authenticated: true })
    const aNotices: WaitNotice[] = []
    const bNotices: WaitNotice[] = []
    const options = { token: 'token', fetch: fetchImpl, now: clock.now, sleep: clock.sleep, coordinator }
    const a = new GitHubClient({ ...options, onWait: (notice) => aNotices.push(notice) })
    const b = new GitHubClient({ ...options, onWait: (notice) => bNotices.push(notice) })
    await Promise.all([
      a.get(SEARCH, identity, { resource: 'search', step: 'commits-a' }),
      b.get(SEARCH, identity, { resource: 'search', step: 'commits-b' }),
      a.get(SEARCH, identity, { resource: 'search', step: 'copilot-a' }),
    ])
    expect(sentAt.slice(1).every((time, index) => time - sentAt[index] >= 2_100)).toBe(true)
    expect(bNotices.some((notice) => notice.reason === 'search-pacing' && notice.step === 'commits-b')).toBe(true)
    expect(aNotices.some((notice) => notice.step === 'copilot-a')).toBe(true)
    expect(aNotices.some((notice) => notice.step === 'commits-b')).toBe(false)
  })

  it('shares an exhausted primary window with the next client', async () => {
    const clock = createFakeClock()
    const started = clock.now()
    const fetchImpl = vi.fn(async () => jsonResponse({}, { headers: {
      'x-ratelimit-resource': 'core',
      'x-ratelimit-limit': '5000',
      'x-ratelimit-remaining': '0',
      'x-ratelimit-reset': String((started + 10_000) / 1000),
    } }))
    const coordinator = new GitHubRequestCoordinator({ authenticated: true })
    const options = { token: 'token', fetch: fetchImpl, now: clock.now, sleep: clock.sleep, coordinator }
    const a = new GitHubClient(options)
    const b = new GitHubClient(options)
    await a.get(USER, identity)
    await b.get(USER, identity)
    expect(clock.now() - started).toBeGreaterThanOrEqual(11_000)
    expect(a.requestsMade).toBe(1)
    expect(b.requestsMade).toBe(1)
  })

  it('pauses both clients and lanes after a secondary limit', async () => {
    vi.useFakeTimers()
    try {
      let limited = false
      const fetchImpl = vi.fn(async () => {
        if (!limited) {
          limited = true
          return jsonResponse({ message: 'You have exceeded a secondary rate limit.' }, { status: 403, headers: { 'retry-after': '3' } })
        }
        return jsonResponse({})
      })
      const coordinator = new GitHubRequestCoordinator({ authenticated: true })
      const options = { token: 'token', fetch: fetchImpl, coordinator }
      const a = new GitHubClient(options)
      const b = new GitHubClient(options)
      const first = a.get(SEARCH, identity, { resource: 'search' })
      await vi.advanceTimersByTimeAsync(0)
      expect(fetchImpl).toHaveBeenCalledTimes(1)
      const second = b.get(USER, identity)
      await vi.advanceTimersByTimeAsync(0)
      expect(fetchImpl).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(3_000)
      await Promise.all([first, second])
      expect(fetchImpl).toHaveBeenCalledTimes(3)
    } finally {
      vi.useRealTimers()
    }
  })
})

function setup(mock: MockOptions = {}, client: ClientOptions = {}) {
  const clock = createFakeClock()
  const github = createMockGitHub({ clock: clock.now, ...mock })
  const notices: WaitNotice[] = []
  const api = new GitHubClient({
    fetch: github.fetch,
    now: clock.now,
    sleep: clock.sleep,
    onWait: (notice) => notices.push(notice),
    ...client,
  })
  return { clock, github, api, notices }
}

describe('rate-limit accounting', () => {
  it('tracks core and search budgets separately, plus the request count', async () => {
    const { api } = setup()
    await api.get(USER, identity)
    await api.get(SEARCH, identity, { resource: 'search' })

    const snapshot = api.rateLimit()
    expect(snapshot.limit).toBe(60)
    expect(snapshot.remaining).toBe(59)
    expect(snapshot.resetAt).toBe(Date.parse('2026-03-12T12:00:00Z') / 1000 + 3600)
    expect(snapshot.search).toMatchObject({ limit: 10, remaining: 9 })
    expect(snapshot.requestsMade).toBe(2)
    expect(api.requestsMade).toBe(2)
  })

  it('sends the documented GitHub headers and the token', async () => {
    const { api, github } = setup({}, { token: ' ghp_secret ' })
    expect(api.authenticated).toBe(true)
    await api.get(USER, identity)

    const [apiCall] = github.calls
    expect(apiCall.headers.get('accept')).toBe('application/vnd.github+json')
    expect(apiCall.headers.get('x-github-api-version')).toBe('2022-11-28')
    expect(apiCall.headers.get('authorization')).toBe('Bearer ghp_secret')
    expect(api.requestsMade).toBe(1)
  })
})

describe('search throttle', () => {
  it('paces a small remaining budget across its window and announces the reset countdown', async () => {
    const { api, github, notices, clock } = setup({ searchLimit: 3 })
    const started = clock.now()

    await Promise.all(Array.from({ length: 5 }, () => api.get(SEARCH, identity, { resource: 'search' })))

    expect(github.searches()).toHaveLength(5)
    const announced = notices.filter((notice) => notice.reason === 'search-window')
    expect(announced.length).toBeGreaterThan(0)
    expect(announced.at(-1)?.seconds).toBe(0)
    expect(clock.now() - started).toBeGreaterThanOrEqual(55_000)
    // Never sent a request it knew would be refused.
    expect(github.calls.every((call) => call.url.pathname.startsWith('/search/'))).toBe(true)
  })

  it.each([
    { token: undefined, gap: 6_100 },
    { token: 'ghp_secret', gap: 2_100 },
  ])('paces Search without headers at least $gap ms apart', async ({ token, gap }) => {
    const sentAt: number[] = []
    const { api, clock } = setup({
      respond: () => {
        sentAt.push(clock.now())
        return jsonResponse(searchBody(1))
      },
    }, { token })
    await Promise.all(Array.from({ length: 4 }, () => api.get(SEARCH, identity, { resource: 'search' })))
    expect(sentAt).toHaveLength(4)
    expect(sentAt.slice(1).every((time, i) => time - sentAt[i] >= gap)).toBe(true)
  })

  it('slows down proactively when Search headers report a nearly spent budget', async () => {
    const sentAt: number[] = []
    const { api, clock } = setup({
      respond: () => {
        sentAt.push(clock.now())
        return jsonResponse(searchBody(1), { headers: {
          'x-ratelimit-resource': 'search',
          'x-ratelimit-limit': '30',
          'x-ratelimit-remaining': '1',
          'x-ratelimit-reset': String(Math.ceil(clock.now() / 1000) + 60),
        } })
      },
    }, { token: 'ghp_secret' })
    await api.get(SEARCH, identity, { resource: 'search' })
    await api.get(SEARCH, identity, { resource: 'search' })
    expect(sentAt[1] - sentAt[0]).toBeGreaterThanOrEqual(30_500)
  })

  it('keeps search requests strictly serial and in call order', async () => {
    const order: string[] = []
    let inFlight = 0
    let maxInFlight = 0
    const { api } = setup({
      respond: async (call) => {
        inFlight++
        maxInFlight = Math.max(maxInFlight, inFlight)
        order.push(call.url.searchParams.get('q') ?? '')
        await Promise.resolve()
        inFlight--
        return jsonResponse(searchBody(1))
      },
    })
    await Promise.all(['a', 'b', 'c'].map((q) => api.get(`/search/issues?q=${q}`, identity, { resource: 'search' })))
    expect(order).toEqual(['a', 'b', 'c'])
    expect(maxInFlight).toBe(1)
  })

  it('caps core concurrency', async () => {
    let inFlight = 0
    let maxInFlight = 0
    const { api } = setup({
      respond: async () => {
        inFlight++
        maxInFlight = Math.max(maxInFlight, inFlight)
        await new Promise((resolve) => setTimeout(resolve, 5))
        inFlight--
        return jsonResponse({})
      },
    })
    await Promise.all(Array.from({ length: 8 }, (_, i) => api.get(`/users/u${i}`, identity)))
    expect(maxInFlight).toBe(3)
  })

  it('honours retry-after on a secondary limit and then succeeds', async () => {
    let first = true
    const { api, notices, clock } = setup({
      respond: () => {
        if (!first) return undefined
        first = false
        return jsonResponse(
          { message: 'You have exceeded a secondary rate limit. Please wait a few minutes before you try again.' },
          { status: 403, headers: { 'retry-after': '7' } },
        )
      },
    })
    const started = clock.now()
    const body = await api.get(SEARCH, (json) => json, { resource: 'search' })

    expect(body).toMatchObject({ total_count: 7 })
    const secondary = notices.filter((notice) => notice.reason === 'secondary-limit')
    expect(secondary[0].seconds).toBe(7)
    expect(secondary.at(-1)?.seconds).toBe(0)
    expect(clock.now() - started).toBeGreaterThanOrEqual(7_000)
  })

  it('backs off 60s/120s/240s without retry-after, then gives up and fails the rest fast', async () => {
    const { api, github, clock } = setup({
      respond: () => jsonResponse({ message: 'You have exceeded a secondary rate limit.' }, { status: 403 }),
    }, { maxWaitMs: 300_000 })
    const started = clock.now()
    const failure = await api.get(SEARCH, identity, { resource: 'search' }).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(RateLimitError)
    expect((failure as RateLimitError).authenticated).toBe(false)
    expect(github.searches()).toHaveLength(4)
    expect(clock.now() - started).toBeGreaterThanOrEqual(420_000)

    const before = github.calls.length
    await expect(api.get(SEARCH, identity, { resource: 'search' })).rejects.toBeInstanceOf(RateLimitError)
    expect(github.calls.length).toBe(before)
  })

  it.each(['search', 'core', 'graphql'] as const)('pauses all lanes during a %s secondary-limit cooldown', async (resource) => {
    vi.useFakeTimers()
    try {
      const sentAt: number[] = []
      const fetcher: typeof fetch = async () => {
        sentAt.push(Date.now())
        return sentAt.length === 1
          ? jsonResponse({ message: 'Secondary rate limit' }, { status: 403, headers: { 'retry-after': '7' } })
          : jsonResponse({ data: { ok: true } })
      }
      const api = new GitHubClient({ fetch: fetcher, token: 'ghp_secret' })
      const request = () => resource === 'graphql'
        ? api.graphql('query { viewer { login } }', {}, identity)
        : api.get(resource === 'search' ? SEARCH : USER, identity, { resource })
      const limited = request()
      await vi.advanceTimersByTimeAsync(0)
      expect(sentAt).toHaveLength(1)
      const search = api.get(SEARCH, identity, { resource: 'search' })
      const core = api.get(USER, identity)
      const graphql = api.graphql('query { viewer { login } }', {}, identity)
      await vi.advanceTimersByTimeAsync(6_999)
      expect(sentAt).toHaveLength(1)
      await vi.advanceTimersByTimeAsync(10_000)
      await Promise.all([limited, search, core, graphql])
      expect(sentAt).toHaveLength(5)
      expect(sentAt.slice(1).every((time) => time - sentAt[0] >= 7_000)).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })


  it('stops every lane if secondary backoff would exceed the allowed wait', async () => {
    const { api, github } = setup({
      respond: () => jsonResponse({ message: 'Secondary rate limit' }, { status: 403 }),
    }, { maxWaitMs: 30_000 })
    await expect(api.get(SEARCH, identity, { resource: 'search' })).rejects.toBeInstanceOf(RateLimitError)
    await expect(api.get(USER, identity)).rejects.toBeInstanceOf(RateLimitError)
    await expect(api.graphql('query { viewer { login } }', {}, identity)).rejects.toBeInstanceOf(RateLimitError)
    expect(github.calls).toHaveLength(1)
  })

  it('treats a 403 with exhausted budget as a primary limit and waits when the reset is near', async () => {
    let first = true
    const { api, notices, github, clock } = setup({
      respond: () => {
        if (!first) return undefined
        first = false
        return jsonResponse(
          { message: 'API rate limit exceeded for 1.2.3.4.' },
          {
            status: 403,
            headers: {
              'x-ratelimit-remaining': '0',
              'x-ratelimit-limit': '10',
              'x-ratelimit-reset': String(Math.ceil(clock.now() / 1000) + 20),
              'x-ratelimit-resource': 'search',
            },
          },
        )
      },
    })
    await api.get(SEARCH, identity, { resource: 'search' })
    expect(github.searches()).toHaveLength(2)
    expect(notices.some((notice) => notice.reason === 'search-window' && notice.seconds >= 15)).toBe(true)
  })

  it('throws RateLimitError instead of waiting when the reset is too far away', async () => {
    const { api, github } = setup({ coreLimit: 1 })
    await api.get(USER, identity)
    const failure = await api.get(USER, identity).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(RateLimitError)
    expect((failure as RateLimitError).resetAt).toBeGreaterThan(0)
    expect(github.apiCalls()).toHaveLength(1)
  })

  it('reports an authenticated RateLimitError for token holders', async () => {
    const { api } = setup({ coreLimit: 1 }, { token: 'ghp_x' })
    await api.get(USER, identity)
    const failure = await api.get(USER, identity).catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(RateLimitError)
    expect((failure as RateLimitError).authenticated).toBe(true)
  })
})

describe('conditional requests', () => {
  const etagResponse = (body: unknown) => jsonResponse(body, { headers: { etag: '"v1"' } })

  it('sends If-None-Match and serves the cached body on a 304', async () => {
    const cache = createWrappedCache({ indexedDB: null }).http
    let calls = 0
    const { api, github } = setup(
      {
        respond: (call) => {
          calls++
          if (calls === 1) return etagResponse({ name: 'Mona' })
          expect(call.headers.get('if-none-match')).toBe('"v1"')
          return new Response(null, { status: 304 })
        },
      },
      { cache },
    )
    const first = await api.get(USER, identity)
    const second = await api.get(USER, identity)

    expect(second).toEqual(first)
    expect(github.calls[0].headers.get('if-none-match')).toBeNull()
    expect(api.requestsMade).toBe(2)
  })

  it('never uses the cache for authenticated requests', async () => {
    const cache = createWrappedCache({ indexedDB: null }).http
    const { api, github } = setup({ respond: () => etagResponse({ name: 'Mona' }) }, { cache, token: 'ghp_x' })
    await api.get(USER, identity)
    await api.get(USER, identity)

    expect(github.calls.every((call) => call.headers.get('if-none-match') === null)).toBe(true)
    expect(await cache.get(`application/vnd.github+json|${USER}`)).toBeUndefined()
  })

  it('does not cache Search API responses', async () => {
    const cache = createWrappedCache({ indexedDB: null }).http
    const { api } = setup({ respond: () => etagResponse(searchBody(1)) }, { cache })
    await api.get(SEARCH, identity, { resource: 'search' })
    expect(await cache.get(`application/vnd.github+json|${SEARCH}`)).toBeUndefined()
  })
})

describe('error mapping', () => {
  it('rejects with AbortedError when the signal is already aborted', async () => {
    const controller = new AbortController()
    controller.abort()
    const { api, github } = setup({}, { signal: controller.signal })
    await expect(api.get(USER, identity)).rejects.toBeInstanceOf(AbortedError)
    expect(github.calls).toHaveLength(0)
  })

  it('rejects with AbortedError when the signal fires mid-request', async () => {
    const controller = new AbortController()
    const { api } = setup(
      {
        respond: () => {
          controller.abort()
          throw new DOMException('The operation was aborted.', 'AbortError')
        },
      },
      { signal: controller.signal },
    )
    await expect(api.get(USER, identity)).rejects.toBeInstanceOf(AbortedError)
  })

  it('cancels requests that are still queued when the signal fires', async () => {
    const controller = new AbortController()
    const { api } = setup(
      {
        respond: async () => {
          await new Promise((resolve) => setTimeout(resolve, 5))
          return jsonResponse({})
        },
      },
      { signal: controller.signal, coreConcurrency: 1 },
    )
    const running = api.get('/users/a', identity)
    const queued = api.get('/users/b', identity)
    controller.abort()
    await expect(queued).rejects.toBeInstanceOf(AbortedError)
    await running.catch(() => undefined)
  })

  it('maps a 401 with a token to InvalidTokenError and fails queued requests fast', async () => {
    const { api, github } = setup(
      { respond: () => jsonResponse({ message: 'Bad credentials' }, { status: 401 }) },
      { token: 'ghp_nope', coreConcurrency: 1 },
    )
    const results = await Promise.allSettled([api.get('/users/a', identity), api.get('/users/b', identity)])
    expect(results.map((result) => result.status === 'rejected' && result.reason)).toEqual([
      expect.any(InvalidTokenError),
      expect.any(InvalidTokenError),
    ])
    expect(github.apiCalls()).toHaveLength(1)
  })

  it('maps a 401 without a token to a plain HttpError', async () => {
    const { api } = setup({ respond: () => jsonResponse({ message: 'Requires authentication' }, { status: 401 }) })
    await expect(api.get(USER, identity)).rejects.toMatchObject({ name: 'HttpError', status: 401 })
  })

  it('maps other statuses to HttpError with the status and path', async () => {
    const { api } = setup()
    const failure = await api.get('/users/ghost', identity).catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(HttpError)
    expect(failure).toMatchObject({ status: 404, path: '/users/ghost' })
  })

  it('maps a rejected fetch to NetworkError', async () => {
    const { api } = setup({
      respond: () => {
        throw new TypeError('Failed to fetch')
      },
    })
    await expect(api.get(USER, identity)).rejects.toBeInstanceOf(NetworkError)
  })

  it('retries a transient 5xx exactly once', async () => {
    let calls = 0
    const { api, clock } = setup({
      respond: () => {
        calls++
        return calls === 1 ? jsonResponse({ message: 'Bad gateway' }, { status: 502 }) : undefined
      },
    })
    await expect(api.get(USER, (json) => json)).resolves.toMatchObject({ login: 'MonaLisa' })
    expect(calls).toBe(2)
    expect(clock.sleeps).toContain(1_000)
  })

  it('gives up after the retry when the server keeps failing', async () => {
    const { api, github } = setup({ respond: () => jsonResponse({}, { status: 503 }) })
    await expect(api.get(USER, identity)).rejects.toMatchObject({ name: 'HttpError', status: 503 })
    expect(github.apiCalls()).toHaveLength(2)
  })

  it('reports an unexpected body shape as an HttpError', async () => {
    const { api } = setup()
    const parse = () => {
      throw new Error('wrong shape')
    }
    await expect(api.get(USER, parse)).rejects.toMatchObject({ name: 'HttpError', status: 200 })
  })
})

describe('graphql', () => {
  interface Sent {
    url: string
    init: RequestInit
  }

  /** A fake GraphQL endpoint that answers from a queue and records what was sent. */
  function graphqlSetup(answers: (() => Response)[], client: ClientOptions = {}) {
    const clock = createFakeClock()
    const sent: Sent[] = []
    const queue = [...answers]
    const api = new GitHubClient({
      fetch: ((url: string, init: RequestInit) => {
        sent.push({ url, init })
        const answer = queue.shift() ?? answers.at(-1)
        return Promise.resolve(answer!())
      }) as typeof fetch,
      now: clock.now,
      sleep: clock.sleep,
      token: 'ghp_graphql_secret',
      ...client,
    })
    return { api, sent, clock }
  }

  const ok = (body: unknown, headers: Record<string, string> = {}) => () => jsonResponse(body, { headers })
  const read = (data: unknown) => data

  it('POSTs the query and variables as JSON with the token, and returns data with any partial errors', async () => {
    const errors = [{ type: 'FORBIDDEN', message: 'Resource protected by organization SAML enforcement.' }]
    const { api, sent } = graphqlSetup([ok({ data: { viewer: { login: 'monalisa' } }, errors })])
    const result = await api.graphql('query($a:Int){ viewer{ login } }', { a: 1 }, read)

    expect(result).toEqual({ data: { viewer: { login: 'monalisa' } }, errors })
    expect(sent).toHaveLength(1)
    expect(sent[0].url).toBe('https://api.github.com/graphql')
    expect(sent[0].init.method).toBe('POST')
    expect(JSON.parse(String(sent[0].init.body))).toEqual({ query: 'query($a:Int){ viewer{ login } }', variables: { a: 1 } })
    const headers = new Headers(sent[0].init.headers)
    expect(headers.get('authorization')).toBe('Bearer ghp_graphql_secret')
    expect(headers.get('content-type')).toBe('application/json')
    expect(String(sent[0].init.body)).not.toContain('ghp_graphql_secret')
    expect(api.requestsMade).toBe(1)
  })

  it('has no errors when GitHub sends none', async () => {
    const { api } = graphqlSetup([ok({ data: { ok: true } })])
    await expect(api.graphql('query{ ok }', {}, read)).resolves.toEqual({ data: { ok: true }, errors: [] })
  })

  it.each([
    ['FORBIDDEN', 403],
    ['INSUFFICIENT_SCOPES', 403],
    ['NOT_FOUND', 404],
    ['SOMETHING_ELSE', 400],
  ])('throws HttpError(%s -> %i) when there is no data, without echoing GitHub text', async (type, status) => {
    const { api } = graphqlSetup([ok({ errors: [{ type, message: 'details with ghp_graphql_secret' }] })])
    const failure = await api.graphql('query{ x }', {}, read).catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(HttpError)
    expect(failure).toMatchObject({ status, path: '/graphql' })
    expect(String((failure as Error).message)).not.toContain('ghp_graphql_secret')
  })

  it('reports a body the parser rejects as an HttpError', async () => {
    const { api } = graphqlSetup([ok({ data: { wrong: true } })])
    const parse = () => {
      throw new TypeError('wrong shape')
    }
    await expect(api.graphql('query{ x }', {}, parse)).rejects.toMatchObject({ name: 'HttpError', status: 200 })
  })

  it('maps a 401 to InvalidTokenError and fails the rest fast', async () => {
    const { api, sent } = graphqlSetup([() => jsonResponse({ message: 'Bad credentials' }, { status: 401 })])
    await expect(api.graphql('query{ a }', {}, read)).rejects.toBeInstanceOf(InvalidTokenError)
    await expect(api.graphql('query{ b }', {}, read)).rejects.toBeInstanceOf(InvalidTokenError)
    expect(sent).toHaveLength(1)
  })

  it('waits out a nearby RATE_LIMITED answer (HTTP 200) and then succeeds', async () => {
    const reset = String(Date.parse('2026-03-12T12:00:00Z') / 1000 + 5)
    const limited = ok({ errors: [{ type: 'RATE_LIMITED', message: 'API rate limit exceeded' }] }, { 'x-ratelimit-reset': reset, 'x-ratelimit-resource': 'graphql' })
    const { api, sent, clock } = graphqlSetup([limited, ok({ data: { ok: 1 } })])
    await expect(api.graphql('query{ ok }', {}, read)).resolves.toMatchObject({ data: { ok: 1 } })
    expect(sent).toHaveLength(2)
    expect(clock.sleeps.reduce((total, ms) => total + ms, 0)).toBeGreaterThanOrEqual(5_000)
  })

  it('throws RateLimitError when the reset is too far away, then fails later queries fast', async () => {
    const reset = String(Date.parse('2026-03-12T12:00:00Z') / 1000 + 3600)
    const limited = ok({ errors: [{ type: 'RATE_LIMITED', message: 'API rate limit exceeded' }] }, { 'x-ratelimit-reset': reset })
    const { api, sent } = graphqlSetup([limited])
    await expect(api.graphql('query{ a }', {}, read)).rejects.toMatchObject({ name: 'RateLimitError', authenticated: true })
    await expect(api.graphql('query{ b }', {}, read)).rejects.toBeInstanceOf(RateLimitError)
    expect(sent).toHaveLength(1)
  })

  it('does not let an exhausted GraphQL budget block REST calls', async () => {
    const reset = String(Date.parse('2026-03-12T12:00:00Z') / 1000 + 3600)
    const { api } = setup({}, { token: 'ghp_graphql_secret' })
    const limited = graphqlSetup([ok({ errors: [{ type: 'RATE_LIMITED', message: 'x' }] }, { 'x-ratelimit-reset': reset })])
    await expect(limited.api.graphql('query{ a }', {}, read)).rejects.toBeInstanceOf(RateLimitError)
    await expect(api.get(USER, identity)).resolves.toBeDefined()
  })

  it('cancels with AbortedError when the signal is already aborted', async () => {
    const controller = new AbortController()
    controller.abort()
    const { api, sent } = graphqlSetup([ok({ data: {} })], { signal: controller.signal })
    await expect(api.graphql('query{ a }', {}, read)).rejects.toBeInstanceOf(AbortedError)
    expect(sent).toHaveLength(0)
  })
})
