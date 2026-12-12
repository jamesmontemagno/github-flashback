/**
 * A tiny in-memory GitHub for tests: routes the API calls the collectors make to the JSON fixtures next to this
 * file, tracks rate-limit headers like the real thing, and records every request. No network is ever touched.
 */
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
  /** Request body, when one was sent (GraphQL). */
  body?: string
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
  /**
   * Answer the token-run GraphQL fast paths (batched search, account bundle, languages) from the same fixtures as
   * REST. Off by default, so `/graphql` 404s and collectors fall back to REST.
   */
  graphql?: boolean
  /** Starred repos GraphQL reports as private (REST's public star list never includes them). */
  privateStars?: string[]
  /** Body of `github.com/<user>.contribs`, the profile graph. Without it that request 404s (no API budget is spent). */
  profileGraph?: unknown
}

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
    const items = q.includes('Co-authored-by: Copilot') ? searchCommits.items.slice(0, 1) : firstChunk(q) ? searchCommits.items : []
    return searchBody(items.length, items)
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

interface RestSearchItem {
  number?: number
  title?: string
  html_url?: string
  repository_url?: string
  state?: string
  comments?: number
  created_at?: string
  closed_at?: string | null
  user?: { login?: string; avatar_url?: string }
  pull_request?: { merged_at?: string | null }
}

/** The GraphQL `search` node GitHub would return for a REST Search item. */
function toGraphqlNode(item: RestSearchItem) {
  return {
    __typename: item.pull_request ? 'PullRequest' : 'Issue',
    number: item.number,
    title: item.title,
    url: item.html_url,
    createdAt: item.created_at,
    closedAt: item.closed_at ?? null,
    state: item.state === 'open' ? 'OPEN' : 'CLOSED',
    comments: { totalCount: item.comments ?? 0 },
    author: { login: item.user?.login, avatarUrl: item.user?.avatar_url },
    repository: { nameWithOwner: item.repository_url?.replace('https://api.github.com/repos/', '') },
    ...(item.pull_request ? { mergedAt: item.pull_request.merged_at ?? null } : {}),
  }
}

const noMorePages = { hasNextPage: false, endCursor: null }

function graphqlUser(query: string, privateStars: readonly string[]) {
  const fields: Record<string, unknown> = {}
  if (query.includes('databaseId')) {
    Object.assign(fields, {
      login: user.login,
      databaseId: user.id,
      name: user.name,
      avatarUrl: user.avatar_url,
      url: user.html_url,
      bio: user.bio,
      company: user.company,
      location: user.location,
      createdAt: user.created_at,
      followers: { totalCount: user.followers },
      following: { totalCount: user.following },
      gists: { totalCount: user.public_gists },
    })
  }
  if (query.includes('repositories(')) {
    fields.repositories = {
      totalCount: repos.length,
      pageInfo: noMorePages,
      nodes: repos.map((repo) => ({
        nameWithOwner: repo.full_name,
        url: repo.html_url,
        stargazerCount: repo.stargazers_count,
        primaryLanguage: repo.language ? { name: repo.language } : null,
        createdAt: repo.created_at,
        pushedAt: repo.pushed_at,
        isFork: repo.fork,
        isArchived: repo.archived,
      })),
    }
  }
  if (query.includes('starredRepositories(')) {
    fields.starredRepositories = {
      pageInfo: noMorePages,
      edges: starred.map((star) => ({ starredAt: star.starred_at, node: { isPrivate: privateStars.includes(star.repo.full_name) } })),
    }
  }
  return fields
}

/** Answers the fast-path GraphQL documents; anything else (Boost's documents) is `null` -> 404. */
function graphqlRoute(body: string | undefined, privateStars: readonly string[]): unknown {
  const { query = '', variables = {} } = JSON.parse(body ?? '{}') as { query?: string; variables?: Record<string, unknown> }
  const data: Record<string, unknown> = {}
  if (query.includes('search(query:$q')) {
    for (const match of query.matchAll(/s(\d+): search\(query:\$q\d+,type:(\w+)/g)) {
      const q = String(variables[`q${match[1]}`] ?? '').replace(/\s*sort:\S+/g, '')
      if (match[2] === 'REPOSITORY') {
        data[`s${match[1]}`] = { repositoryCount: (searchRoute('repositories', q) as { total_count: number }).total_count }
      } else {
        const result = searchRoute('issues', q) as { total_count: number; items: RestSearchItem[] }
        data[`s${match[1]}`] = { issueCount: result.total_count, nodes: result.items.map(toGraphqlNode) }
      }
    }
    return { data }
  }
  if (query.includes('repository(owner:$o')) {
    for (const match of query.matchAll(/r(\d+): repository\(/g)) {
      data[`r${match[1]}`] = {
        languages: { edges: [{ size: 9000, node: { name: 'TypeScript' } }, { size: 1000, node: { name: 'JavaScript' } }] },
      }
    }
    return { data }
  }
  if (query.includes('user(login:$login)')) {
    const login = String(variables.login ?? '').toLowerCase()
    return { data: { user: login === USERNAME ? graphqlUser(query, privateStars) : null } }
  }
  return null
}

export function createMockGitHub(options: MockOptions = {}): MockGitHub {
  const clock = options.clock ?? (() => Date.now())
  const calls: RecordedCall[] = []
  // Windows roll over with the injected clock, like GitHub's do.
  const budgets = {
    core: { limit: options.coreLimit ?? 60, remaining: options.coreLimit ?? 60, window: 3600, resetAt: 0 },
    search: { limit: options.searchLimit ?? 10, remaining: options.searchLimit ?? 10, window: 60, resetAt: 0 },
    graphql: { limit: 5000, remaining: 5000, window: 3600, resetAt: 0 },
  }

  const spend = (resource: 'core' | 'search' | 'graphql') => {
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

  const route = (call: RecordedCall): Response => {
    const url = call.url
    const path = url.pathname.toLowerCase()
    if (url.hostname === 'github.com') {
      return path === `/${USERNAME}.contribs` && options.profileGraph !== undefined
        ? jsonResponse(options.profileGraph)
        : jsonResponse({ error: 'Not Found' }, { status: 404 })
    }
    if (options.graphql && path === '/graphql') {
      const { headers } = spend('graphql')
      const answer = graphqlRoute(call.body, options.privateStars ?? [])
      return answer ? jsonResponse(answer, { headers }) : jsonResponse({ message: 'Not Found' }, { status: 404, headers })
    }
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
    if (path === `/users/${USERNAME}/repos`) {
      const member = [{ full_name: 'octo-org/platform', private: false, stargazers_count: 123 }]
      return jsonResponse(url.searchParams.get('type') === 'member' ? member : repos, { headers: core })
    }
    if (path === `/users/${USERNAME}/starred`) return jsonResponse(starred, { headers: core })
    if (/^\/repos\/[^/]+\/[^/]+\/languages$/.test(path)) {
      return jsonResponse({ TypeScript: 9000, JavaScript: 1000 }, { headers: core })
    }
    return jsonResponse({ message: 'Not Found' }, { status: 404, headers: core })
  }

  const mockFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    const call: RecordedCall = { url, headers: new Headers(init?.headers) }
    if (typeof init?.body === 'string') call.body = init.body
    if (init?.signal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError')
    calls.push(call)
    return (await options.respond?.(call)) ?? route(call)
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
