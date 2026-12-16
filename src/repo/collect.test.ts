import { describe, expect, it } from 'vitest'
import { createFakeClock, jsonResponse, searchBody, type RecordedCall } from '../data/__fixtures__/mockGitHub.ts'
import type { WrappedCache } from '../data/cache.ts'
import { AbortedError, InvalidTokenError, NetworkError, RateLimitError } from '../data/errors.ts'
import { collectRepo, collectRepoRaw, REPO_REQUEST_BUDGET, REPO_STEPS, type RepoProgress } from './collect.ts'
import { RepoNotFoundError } from './errors.ts'

const NOW = new Date('2026-02-10T12:00:00Z')
const SLUG = '/repos/acme/widgets'

const iso = (ms: number): string => new Date(ms).toISOString()
const DAY = 86_400_000

function repoBody(overrides: Record<string, unknown> = {}) {
  return {
    name: 'widgets',
    owner: { login: 'acme', avatar_url: 'https://avatars.githubusercontent.com/u/1' },
    description: 'Widgets for everyone',
    stargazers_count: 120,
    forks_count: 12,
    language: 'Go',
    license: { spdx_id: 'MIT', name: 'MIT License' },
    created_at: '2019-05-04T10:00:00Z',
    archived: false,
    fork: false,
    size: 4200,
    ...overrides,
  }
}

/** 90 stars before 2025 and 30 during it. */
const starTimes = (): string[] => {
  const early = Array.from({ length: 90 }, (_, i) => iso(Date.parse('2020-01-01T00:00:00Z') + i * 15 * DAY))
  const during = Array.from({ length: 30 }, (_, i) => iso(Date.parse('2025-01-05T00:00:00Z') + i * 10 * DAY))
  return [...early, ...during]
}

/** GitHub's star history: Sunday-first calendar weeks with per-day counts, newest first, back to the creation week. */
function starHistory(starDates: string[]) {
  const perDay = new Map<number, number>()
  for (const date of starDates) {
    const day = Math.floor(Date.parse(date) / DAY)
    perDay.set(day, (perDay.get(day) ?? 0) + 1)
  }
  const weeks: { week: number; total: number; days: number[] }[] = []
  for (let start = Date.parse('2026-02-08T00:00:00Z'); start >= Date.parse('2019-04-28T00:00:00Z'); start -= 7 * DAY) {
    const days = Array.from({ length: 7 }, (_, d) => perDay.get(start / DAY + d) ?? 0)
    weeks.push({ week: start / 1000, total: days.reduce((a, b) => a + b, 0), days })
  }
  return weeks
}

/** A year of weekly entries ending in the week of `NOW`, the shape `stats/commit_activity` answers with. */
function commitActivity() {
  const lastSunday = Date.parse('2026-02-08T00:00:00Z') / 1000
  return Array.from({ length: 52 }, (_, i) => {
    const week = lastSunday - (51 - i) * 7 * 86_400
    const days = [0, 2, 1, 0, 3, 0, 0]
    return { week, total: days.reduce((a, b) => a + b, 0), days }
  })
}

const contributorStats = (ana = 40, ben = 7) => [
  { author: { login: 'ana', avatar_url: 'https://a.test/ana', type: 'User' }, weeks: [{ w: Date.parse('2025-03-02T00:00:00Z') / 1000, c: ana }] },
  { author: { login: 'ben', avatar_url: 'https://a.test/ben', type: 'User' }, weeks: [{ w: Date.parse('2025-03-09T00:00:00Z') / 1000, c: ben }] },
]

const dated = (createdAt: string, closedAt: string) => ({ created_at: createdAt, closed_at: closedAt, pull_request: { merged_at: closedAt } })

interface World {
  /** Statistics endpoints: a body, or a status for every attempt ('202' keeps GitHub "computing"). */
  stats?: Partial<Record<'commit_activity' | 'contributors' | 'punch_card', unknown | { status: number }>>
  repo?: Response | Record<string, unknown>
  /** Runs first; return a Response to take over a request. */
  respond?: (call: RecordedCall) => Response | undefined
  /** Answer the GraphQL issue-search batches and public commit history used by authenticated runs. */
  graphql?: boolean
  historyErrors?: boolean
  searchTotals?: Partial<Record<'prs' | 'merged' | 'unmerged' | 'issues' | 'closedIssues' | 'commits' | 'copilotCoAuthored' | 'copilotAgentCommits' | 'copilotAgentPrs' | 'copilotReviewed' | 'copilotPriorCoAuthored' | 'copilotPriorAgentCommits', number>>
  /** How many of the Copilot coding agent's pull requests in the answer are merged (default: none). */
  copilotAgentMerged?: number
  starDates?: string[]
  commits?: (ReturnType<typeof commitAuthor> & { coAuthors?: (string | null)[] })[]
}

const commitAuthor = (sha: string, login: string | null, date = '2025-03-10T12:00:00Z', bot = false) => ({
  sha,
  commit: { committer: { date } },
  author: login ? { login, avatar_url: `https://avatars.githubusercontent.com/${login}`, type: bot ? 'Bot' : 'User' } : null,
})

interface HistoryRequest {
  owner: string
  repo: string
  since: string
  until: string
  after: string | null
}

function historyRequest(call: RecordedCall): HistoryRequest | undefined {
  if (!call.body?.includes('ContributorHistory')) return undefined
  return JSON.parse(call.body).variables
}

const historyCursor = (since: string, offset: number) => `cursor:${since.slice(0, 10)}:${offset}`

function createWorld(world: World = {}) {
  const calls: RecordedCall[] = []
  const clock = createFakeClock('2026-02-10T12:00:00Z')
  let searching = 0
  let maxSearching = 0
  const totals = {
    prs: 40, merged: 30, unmerged: 4, issues: 25, closedIssues: 20, commits: 300,
    copilotCoAuthored: 0, copilotAgentCommits: 0, copilotAgentPrs: 0, copilotReviewed: 0, copilotPriorCoAuthored: 0, copilotPriorAgentCommits: 0,
    ...world.searchTotals,
  }
  const history = starHistory(world.starDates ?? starTimes())
  const datedCommits = (since: string, until: string) =>
    world.commits?.filter(({ commit: { committer: { date } } }) => Date.parse(date) >= Date.parse(since) && Date.parse(date) <= Date.parse(until))

  const contributorHistory = ({ since, until, after }: HistoryRequest) => {
    const matches: NonNullable<World['commits']> = datedCommits(since, until)
      ?? Array.from({ length: totals.commits }, (_, i) => commitAuthor(`sha-${i}`, i < 7 ? 'ben' : 'ana'))
    const offset = after ? Number(after.split(':').at(-1)) : 0
    if (after && after !== historyCursor(since, offset)) return jsonResponse({ errors: [{ type: 'INVALID_CURSOR' }] })
    const nodes = matches.slice(offset, offset + 100).map(({ sha, commit, author, coAuthors }) => {
      const logins = [author?.login ?? null, ...(coAuthors ?? [])]
      return {
        oid: sha, committedDate: commit.committer.date,
        authors: {
          pageInfo: { hasNextPage: logins.length > 100 },
          nodes: logins.slice(0, 100).map((login) => login
            ? { user: { login, avatarUrl: `https://avatars.githubusercontent.com/${login}` } }
            : { user: null, name: 'Unlinked Author', email: 'unlinked@example.com' }),
        },
      }
    })
    const pageInfo = { hasNextPage: matches.length > offset + 100, endCursor: historyCursor(since, offset + nodes.length) }
    return jsonResponse({
      data: { repository: { visibility: 'PUBLIC', defaultBranchRef: { target: { history: { nodes, pageInfo } } } } },
      ...(world.historyErrors && { errors: [{ type: 'FORBIDDEN', message: 'raw error text' }] }),
    })
  }
  const searchAnswer = (q: string) => {
    if (q.includes('author:app/copilot-swe-agent')) {
      const items = Array.from({ length: Math.min(totals.copilotAgentPrs, 100) }, (_, i) => ({
        created_at: '2025-04-01T00:00:00Z',
        closed_at: '2025-04-02T00:00:00Z',
        pull_request: { merged_at: i < (world.copilotAgentMerged ?? 0) ? '2025-04-02T00:00:00Z' : null },
      }))
      return searchBody(totals.copilotAgentPrs, items)
    }
    if (q.includes('reviewed-by:app/copilot-pull-request-reviewer')) return searchBody(totals.copilotReviewed)
    if (q.includes('is:pr is:merged')) {
      const items = Array.from({ length: 30 }, (_, i) => dated(iso(Date.parse('2025-04-01T00:00:00Z') + i * DAY), iso(Date.parse('2025-04-01T00:00:00Z') + i * DAY + 6 * 3_600_000)))
      return searchBody(totals.merged, items)
    }
    if (q.includes('is:pr is:unmerged')) return searchBody(totals.unmerged)
    if (q.includes('is:pr')) return searchBody(totals.prs)
    if (q.includes('is:issue closed:')) {
      const items = Array.from({ length: 10 }, (_, i) => dated(iso(Date.parse('2025-05-01T00:00:00Z') + i * DAY), iso(Date.parse('2025-05-03T00:00:00Z') + i * DAY)))
      return searchBody(totals.closedIssues, items)
    }
    return searchBody(totals.issues)
  }

  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    const call: RecordedCall = { url, headers: new Headers(init?.headers) }
    if (typeof init?.body === 'string') call.body = init.body
    calls.push(call)
    const taken = world.respond?.(call)
    if (taken) return taken
    const path = url.pathname.toLowerCase()

    if (path === '/graphql') {
      if (!world.graphql) return jsonResponse({ message: 'Not Found' }, { status: 404 })
      const request = historyRequest(call)
      if (request) return contributorHistory(request)
      const { query = '', variables = {} } = JSON.parse(call.body ?? '{}') as { query?: string; variables?: Record<string, unknown> }
      const data: Record<string, unknown> = {}
      for (const match of query.matchAll(/s(\d+): search\(query:\$q\d+,type:ISSUE/g)) {
        const index = match[1]
        const result = searchAnswer(String(variables[`q${index}`] ?? '')) as { total_count: number; items: Record<string, unknown>[] }
        data[`s${index}`] = {
          issueCount: result.total_count,
          nodes: result.items.map((item) => {
            const pullRequest = item.pull_request as { merged_at?: string | null } | undefined
            return {
              __typename: pullRequest ? 'PullRequest' : 'Issue',
              number: item.number,
              title: item.title,
              url: item.html_url,
              createdAt: item.created_at,
              closedAt: item.closed_at,
              state: item.state === 'open' ? 'OPEN' : 'CLOSED',
              comments: { totalCount: item.comments ?? 0 },
              author: { login: (item.user as { login?: string } | undefined)?.login ?? '', avatarUrl: (item.user as { avatar_url?: string } | undefined)?.avatar_url ?? '' },
              repository: { nameWithOwner: 'acme/widgets' },
              ...(pullRequest ? { mergedAt: pullRequest.merged_at ?? null } : {}),
            }
          }),
        }
      }
      return jsonResponse({ data })
    }

    if (path.startsWith('/search/')) {
      searching++
      maxSearching = Math.max(maxSearching, searching)
      await Promise.resolve()
      searching--
      const q = url.searchParams.get('q') ?? ''
      if (path === '/search/commits') {
        const earlier = q.includes('committer-date:<')
        if (q.includes('"Co-authored-by: Copilot"')) return jsonResponse(searchBody(earlier ? totals.copilotPriorCoAuthored : totals.copilotCoAuthored))
        if (q.includes('author:copilot-swe-agent[bot]')) return jsonResponse(searchBody(earlier ? totals.copilotPriorAgentCommits : totals.copilotAgentCommits))
        return jsonResponse(searchBody(totals.commits))
      }
      return jsonResponse(searchAnswer(q))
    }

    if (path === SLUG) {
      if (world.repo instanceof Response) return world.repo
      return jsonResponse(repoBody(world.repo))
    }
    const stat = /\/stats\/(commit_activity|contributors|punch_card)$/.exec(path)
    if (stat) {
      const kind = stat[1] as 'commit_activity' | 'contributors' | 'punch_card'
      const configured = world.stats?.[kind]
      if (configured && typeof configured === 'object' && 'status' in configured) {
        const status = (configured as { status: number }).status
        return status === 204 ? new Response(null, { status }) : jsonResponse({}, { status })
      }
      if (configured !== undefined) return jsonResponse(configured)
      if (kind === 'commit_activity') return jsonResponse(commitActivity())
      if (kind === 'contributors') return jsonResponse(contributorStats(293))
      return jsonResponse([[1, 14, 20], [3, 10, 30], [3, 22, 5]])
    }
    if (path === `${SLUG}/contributors`) return jsonResponse([{ login: 'amy', avatar_url: null, type: 'User', contributions: 90 }])
    if (path === `${SLUG}/commits` && world.commits) {
      const page = Number(url.searchParams.get('page') ?? '1')
      const since = url.searchParams.get('since')!
      const until = url.searchParams.get('until')!
      const matches = datedCommits(since, until)!
      return jsonResponse(matches.slice((page - 1) * 100, page * 100))
    }
    if (path === `${SLUG}/languages`) return jsonResponse({ Go: 9000, Shell: 1000 })
    if (path === `${SLUG}/releases`) {
      return jsonResponse([
        { tag_name: 'v2.0.0', name: 'Two', published_at: '2025-09-01T00:00:00Z', prerelease: false, draft: false, html_url: 'https://github.com/acme/widgets/releases/v2.0.0' },
        { tag_name: 'v1.0.0', name: '', published_at: '2025-02-01T00:00:00Z', prerelease: false, draft: false, html_url: 'https://github.com/acme/widgets/releases/v1.0.0' },
        { tag_name: 'v0.0.1', name: 'draft', published_at: '2025-01-01T00:00:00Z', prerelease: false, draft: true, html_url: '' },
      ])
    }
    if (path === `${SLUG}/forks`) return jsonResponse([{ created_at: '2025-06-01T00:00:00Z' }, { created_at: '2024-06-01T00:00:00Z' }])
    if (path === `${SLUG}/stargazers/history`) {
      const page = Number(url.searchParams.get('page') ?? '1')
      const size = Number(url.searchParams.get('per_page') ?? '30')
      return jsonResponse(history.slice((page - 1) * size, page * size))
    }
    return jsonResponse({ message: 'Not Found' }, { status: 404 })
  }) as typeof fetch

  const apiCalls = (needle: string): RecordedCall[] => calls.filter((c) => c.url.pathname.toLowerCase().includes(needle))
  const historyCalls = () => calls.map(historyRequest).filter((r) => r !== undefined)
  const authorCalls = () => calls.filter((c) => c.url.pathname === `${SLUG}/commits` || historyRequest(c))
  /** The repository's own commit-count search, not the Copilot commit searches. */
  const commitCountSearches = (): RecordedCall[] => apiCalls('/search/commits').filter((c) => !/copilot/i.test(c.url.searchParams.get('q') ?? ''))
  return { fetch: fetchImpl, calls, clock, apiCalls, historyCalls, authorCalls, commitCountSearches, maxSearching: () => maxSearching }
}

type Env = ReturnType<typeof createWorld>
const deps = (env: Env) => ({ fetch: env.fetch, sleep: env.clock.sleep, clock: env.clock.now, cache: null })
const base = { owner: 'acme', repo: 'widgets', year: 2025, now: NOW }
const extendScan = {
  token: 'ghu_test', offerContributorScan: true,
  onProgress: ({ contributorScan }: RepoProgress) => {
    if (contributorScan?.status === 'offered') contributorScan.choose(true)
  },
}

describe('collectRepo: a typical past year', () => {
  it('stays within the request budget and runs the search lane strictly one request at a time', async () => {
    const env = createWorld()
    const stats = await collectRepo(base, deps(env))
    const searches = env.apiCalls('/search/')

    expect(searches).toHaveLength(REPO_REQUEST_BUDGET.search)
    expect(env.maxSearching()).toBe(1)
    expect(env.calls.length).toBe(stats.budget.requests)
    expect(stats.budget.requests - (env.apiCalls('/stargazers').length - 2)).toBeLessThanOrEqual(REPO_REQUEST_BUDGET.typical)
    expect(stats.budget.requests).toBeLessThanOrEqual(REPO_REQUEST_BUDGET.worst)
    expect(stats.budget.authenticated).toBe(false)
    expect(searches.every((c) => (c.url.searchParams.get('q') ?? '').includes('repo:acme/widgets'))).toBe(true)
    expect(searches.some((c) => c.url.pathname === '/search/commits')).toBe(true)
    expect(env.apiCalls(`${SLUG}/commits`)).toHaveLength(0)
    expect(stats.warnings).toEqual([])
  })

  it('fills the report from the answers', async () => {
    const stats = await collectRepo(base, deps(createWorld()))
    expect(stats.repo).toMatchObject({ fullName: 'acme/widgets', stars: 120, forks: 12, language: 'Go', license: 'MIT', archived: false })
    expect(stats.totals.pullRequestsOpened).toMatchObject({ provenance: 'exact', value: 40 })
    expect(stats.totals.pullRequestsMerged.value).toBe(30)
    expect(stats.totals.pullRequestsClosedUnmerged.value).toBe(4)
    expect(stats.totals.issuesOpened.value).toBe(25)
    expect(stats.totals.issuesClosed.value).toBe(20)
    expect(stats.totals.commits.value).toBe(300)
    expect(stats.totals.releases.value).toBe(2)
    expect(stats.releases.value.map((r) => r.tag)).toEqual(['v1.0.0', 'v2.0.0'])
    expect(stats.languages.value.map((l) => l.name)).toEqual(['Go', 'Shell'])
    expect(stats.people.contributors.value.map((c) => c.login)).toEqual(['ana', 'ben'])
    expect(stats.speed.medianMergeHours).toMatchObject({ value: 6, provenance: 'exact' })
    expect(stats.totals.forksGained).toMatchObject({ value: 1 })
    expect(stats.demo).toBe(false)
  })

  it('calls the merge speed a sample when more PRs were merged than were read', async () => {
    const stats = await collectRepo(base, deps(createWorld({ searchTotals: { merged: 214 } })))
    expect(stats.totals.pullRequestsMerged.value).toBe(214)
    expect(stats.speed.medianMergeHours).toMatchObject({ value: 6, provenance: 'sampled' })
    expect(stats.speed.medianMergeHours.note).toMatch(/sample of 30 of 214/)
  })

  it('uses the canonical name GitHub returns after a rename or a casing difference', async () => {
    const env = createWorld()
    await collectRepo({ ...base, owner: 'Acme', repo: 'Widgets' }, deps(env))
    const paths = env.calls.filter((c) => c.url.pathname.startsWith('/repos/')).map((c) => c.url.pathname)
    expect(paths[0]).toBe('/repos/Acme/Widgets')
    expect(paths.slice(1).every((p) => p.startsWith(`${SLUG}/`))).toBe(true)
    expect(env.apiCalls('/search/').every((c) => (c.url.searchParams.get('q') ?? '').includes('repo:acme/widgets'))).toBe(true)
  })

  it('reports progress per step, never going backwards, and finishes every step', async () => {
    const seen: RepoProgress[] = []
    await collectRepo({ ...base, onProgress: (p) => seen.push(p) }, deps(createWorld()))
    const done = seen.map((p) => p.done)
    expect(done).toEqual([...done].sort((a, b) => a - b))
    const last = seen.at(-1)!
    expect(last.total).toBe(REPO_STEPS.length)
    expect(last.done).toBe(REPO_STEPS.length)
    expect([...last.finished].sort()).toEqual(REPO_STEPS.map((s) => s.id).sort())
  })
})

describe('collectRepo: GitHub Copilot', () => {
  const copilotTotals = { copilotCoAuthored: 120, copilotAgentCommits: 30, copilotAgentPrs: 12, copilotReviewed: 9 }

  it('credits Copilot from four repository-scoped searches, once on the wall and in the contributor count', async () => {
    const env = createWorld({
      searchTotals: copilotTotals,
      copilotAgentMerged: 10,
      stats: {
        contributors: [
          ...contributorStats(),
          { author: { login: 'Copilot', avatar_url: 'https://a.test/copilot', type: 'Bot' }, weeks: [{ w: Date.parse('2025-03-09T00:00:00Z') / 1000, c: 5 }] },
          { author: { login: 'helper[bot]', avatar_url: 'https://a.test/helper', type: 'Bot' }, weeks: [{ w: Date.parse('2025-03-09T00:00:00Z') / 1000, c: 3 }] },
        ],
      },
    })
    const stats = await collectRepo(base, deps(env))
    const queries = env.apiCalls('/search/').map((c) => c.url.searchParams.get('q') ?? '').filter((q) => /copilot/i.test(q))
    const yearly = queries.filter((q) => q.includes('2025-01-01..2025-12-31'))
    expect(yearly).toHaveLength(4)
    expect(yearly.every((q) => q.includes('repo:acme/widgets'))).toBe(true)
    expect(queries.filter((q) => q.includes('committer-date:<2025-01-01'))).toHaveLength(2)

    expect(stats.copilot.commits).toMatchObject({ value: 150, provenance: 'estimated' })
    expect(stats.copilot.agentPullRequests.value).toBe(12)
    expect(stats.copilot.agentPullRequestsMerged).toMatchObject({ value: 10, provenance: 'exact' })
    expect(stats.copilot.reviewedPullRequests.value).toBe(9)

    const wall = stats.people.contributors.value
    expect(wall.map((c) => [c.login, c.commits, c.kind])).toEqual([['Copilot', 150, 'copilot'], ['ana', 40, undefined], ['ben', 7, undefined]])
    expect(stats.totals.contributors.value).toBe(3)
    expect(stats.people.bots).toBe(1)
  })

  it('welcomes Copilot as a newcomer only when it had no commits here before the year', async () => {
    const fresh = await collectRepo(base, deps(createWorld({ searchTotals: copilotTotals })))
    expect(fresh.people.contributors.value.find((c) => c.kind === 'copilot')?.firstTime).toBe(true)
    expect(fresh.totals.newContributors.value).toBe(3)

    const env = createWorld({ searchTotals: { ...copilotTotals, copilotPriorCoAuthored: 14 } })
    const veteran = await collectRepo(base, deps(env))
    expect(veteran.people.contributors.value.find((c) => c.kind === 'copilot')?.firstTime).toBe(false)
    expect(veteran.totals.newContributors.value).toBe(2)
    // Co-authored commits already answered, so the coding agent isn't searched for.
    expect(env.apiCalls('/search/').filter((c) => (c.url.searchParams.get('q') ?? '').includes('committer-date:<'))).toHaveLength(1)

    const unsure = await collectRepo(base, deps(createWorld({
      searchTotals: copilotTotals,
      respond: (call) => ((call.url.searchParams.get('q') ?? '').includes('committer-date:<') ? new Response('{}', { status: 422 }) : undefined),
    })))
    expect(unsure.people.contributors.value.find((c) => c.kind === 'copilot')?.firstTime).toBe(false)
  })

  it('skips the newcomer checks in a repository created this year, where everyone is new', async () => {
    const env = createWorld({ searchTotals: copilotTotals, repo: { created_at: '2025-02-01T00:00:00Z' } })
    const stats = await collectRepo(base, deps(env))
    expect(env.apiCalls('/search/').filter((c) => (c.url.searchParams.get('q') ?? '').includes('committer-date:<'))).toHaveLength(0)
    expect(stats.people.contributors.value.some((c) => c.firstTime)).toBe(false)
    expect(stats.totals.newContributors.provenance).toBe('unavailable')
    expect(stats.totals.contributors.value).toBe(3)
  })

  it('leaves Copilot off when it did not help, and does not search an empty repository', async () => {
    const quiet = await collectRepo(base, deps(createWorld()))
    expect(quiet.people.contributors.value.some((c) => c.kind === 'copilot')).toBe(false)
    expect(quiet.totals.contributors.value).toBe(2)

    const env = createWorld({ searchTotals: copilotTotals, repo: { size: 0, stargazers_count: 0, forks_count: 0, created_at: '2025-11-01T00:00:00Z' } })
    const empty = await collectRepo(base, deps(env))
    expect(env.apiCalls('/search/').filter((c) => /copilot/i.test(c.url.searchParams.get('q') ?? ''))).toHaveLength(0)
    expect(empty.copilot.commits.value).toBe(0)
  })
})

describe('collectRepo: the current year', () => {
  it('reads daily commit activity and skips the commit search', async () => {
    const env = createWorld()
    const stats = await collectRepo({ ...base, year: 2026 }, deps(env))
    expect(env.apiCalls('/stats/commit_activity')).toHaveLength(1)
    expect(env.commitCountSearches()).toHaveLength(0)
    expect(env.apiCalls('/search/')).toHaveLength(REPO_REQUEST_BUDGET.search - 1)
    expect(stats.isPartialYear).toBe(true)
    expect(stats.through).toBe('2026-02-10')
    expect(stats.activity.busiestDay.provenance).toBe('exact')
    expect(stats.totals.commits.provenance).toBe('exact')
  })
})

describe('collectRepo: statistics that GitHub is still computing', () => {
  it('retries a 202 with a growing pause, then uses the result', async () => {
    let attempts = 0
    const respond = (call: RecordedCall): Response | undefined => {
      if (!call.url.pathname.endsWith('/stats/contributors')) return undefined
      attempts++
      return attempts < 3 ? jsonResponse({}, { status: 202 }) : jsonResponse(contributorStats())
    }
    const env = createWorld({ respond })
    const stats = await collectRepo(base, deps(env))
    expect(attempts).toBe(3)
    expect(env.clock.sleeps.filter((ms) => ms >= 2_000)).toEqual([2_000, 4_000])
    expect(stats.people.contributors.provenance).not.toBe('unavailable')
    expect(stats.warnings).toEqual([])
  })

  it('gives up after a bounded number of tries without substituting all-time names', async () => {
    const env = createWorld({ stats: { contributors: { status: 202 } } })
    const stats = await collectRepo(base, deps(env))
    expect(env.apiCalls('/stats/contributors')).toHaveLength(4)
    expect(env.clock.sleeps.filter((ms) => ms >= 2_000)).toEqual([2_000, 4_000, 6_000])
    expect(env.apiCalls(`${SLUG}/contributors`)).toHaveLength(0)
    expect(stats.people.scope).toBe('year')
    expect(stats.people.contributors.provenance).toBe('unavailable')
    expect(stats.totals.contributors.provenance).toBe('unavailable')
    expect(stats.warnings.some((w) => /still computing/.test(w))).toBe(true)
  })

  it('supplements capped histories with dated authors even when some of the 100 stats rows have no login', async () => {
    const env = createWorld({
      stats: { contributors: [...contributorStats(), ...Array.from({ length: 98 }, () => ({ author: null, weeks: [] }))] },
      commits: [
        commitAuthor('a', 'ANA'), commitAuthor('b', 'new-for-year'), commitAuthor('c', 'helper[bot]', undefined, true),
        commitAuthor('d', 'outside', '2024-12-31T23:59:59Z'),
      ],
    })
    const stats = await collectRepo(base, deps(env))
    expect(env.apiCalls(`${SLUG}/commits`)).toHaveLength(1)
    expect(stats.people.contributors.value.map((p) => [p.login, p.commits, p.firstTime])).toEqual([
      ['ana', 40, true], ['ben', 7, true], ['new-for-year', 1, false],
    ])
    expect(stats.totals.contributors).toMatchObject({ value: 3, atLeast: true })
    expect(stats.totals.newContributors).toMatchObject({ value: 2, atLeast: true })
    expect(stats.people).toMatchObject({ scope: 'year', bots: 1, truncated: false })
    expect(stats.people.contributors.note).toContain('dated default-branch commits')
    expect(stats.activity.weekly.provenance).toBe('sampled')
  })

  it('checks linked co-authors even below the weekly cap, without adding overlapping credits or guessing first-timers', async () => {
    const env = createWorld({
      graphql: true, searchTotals: { commits: 2 },
      stats: { contributors: contributorStats(1, 1) },
      commits: [
        { ...commitAuthor('a', 'ana'), coAuthors: ['ANA', 'sam', 'Sam'] },
        { ...commitAuthor('b', 'ben'), coAuthors: ['ana'] },
      ],
    })
    const stats = await collectRepo({ ...base, token: 'ghu_test' }, deps(env))
    expect(env.historyCalls()).toEqual([{
      owner: 'acme', repo: 'widgets', since: '2025-01-01T00:00:00Z', until: '2025-12-31T23:59:59Z', after: null,
    }])
    expect(env.apiCalls(`${SLUG}/commits`)).toHaveLength(0)
    expect(stats.people.contributors.value.map((p) => [p.login, p.commits, p.firstTime])).toEqual([
      ['ana', 2, true], ['ben', 1, true], ['sam', 1, false],
    ])
    expect(stats.people.contributors.note).toContain('authors and co-authors linked to GitHub profiles')
    expect(stats.totals.contributors).toMatchObject({ value: 3, provenance: 'exact' })
    expect(stats.totals.newContributors).toMatchObject({ value: 2, atLeast: true })
    expect(stats.totals.commits.value).toBe(2)
  })

  it('credits linked people once per SHA even with an unlinked primary author, and leaves names and emails out', async () => {
    const env = createWorld({
      graphql: true, stats: { contributors: { status: 204 } },
      commits: [
        { ...commitAuthor('a', null), coAuthors: ['pat', 'Pat', null, 'helper[bot]', 'Copilot', 'copilot-swe-agent[bot]'] },
        { ...commitAuthor('a', 'duplicate'), coAuthors: ['duplicate'] },
        { ...commitAuthor('b', 'PAT'), coAuthors: ['sam'] },
        { ...commitAuthor('c', 'old', '2024-12-31T23:59:59Z'), coAuthors: ['outside'] },
      ],
    })
    const stats = await collectRepo({ ...base, token: 'ghu_test' }, deps(env))
    const query = env.authorCalls()[0]!.body!
    expect(query).toContain('authors(first:100)')
    expect(query).not.toMatch(/email|message/)
    expect(JSON.stringify(stats)).not.toMatch(/unlinked@example.com|Unlinked Author|duplicate|outside/)
    expect(stats.people.contributors.value.map((p) => [p.login, p.commits])).toEqual([['pat', 2], ['Copilot', 1], ['sam', 1]])
    expect(stats.people.contributors.value[0]!.avatarUrl).toBe('https://avatars.githubusercontent.com/pat')
    expect(stats.people.bots).toBe(1)
    expect(stats.people.contributors.note).toContain('Some co-authors')
    expect(stats.totals.contributors).toMatchObject({ value: 3, atLeast: true })
  })

  it.each(['truncated authors', 'partial GraphQL data', 'unlinked co-author'])('keeps linked credits but not rankings for %s', async (kind) => {
    const coAuthors = kind === 'truncated authors' ? Array.from({ length: 100 }, (_, i) => `dev-${i}`)
      : kind === 'unlinked co-author' ? ['dev-0', null] : ['dev-0']
    const env = createWorld({
      graphql: true, historyErrors: kind === 'partial GraphQL data',
      searchTotals: { commits: 1 }, stats: { contributors: contributorStats(1, 0) },
      commits: [{ ...commitAuthor('a', 'ana'), coAuthors }],
    })
    const stats = await collectRepo({ ...base, token: 'ghu_test' }, deps(env))
    expect(stats.people.contributors.value.map((p) => p.login)).toContain('dev-0')
    expect(stats.people.contributors.provenance).toBe('sampled')
    expect(stats.people.contributors.note).toContain('Some co-authors')
    expect(stats.totals.contributors.atLeast).toBe(true)
    expect(JSON.stringify(stats)).not.toContain('raw error text')
  })

  it('falls back to primary authors when the authenticated history query is unavailable', async () => {
    const env = createWorld({
      graphql: true, stats: { contributors: { status: 204 } },
      commits: [commitAuthor('a', 'ana')],
      respond: (call) => historyRequest(call) ? jsonResponse({ errors: [{ type: 'FORBIDDEN' }] }) : undefined,
    })
    const stats = await collectRepo({ ...base, token: 'ghu_test' }, deps(env))
    expect(env.historyCalls()).toHaveLength(1)
    expect(env.apiCalls(`${SLUG}/commits`)).toHaveLength(1)
    expect(stats.people.contributors.value.map((p) => p.login)).toEqual(['ana'])
    expect(stats.people.contributors.note).toContain('only sees primary authors')
    expect(stats.warnings.join(' ')).toContain('co-authors')
  })

  it.each([
    { token: null, extend: true, pages: 5, offers: 0 },
    { token: 'ghu_test', extend: false, pages: 5, offers: 1 },
    { token: 'ghu_test', extend: true, pages: 20, offers: 1 },
  ])('scans $pages pages (token $token, opt in $extend)', async ({ token, extend, pages, offers }) => {
    const dates = ['01-20', '04-20', '06-20', '09-20', '12-20']
    const env = createWorld({
      graphql: true, searchTotals: { commits: 2001 },
      commits: Array.from({ length: 2001 }, (_, i) =>
        commitAuthor(`sha-${i}`, i < 500 ? 'ana' : i < 2000 ? 'deeper-author' : 'past-the-cap', `2025-${dates[i % 5]}T12:00:00Z`)),
      stats: {
        contributors: [...contributorStats(), ...Array.from({ length: 98 }, () => ({ author: null, weeks: [] }))],
      },
    })
    const offeredAfter: number[] = []
    const stats = await collectRepo({
      ...base, token, offerContributorScan: true,
      onProgress: ({ contributorScan }) => {
        if (contributorScan?.status !== 'offered') return
        offeredAfter.push(env.authorCalls().length)
        contributorScan.choose(extend)
      },
    }, deps(env))
    expect(offeredAfter).toEqual(offers ? [5] : [])
    const calls = env.authorCalls()
    expect(calls).toHaveLength(pages)
    expect(new Set(calls.map(({ url, body }) => body ?? url.href)).size).toBe(pages)
    expect(stats.people.contributors.value.map((p) => p.login).sort()).toEqual(pages === 5 ? ['ana', 'ben'] : ['ana', 'ben', 'deeper-author'])
    expect(stats.people.truncated).toBe(true)
    expect(stats.totals.contributors.atLeast).toBe(true)
  })

  it.each([
    { token: null, extend: false, pages: 5 },
    { token: 'ghu_test', extend: false, pages: 5 },
    { token: 'ghu_test', extend: true, pages: 20 },
  ])('spreads $pages pages across a busy year (token $token, extend $extend)', async ({ token, extend, pages }) => {
    const commits = Array.from({ length: 3650 }, (_, i) => {
      const day = 364 - Math.floor(i / 10)
      const date = iso(Date.parse('2025-01-01T12:00:00Z') + day * DAY)
      return commitAuthor(`sha-${i}`, day < 90 ? 'early' : day < 210 ? 'middle' : 'late', date)
    })
    const env = createWorld({ graphql: true, stats: { contributors: { status: 204 } }, commits, searchTotals: { commits: commits.length } })
    const raw = await collectRepoRaw({ ...base, token, ...(extend && extendScan) }, deps(env))
    const calls = env.authorCalls()
    expect(calls).toHaveLength(pages)
    expect(env.commitCountSearches()).toHaveLength(1)
    expect(env.historyCalls()).toHaveLength(token ? pages : 0)
    expect(raw.contributorSample).toMatchObject({ commits: pages * 100, complete: false })
    expect(raw.contributorSample!.contributors.map((p) => p.login).sort()).toEqual(['early', 'late', 'middle'])
    expect(new Set(calls.slice(0, 5).map((call) => historyRequest(call)?.since ?? call.url.searchParams.get('since'))).size).toBe(5)
  })

  it('reuses quiet windows for busy dates without rereading the prefix or going past today', async () => {
    const commits = Array.from({ length: 1030 }, (_, i) => {
      const date = i < 750 ? '2026-02-10' : '2026-01-01'
      return commitAuthor(`sha-${i}`, i < 750 ? 'recent' : 'early', `${date}T00:00:00Z`)
    })
    const activity = commitActivity()
    activity.at(-1)!.days[2] = 750
    const env = createWorld({ graphql: true, stats: { contributors: { status: 204 }, commit_activity: activity }, commits })
    const raw = await collectRepoRaw({ ...base, ...extendScan, year: 2026 }, deps(env))
    const calls = env.historyCalls()
    expect(calls.length).toBeLessThan(20)
    expect(new Set(calls.map((c) => JSON.stringify(c))).size).toBe(calls.length)
    expect(calls.every(({ until }) => until <= '2026-02-10T23:59:59Z')).toBe(true)
    expect(env.commitCountSearches()).toHaveLength(0)
    expect(raw.contributorSample).toMatchObject({
      complete: true, commits: 1030,
      contributors: [{ login: 'early', contributions: 280 }, { login: 'recent', contributions: 750 }],
    })
  })

  it('keeps paging when a small annual count understates the history', async () => {
    const commits = Array.from({ length: 501 }, (_, i) => commitAuthor(`sha-${i}`, i < 500 ? 'ana' : 'sam'))
    const env = createWorld({ graphql: true, stats: { contributors: { status: 204 } }, commits })
    const raw = await collectRepoRaw({ ...base, ...extendScan }, deps(env))
    expect(env.historyCalls()).toHaveLength(6)
    expect(raw.contributorSample).toMatchObject({ commits: 501, complete: true })
  })

  it.each([499, 500])('does not offer more when the last history page exhausts all %i commits', async (count) => {
    const env = createWorld({
      graphql: true,
      searchTotals: { commits: count },
      commits: Array.from({ length: count }, (_, i) => commitAuthor(`sha-${i}`, 'ana')),
    })
    const offers: string[] = []
    await collectRepo({
      ...base, token: 'ghu_test', offerContributorScan: true,
      onProgress: ({ contributorScan }) => {
        if (contributorScan?.status !== 'offered') return
        offers.push(contributorScan.status)
        contributorScan.choose(false)
      },
    }, deps(env))
    expect(offers).toEqual([])
    expect(env.historyCalls()).toHaveLength(5)
    expect(new Set(env.historyCalls().map((c) => c.since)).size).toBe(1)
  })

  it('degrades the daily rhythm to n/a after two retries', async () => {
    const env = createWorld({ stats: { punch_card: { status: 202 } } })
    const stats = await collectRepo(base, deps(env))
    expect(env.apiCalls('/stats/punch_card')).toHaveLength(3)
    expect(stats.activity.hours.provenance).toBe('unavailable')
    expect(stats.activity.busiestHour.provenance).toBe('unavailable')
    expect(stats.warnings.some((w) => /daily rhythm/.test(w))).toBe(true)
    expect(stats.totals.commits.value).toBe(300)
  })

  it.each([204, 200])('does not turn an empty %i response on a nonempty repository into zero contributors', async (status) => {
    const env = createWorld({ stats: { contributors: status === 200 ? [] : { status } }, commits: [commitAuthor('a', 'ana')] })
    const stats = await collectRepo(base, deps(env))
    expect(stats.people.contributors.value.map((c) => c.login)).toEqual(['ana'])
    expect(stats.totals.contributors).toMatchObject({ value: 1, atLeast: true })
    expect(stats.warnings).toEqual([])
    expect(env.apiCalls('/stats/contributors')).toHaveLength(1)
  })

  it('recovers yearly contributors from dated commits without claiming lifetime totals or first-timers', async () => {
    const env = createWorld({
      stats: { contributors: { status: 202 } },
      commits: [
        commitAuthor('a', 'ana'), commitAuthor('a', 'ana'), commitAuthor('b', 'Ana'), commitAuthor('c', 'ben'),
        commitAuthor('d', 'helper[bot]', undefined, true), commitAuthor('e', null),
        commitAuthor('old', 'old-person', '2024-12-31T23:59:59Z'),
        commitAuthor('later', 'later-person', '2026-01-01T00:00:00Z'),
      ],
    })
    const stats = await collectRepo(base, deps(env))
    expect(stats.people.scope).toBe('year')
    expect(stats.people.contributors.value.map((p) => [p.login, p.commits, p.firstTime])).toEqual([['ana', 2, false], ['ben', 1, false]])
    expect(stats.totals.contributors).toMatchObject({ value: 2, atLeast: true, provenance: 'sampled' })
    expect(stats.totals.newContributors.provenance).toBe('unavailable')
    expect(stats.people.bots).toBe(1)
    const request = env.apiCalls(`${SLUG}/commits`)[0]!.url
    expect(request.searchParams.get('since')).toBe('2025-01-01T00:00:00Z')
    expect(request.searchParams.get('until')).toBe('2025-12-31T23:59:59Z')
    expect(env.calls.some((c) => c.url.pathname === `${SLUG}/contributors`)).toBe(false)
  })

  it('caps the dated fallback at 500 commits and labels its contributor count as a lower bound', async () => {
    const env = createWorld({
      stats: { contributors: { status: 202 } },
      commits: Array.from({ length: 600 }, (_, i) => commitAuthor(`sha-${i}`, `dev-${Math.floor(i / 10)}`)),
    })
    const stats = await collectRepo(base, deps(env))
    expect(env.apiCalls(`${SLUG}/commits`)).toHaveLength(5)
    expect(stats.totals.contributors).toMatchObject({ value: 50, atLeast: true })
    expect(stats.people.truncated).toBe(true)
    expect(stats.people.contributors.note).toContain('500 dated')
    expect(stats.budget.requests).toBeLessThanOrEqual(REPO_REQUEST_BUDGET.worst)
  })

  it('retains the identified authors if a later commit page fails', async () => {
    const env = createWorld({
      stats: { contributors: { status: 202 } },
      commits: Array.from({ length: 100 }, (_, i) => commitAuthor(`sha-${i}`, 'ana')),
      respond: ({ url }) => url.pathname === `${SLUG}/commits` && url.searchParams.get('page') === '2'
        ? jsonResponse({ message: 'Not Found' }, { status: 404 }) : undefined,
    })
    const stats = await collectRepo(base, deps(env))
    expect(stats.totals.contributors).toMatchObject({ value: 1, atLeast: true })
    expect(stats.people.truncated).toBe(true)
    expect(stats.warnings.some((w) => w.includes('yearly commit authors'))).toBe(true)
  })

  it('searches for the current-year commit count when daily statistics never become ready', async () => {
    const env = createWorld({ stats: { commit_activity: { status: 202 }, contributors: { status: 202 } } })
    const stats = await collectRepo({ ...base, year: 2026 }, deps(env))
    expect(env.commitCountSearches()).toHaveLength(1)
    expect(stats.totals.commits).toMatchObject({ value: 300, provenance: 'exact' })
    expect(stats.totals.commits.note).toContain('merge commits')
  })

  it.each([{ weeks: [] }, { weeks: [{ week: Date.parse('2026-02-08T00:00:00Z') / 1000, total: 4, days: [0, 4, 0, 0, 0, 0, 0] }] }])(
    'also searches when a successful daily response cannot cover the full requested period',
    async ({ weeks }) => {
      const env = createWorld({ stats: { commit_activity: weeks } })
      const stats = await collectRepo({ ...base, year: 2026 }, deps(env))
      expect(env.commitCountSearches()).toHaveLength(1)
      expect(stats.totals.commits.value).toBe(300)
    },
  )
})

describe('collectRepo: stars gained', () => {
  it('reuses yearly pages for lifetime history, never reading the stargazer list', async () => {
    const env = createWorld()
    const stats = await collectRepo(base, deps(env))
    const pages = env.apiCalls('/stargazers')
    expect(pages.every((c) => c.url.pathname.endsWith('/stargazers/history') && c.url.searchParams.get('per_page') === '30')).toBe(true)
    expect(pages.map((c) => Number(c.url.searchParams.get('page'))).sort((a, b) => a - b)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1))
    expect(stats.totals.starsGained).toMatchObject({ provenance: 'exact', value: 30 })
    expect(stats.starHistory?.year?.points.at(-1)).toEqual({ through: '2025-12-31', total: 30 })
    expect(stats.starHistory?.lifetime?.from).toBe('2019-05-04')
    expect(stats.starHistory?.lifetime?.points.at(-1)).toEqual({ through: NOW.toISOString().slice(0, 10), total: 120 })
    expect(stats.starHistory?.lifetime?.points.length).toBeLessThanOrEqual(24)
  })

  it('keeps the current-year chart for a popular old repo when lifetime pages exceed the signed-out budget', async () => {
    const env = createWorld({ repo: { stargazers_count: 250_000, created_at: '2008-02-01T00:00:00Z' }, starDates: ['2026-01-03T10:00:00Z', '2026-02-09T10:00:00Z', '2025-12-31T10:00:00Z'] })
    const stats = await collectRepo({ ...base, year: 2026 }, deps(env))
    expect(env.apiCalls('/stargazers')).toHaveLength(1)
    expect(stats.totals.starsGained).toMatchObject({ provenance: 'exact', value: 2 })
    expect(stats.starHistory?.year?.points.at(-1)?.total).toBe(2)
    expect(stats.starHistory?.lifetime).toBeNull()
    expect(stats.repo.stars).toBe(250_000)
  })

  it('shows n/a with a warning when GitHub refuses the history, and keeps the rest of the report', async () => {
    const env = createWorld({ respond: (call) => (call.url.pathname.endsWith('/stargazers/history') ? jsonResponse({ message: 'Not Found' }, { status: 404 }) : undefined) })
    const stats = await collectRepo(base, deps(env))
    expect(stats.totals.starsGained.provenance).toBe('unavailable')
    expect(stats.warnings.some((w) => /stars gained/.test(w))).toBe(true)
    expect(stats.totals.commits.value).toBe(300)
  })

  it('shows n/a when the history does not line up with the year', async () => {
    const env = createWorld({ respond: (call) => (call.url.pathname.endsWith('/stargazers/history') ? jsonResponse([]) : undefined) })
    const stats = await collectRepo(base, deps(env))
    expect(env.apiCalls('/stargazers').length).toBeLessThanOrEqual(REPO_REQUEST_BUDGET.worst)
    expect(stats.totals.starsGained.provenance).toBe('unavailable')
  })

  it('does not look for stars or forks of a repository that has none', async () => {
    const env = createWorld({ repo: { stargazers_count: 0, forks_count: 0 } })
    const stats = await collectRepo(base, deps(env))
    expect(env.apiCalls('/stargazers')).toHaveLength(0)
    expect(env.apiCalls('/forks')).toHaveLength(0)
    expect(stats.totals.starsGained).toMatchObject({ value: 0 })
    expect(stats.starHistory?.lifetime?.points.at(-1)?.total).toBe(0)
    expect(stats.totals.forksGained).toMatchObject({ value: 0 })
  })
})

describe('collectRepo: special repositories', () => {
  it('fails friendly for a missing or private repository after exactly one request', async () => {
    const env = createWorld({ repo: jsonResponse({ message: 'Not Found' }, { status: 404 }) })
    await expect(collectRepo(base, deps(env))).rejects.toBeInstanceOf(RepoNotFoundError)
    expect(env.calls).toHaveLength(1)
  })

  it('rejects names that cannot be repositories without touching the network', async () => {
    const env = createWorld()
    await expect(collectRepo({ ...base, owner: '-nope-' }, deps(env))).rejects.toBeInstanceOf(RepoNotFoundError)
    await expect(collectRepo({ ...base, repo: 'a/b' }, deps(env))).rejects.toBeInstanceOf(RepoNotFoundError)
    expect(env.calls).toHaveLength(0)
  })

  it('reports an empty repository without asking for statistics', async () => {
    const env = createWorld({ repo: { size: 0, stargazers_count: 0, forks_count: 0, created_at: '2025-11-01T00:00:00Z' } })
    const stats = await collectRepo(base, deps(env))
    expect(stats.repo.isEmpty).toBe(true)
    expect(env.apiCalls('/stats/')).toHaveLength(0)
    expect(env.apiCalls('/search/commits')).toHaveLength(0)
    expect(stats.totals.commits).toMatchObject({ value: 0 })
    expect(stats.warnings).toEqual([])
  })

  it('stops after one request when the repository was created after the year', async () => {
    const env = createWorld({ repo: { created_at: '2026-01-05T00:00:00Z' } })
    const stats = await collectRepo({ ...base, year: 2024 }, deps(env))
    expect(env.calls).toHaveLength(1)
    expect(stats.notYetCreated).toBe(true)
    expect(stats.budget.requests).toBe(1)
  })

  it('handles archived repositories and forks as ordinary ones', async () => {
    const stats = await collectRepo(base, deps(createWorld({ repo: { archived: true, fork: true } })))
    expect(stats.repo).toMatchObject({ archived: true, isFork: true })
    expect(stats.personality.id).toBe('finished-classic')
  })
})

describe('collectRepo: limits and failures', () => {
  const limited = (resetInSeconds: number): Response =>
    jsonResponse(
      { message: 'API rate limit exceeded for 203.0.113.7.' },
      { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-limit': '60', 'x-ratelimit-reset': String(Math.floor(NOW.getTime() / 1000) + resetInSeconds) } },
    )

  it('surfaces a rate limit on the first request with the reset time', async () => {
    const env = createWorld({ repo: limited(3_000) })
    const error = await collectRepo(base, deps(env)).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(RateLimitError)
    expect((error as RateLimitError).resetAt).toBe(Math.floor(NOW.getTime() / 1000) + 3_000)
    expect((error as RateLimitError).authenticated).toBe(false)
  })

  it('returns a partial report with an honest warning when the limit hits mid-run', async () => {
    const respond = (call: RecordedCall): Response | undefined => {
      const path = call.url.pathname.toLowerCase()
      return path === SLUG || path.startsWith('/search/') ? undefined : limited(3_000)
    }
    const env = createWorld({ respond })
    const stats = await collectRepo(base, deps(env))
    expect(stats.budget.rateLimitedUntil).toBe(Math.floor(NOW.getTime() / 1000) + 3_000)
    expect(stats.warnings.some((w) => /rate limit cut this report short/.test(w))).toBe(true)
    expect(stats.totals.pullRequestsMerged.provenance).toBe('exact')
    expect(stats.people.contributors.provenance).toBe('unavailable')
    expect(stats.languages.provenance).toBe('unavailable')
  })

  it('keeps the standard sample unchanged when a rate limit interrupts the deeper scan', async () => {
    const env = createWorld({
      graphql: true,
      stats: { contributors: { status: 204 } },
      commits: Array.from({ length: 601 }, (_, i) => commitAuthor(`sha-${i}`, i < 550 ? 'ana' : 'extra')),
      respond: (call) => historyRequest(call)?.after === historyCursor('2025-01-01', 600) ? limited(3_000) : undefined,
    })
    const offers: boolean[] = []
    const raw = await collectRepoRaw({
      ...base, token: 'ghu_test', offerContributorScan: true,
      onProgress: ({ contributorScan }) => {
        if (contributorScan?.status !== 'offered') return
        offers.push(contributorScan.retry)
        contributorScan.choose(!contributorScan.retry)
      },
    }, deps(env))
    expect(offers).toEqual([false])
    expect(env.historyCalls().map((c) => c.after)).toEqual([null, ...[100, 200, 300, 400, 500, 600].map((n) => historyCursor('2025-01-01', n))])
    expect(raw.budget.rateLimitedUntil).not.toBeNull()
    expect(raw.contributorSample).toMatchObject({
      commits: 500, complete: false, contributors: [{ login: 'ana', contributions: 500 }],
    })
    expect(raw.warnings.some((w) => /additional yearly commit authors/.test(w))).toBe(true)
  })

  it('cancels the run while a deeper contributor scan is waiting for a choice', async () => {
    const controller = new AbortController()
    const env = createWorld({
      graphql: true,
      stats: { contributors: { status: 204 } },
      commits: Array.from({ length: 600 }, (_, i) => commitAuthor(`sha-${i}`, 'ana')),
    })
    await expect(collectRepoRaw({
      ...base, token: 'ghu_test', signal: controller.signal, offerContributorScan: true,
      onProgress: ({ contributorScan }) => {
        if (contributorScan?.status !== 'offered') return
        controller.abort()
        contributorScan.choose(true)
      },
    }, deps(env))).rejects.toBeInstanceOf(AbortedError)
    expect(env.historyCalls()).toHaveLength(5)
  })

  it('maps a dropped connection to NetworkError and a bad token to InvalidTokenError', async () => {
    const offline = { ...deps(createWorld()), fetch: (() => Promise.reject(new TypeError('Failed to fetch'))) as typeof fetch }
    await expect(collectRepo(base, offline)).rejects.toBeInstanceOf(NetworkError)
    const env = createWorld({ repo: jsonResponse({ message: 'Bad credentials' }, { status: 401 }) })
    await expect(collectRepo({ ...base, token: 'ghp_not_real' }, deps(env))).rejects.toBeInstanceOf(InvalidTokenError)
  })

  it('honours an already aborted signal without sending anything', async () => {
    const env = createWorld()
    const controller = new AbortController()
    controller.abort()
    await expect(collectRepo({ ...base, signal: controller.signal }, deps(env))).rejects.toBeInstanceOf(AbortedError)
    expect(env.calls).toHaveLength(0)
  })

  it('stops with AbortedError when cancelled mid-run', async () => {
    const controller = new AbortController()
    const respond = (call: RecordedCall): Response | undefined => {
      if (call.url.pathname.toLowerCase() !== SLUG) return undefined
      queueMicrotask(() => controller.abort())
      return jsonResponse(repoBody())
    }
    const env = createWorld({ respond })
    await expect(collectRepo({ ...base, signal: controller.signal }, deps(env))).rejects.toBeInstanceOf(AbortedError)
  })
})

describe('collectRepo: tokens', () => {
  const spyCache = (): { cache: WrappedCache; touched: () => number } => {
    let count = 0
    const cache: WrappedCache = {
      http: {
        get: () => {
          count++
          return Promise.resolve(undefined)
        },
        set: () => {
          count++
          return Promise.resolve()
        },
      },
      results: { get: () => Promise.resolve(undefined), set: () => Promise.resolve() },
      repos: { get: () => Promise.resolve(undefined), set: () => Promise.resolve() },
      clear: () => Promise.resolve(),
    }
    return { cache, touched: () => count }
  }

  it('sends the token only when given, never caches with it, and never puts it in the report', async () => {
    const anonymous = createWorld()
    const spyAnonymous = spyCache()
    await collectRepo(base, { ...deps(anonymous), cache: spyAnonymous.cache })
    expect(anonymous.calls.every((c) => c.headers.get('authorization') === null)).toBe(true)
    expect(spyAnonymous.touched()).toBeGreaterThan(0)

    const env = createWorld()
    const spy = spyCache()
    const stats = await collectRepo({ ...base, token: 'ghp_secret_value' }, { ...deps(env), cache: spy.cache })
    expect(env.calls.every((c) => c.headers.get('authorization') === 'Bearer ghp_secret_value')).toBe(true)
    expect(env.calls.every((c) => !c.url.href.includes('ghp_secret_value'))).toBe(true)
    expect(spy.touched()).toBe(0)
    expect(stats.budget.authenticated).toBe(true)
    expect(JSON.stringify(stats)).not.toContain('ghp_secret_value')
  })

  it('retries a SAML-blocked repository anonymously for the whole report, with one warning', async () => {
    const token = 'ghp_saml_blocked'
    const saml = (call: RecordedCall): Response | undefined =>
      call.headers.get('authorization') === null
        ? undefined
        : jsonResponse({ message: 'Resource protected by organization SAML enforcement. You must grant your Personal Access token access to this organization.' }, { status: 403 })
    const env = createWorld({ respond: saml })
    const stats = await collectRepo({ ...base, token }, deps(env))

    expect(env.calls.filter((c) => c.headers.get('authorization') !== null)).toHaveLength(1)
    expect(env.apiCalls('/graphql')).toHaveLength(0)
    expect(stats.budget.authenticated).toBe(false)
    expect(stats.totals).toEqual((await collectRepo(base, deps(createWorld()))).totals)
    expect(stats.warnings.filter((w) => /SAML/.test(w))).toHaveLength(1)
    expect(JSON.stringify(stats)).not.toContain(token)
  })

  it('retries a request that becomes SAML-blocked mid-report anonymously, and sends the rest signed out', async () => {
    const token = 'ghp_saml_later'
    const saml = (call: RecordedCall): Response | undefined =>
      call.headers.get('authorization') !== null && call.url.pathname.toLowerCase().endsWith('/languages')
        ? jsonResponse({ message: 'Resource protected by organization SAML enforcement. You must grant your Personal Access token access to this organization.' }, { status: 403 })
        : undefined
    const env = createWorld({ respond: saml })
    const stats = await collectRepo({ ...base, token }, deps(env))

    const languages = env.apiCalls('/languages')
    expect(languages.map((c) => c.headers.get('authorization') !== null)).toEqual([true, false])
    expect(stats.warnings.filter((w) => /SAML/.test(w))).toHaveLength(1)
    expect(stats.warnings.some((w) => /languages/i.test(w))).toBe(false)
    expect(stats.totals).toEqual((await collectRepo(base, deps(createWorld()))).totals)
    expect(JSON.stringify(stats)).not.toContain(token)
  })

  it('batches token-run issue and PR searches through GraphQL while commit searches stay on REST', async () => {
    const token = 'ghp_repo_fast_path'
    const anonymous = await collectRepo(base, deps(createWorld()))
    const env = createWorld({ graphql: true })
    const authenticated = await collectRepo({ ...base, token }, deps(env))
    const graphqlCalls = env.calls.filter((call) => call.url.pathname === '/graphql')
    const restSearches = env.apiCalls('/search/')

    expect(authenticated.totals).toEqual(anonymous.totals)
    expect(authenticated.speed).toEqual(anonymous.speed)
    expect(authenticated.copilot).toEqual(anonymous.copilot)
    expect(authenticated.warnings).toEqual(anonymous.warnings)
    expect(graphqlCalls.filter((call) => !historyRequest(call))).toHaveLength(2)
    expect(env.historyCalls()).toHaveLength(3)
    expect(graphqlCalls.every((call) => call.headers.get('authorization') === `Bearer ${token}`)).toBe(true)
    expect(restSearches.every((call) => call.url.pathname === '/search/commits')).toBe(true)
    expect(restSearches).toHaveLength(3)
    expect(authenticated.budget.requests - (env.apiCalls('/stargazers').length - 2)).toBe(REPO_REQUEST_BUDGET.authenticatedTypical)
    expect(env.calls.length).toBe(authenticated.budget.requests)
    expect(JSON.stringify(authenticated)).not.toContain(token)
  })

  it('falls back to REST issue/PR searches when GraphQL is unavailable', async () => {
    const token = 'ghp_repo_fallback'
    const anonymous = await collectRepo(base, deps(createWorld()))
    const env = createWorld()
    const authenticated = await collectRepo({ ...base, token }, deps(env))

    expect(authenticated.totals).toEqual({
      ...anonymous.totals,
      contributors: expect.objectContaining({ value: 2, atLeast: true }),
      newContributors: expect.objectContaining({ value: 2, atLeast: true }),
    })
    expect(authenticated.people.contributors).toMatchObject({ provenance: 'sampled', value: anonymous.people.contributors.value })
    expect(env.apiCalls(`${SLUG}/commits`)).toHaveLength(0)
    expect(env.apiCalls('/graphql').filter((call) => !historyRequest(call))).toHaveLength(2)
    expect(authenticated.warnings.join(' ')).toContain('co-authors')
    expect(env.apiCalls('/search/issues')).toHaveLength(7)
    expect(env.apiCalls('/search/commits')).toHaveLength(3)
  })

  it('treats a private repository the token can see as not found, after one request', async () => {
    for (const visibility of [{ private: true, visibility: 'private' }, { private: false, visibility: 'internal' }]) {
      const env = createWorld({ repo: visibility })
      await expect(collectRepo({ ...base, token: 'ghp_secret_value' }, deps(env))).rejects.toBeInstanceOf(RepoNotFoundError)
      expect(env.calls).toHaveLength(1)
    }
  })
})

describe('collectRepoRaw', () => {
  it('returns plain, JSON-safe data with the provenance of every search', async () => {
    const raw = await collectRepoRaw(base, deps(createWorld()))
    expect(JSON.parse(JSON.stringify(raw))).toEqual(raw)
    expect(raw.mergedSample).toHaveLength(30)
    expect(raw.prsMerged).toEqual({ total: 30, incomplete: false })
    expect(raw.commitActivity).toBeNull()
  })
})
