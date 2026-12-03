/**
 * A tiny in-memory GitHub for tests: routes the API calls the collectors make to the JSON fixtures next to this
 * file, tracks rate-limit headers like the real thing, and records every request. No network is ever touched.
 */
import contributions2024 from './contributions-2024.json'
import contributions2025 from './contributions-2025.json'
import organization from './organization.json'
import orgs from './orgs.json'
import repos from './repos.json'
import searchCommits from './search-commits.json'
import searchIssues from './search-issues.json'
import searchPrs from './search-prs.json'
import searchThreads from './search-threads.json'
import starred from './starred.json'
import user from './user.json'

export interface RecordedCall {
  url: URL
  headers: Headers
}

export interface MockGitHub {
  fetch: typeof fetch
  calls: RecordedCall[]
  /** Calls to api.github.com only. */
  apiCalls(): RecordedCall[]
  /** Search API calls whose decoded `q` contains `needle`. */
  searches(needle?: string): RecordedCall[]
}

export interface MockOptions {
  /** Take over a request by returning a Response; return undefined to use the default routes. */
  respond?: (call: RecordedCall) => Response | Promise<Response> | undefined
  /** Epoch milliseconds, used for `x-ratelimit-reset`. */
  clock?: () => number
  coreLimit?: number
  searchLimit?: number
}

export const CALENDAR_HOST = 'github-contributions-api.jogruber.de'
export const USERNAME = 'monalisa'

/** A clock whose `sleep` simply advances time, so throttling logic can be tested instantly and deterministically. */
export function createFakeClock(startIso = '2026-03-12T12:00:00Z') {
  let current = Date.parse(startIso)
  const sleeps: number[] = []
  return {
    now: () => current,
    sleep: (ms: number, signal?: AbortSignal): Promise<void> => {
      if (signal?.aborted) return Promise.reject(new DOMException('The operation was aborted.', 'AbortError'))
      sleeps.push(ms)
      current += ms
      return Promise.resolve()
    },
    /** Every pause the code under test asked for, in order. */
    sleeps,
    advance: (ms: number) => {
      current += ms
    },
  }
}

export function jsonResponse(body: unknown, init: { status?: number; headers?: Record<string, string> } = {}): Response {
  return new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers: { 'content-type': 'application/json', ...init.headers },
  })
}

export function searchBody(total: number, items: unknown[] = [], incomplete = false) {
  return { total_count: total, incomplete_results: incomplete, items }
}

const firstChunk = (q: string) => /(?:created|author-date):\d{4}-01-01\.\./.test(q)

/** Default Search API answers. Only the first date chunk returns items, so chunked samples never duplicate. */
function searchRoute(kind: string, q: string): unknown {
  if (kind === 'repositories') return searchBody(4)
  if (kind === 'commits') {
    if (q.includes('Co-authored-by: Copilot')) return searchBody(5)
    return searchBody(10, firstChunk(q) ? searchCommits.items : [])
  }
  if (q.includes('app/copilot-swe-agent')) {
    if (q.includes('is:merged')) return searchBody(3)
    return searchBody(4, searchPrs.items.slice(0, 1))
  }
  if (q.includes('reviewed-by:app/copilot-pull-request-reviewer')) return searchBody(2)
  if (q.includes('reviewed-by:') || q.includes('commenter:')) return searchBody(12, searchThreads.items)
  if (q.includes('-user:')) return searchBody(5)
  if (q.includes('type:issue')) {
    if (q.includes('closed:')) return searchBody(2)
    return searchBody(3, firstChunk(q) ? searchIssues.items : [])
  }
  if (q.includes('is:merged')) return searchBody(4)
  return searchBody(7, firstChunk(q) ? searchPrs.items : [])
}

export function createMockGitHub(options: MockOptions = {}): MockGitHub {
  const clock = options.clock ?? (() => Date.now())
  const calls: RecordedCall[] = []
  // Windows roll over with the injected clock, like GitHub's do.
  const budgets = {
    core: { limit: options.coreLimit ?? 60, remaining: options.coreLimit ?? 60, window: 3600, resetAt: 0 },
    search: { limit: options.searchLimit ?? 10, remaining: options.searchLimit ?? 10, window: 60, resetAt: 0 },
  }

  const spend = (resource: 'core' | 'search') => {
    const budget = budgets[resource]
    if (budget.resetAt === 0 || clock() >= budget.resetAt * 1000) {
      budget.remaining = budget.limit
      budget.resetAt = Math.ceil(clock() / 1000) + budget.window
    }
    const exhausted = budget.remaining === 0
    if (!exhausted) budget.remaining--
    const headers = {
      'x-ratelimit-limit': String(budget.limit),
      'x-ratelimit-remaining': String(budget.remaining),
      'x-ratelimit-reset': String(budget.resetAt),
      'x-ratelimit-resource': resource,
    }
    return { exhausted, headers }
  }

  const route = (url: URL): Response => {
    if (url.hostname === CALENDAR_HOST) {
      return url.searchParams.get('y') === '2024' ? jsonResponse(contributions2024) : jsonResponse(contributions2025)
    }
    const path = url.pathname.toLowerCase()
    const resource = path.startsWith('/search/') ? 'search' : 'core'
    const { exhausted, headers: core } = spend(resource)
    if (exhausted) return jsonResponse({ message: 'API rate limit exceeded' }, { status: 403, headers: core })
    if (resource === 'search') {
      const kind = path.slice('/search/'.length)
      return jsonResponse(searchRoute(kind, url.searchParams.get('q') ?? ''), { headers: core })
    }
    if (path === `/users/${USERNAME}`) return jsonResponse(user, { headers: core })
    if (path === '/users/github') return jsonResponse(organization, { headers: core })
    if (path === `/users/${USERNAME}/orgs`) return jsonResponse(orgs, { headers: core })
    if (path === `/users/${USERNAME}/repos`) return jsonResponse(repos, { headers: core })
    if (path === `/users/${USERNAME}/starred`) return jsonResponse(starred, { headers: core })
    return jsonResponse({ message: 'Not Found' }, { status: 404, headers: core })
  }

  const mockFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    const call: RecordedCall = { url, headers: new Headers(init?.headers) }
    if (init?.signal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError')
    calls.push(call)
    return (await options.respond?.(call)) ?? route(url)
  }

  const decodedQuery = (call: RecordedCall) => call.url.searchParams.get('q') ?? ''
  return {
    fetch: mockFetch,
    calls,
    apiCalls: () => calls.filter((call) => call.url.hostname === 'api.github.com'),
    searches: (needle = '') =>
      calls.filter((call) => call.url.pathname.startsWith('/search/') && decodedQuery(call).includes(needle)),
  }
}
