/**
 * Repository Flashback collector: turns `owner/name` + a year into `RepoStats` using public GitHub data.
 *
 * REQUEST BUDGET (anonymous visitors get 60 core requests/hour and 10 search requests/minute):
 *
 *   core    GET /repos/{o}/{r}                         1   metadata (the only fatal request)
 *           GET /repos/{o}/{r}/stats/commit_activity   ≤3  current year only; 202 while GitHub computes it
 *           GET /repos/{o}/{r}/stats/contributors      ≤4  weekly commits per person; 202 while computing
 *           GET /repos/{o}/{r}/stats/punch_card        ≤3  weekday/hour rhythm; 202 while computing
 *           GET /repos/{o}/{r}/commits                 ≤5  dated authors if contributor statistics are capped or unavailable
 *           GET /repos/{o}/{r}/languages               1
 *           GET /repos/{o}/{r}/releases                ≤2
 *           GET /repos/{o}/{r}/forks                   1   newest 100, to count forks created this year
 *           GET /repos/{o}/{r}/stargazers/history      ≤4  for the selected year; lifetime history uses spare capacity
 *   search  6 × GET /search/issues|commits             6   PRs opened / merged / closed unmerged, issues opened / closed, commits
 *           4 × GET /search/issues|commits             4   GitHub Copilot: coding agent commits and PRs, co-authored commits, code reviews
 *           ≤2 × GET /search/commits                   ≤2  only when Copilot committed this year in an older repo: did it commit here before?
 *   token   issue/PR searches use the shared GraphQL search batcher; commit searches stay on REST
 *           GraphQL Commit.history with linked authors and co-authors replaces the dated REST listing,
 *           even with uncapped statistics. Up to 5 pages, or 20 total if the visitor opts in.
 *
 * Typical anonymous report: about 19 requests (core + search). A token run batches its seven issue/PR searches into
 * two GraphQL requests and leaves three commit searches on REST, for about 16 requests total with author history.
 * Anonymous searches stay serial and paced. Bounded anonymous fallback: 36 requests (24 core + 12 search), before retries.
 * Every optional piece degrades to "n/a" with a warning instead of failing the report; only a missing repository,
 * an invalid token, a rate limit on the very first request or cancellation stop it.
 */
import { getBoostToken } from '../boost/tokenStore.ts'
import { sleep as defaultSleep } from '../data/async.ts'
import { getSharedCache, type WrappedCache } from '../data/cache.ts'
import { GitHubClient } from '../data/client.ts'
import { attempt, isFatal, makeContext, type CollectContext } from '../data/collectors/context.ts'
import { parseRepoLanguageBytes } from '../data/languages.ts'
import { addDays, rangeQuery, throughFor, yearStart } from '../data/dates.ts'
import { AbortedError, HttpError } from '../data/errors.ts'
import { bool, dig, expectArray, expectRecord, isRecord, num, str, strOr } from '../data/json.ts'
import type { CollectProgress } from '../data/types.ts'
import { isValidRepoName, isValidUsername } from '../app/username.ts'
import { computeRepoStats, CONTRIBUTOR_STATS_CAP, dailyFromCommitActivity } from './compute.ts'
import { sampleContributors } from './contributors.ts'
import { RepoNotFoundError } from './errors.ts'
import { countStarsGained, STAR_HISTORY_PAGE_SIZE, starSeries, type StarHistoryWeek } from './stars.ts'
import type {
  RawAgentPullRequests,
  RawCommitWeek,
  RawContributorStats,
  RawCopilot,
  RawCount,
  RawForksResult,
  RawRelease,
  RawRepo,
  RawStarsResult,
  RawTimedItem,
  RepoRaw,
  RepoStats,
} from './types.ts'
import { commitActivityWindowStart, sundayOf } from './weeks.ts'

import { REPO_REQUEST_BUDGET } from './budget.ts'

export { REPO_REQUEST_BUDGET }

const STAR_PAGES = 4
const LIFETIME_STAR_PAGES = 36
const SAMPLE_SIZE = 100
const RELEASE_PAGES = 2
/** Waits between retries of a statistics endpoint that answered 202 (still computing). */
const CONTRIBUTOR_STATS_DELAYS = [2_000, 4_000, 6_000]
const OTHER_STATS_DELAYS = [2_000, 5_000]

export interface RepoStep {
  id: string
  /** Shown while the step is running. */
  label: string
}

export const REPO_STEPS: readonly RepoStep[] = [
  { id: 'repo', label: 'Finding the repository' },
  { id: 'commits', label: 'Counting commits' },
  { id: 'people', label: 'Meeting the contributors' },
  { id: 'rhythm', label: 'Listening to the daily rhythm' },
  { id: 'prs', label: 'Reading pull requests' },
  { id: 'issues', label: 'Reading issues' },
  { id: 'copilot', label: 'Spotting GitHub Copilot' },
  { id: 'releases', label: 'Checking releases and languages' },
  { id: 'stars', label: 'Counting stars and forks' },
]

type ContributorScanProgress =
  | { status: 'offered'; retry: boolean; choose: (extend: boolean) => void }
  | { status: 'scanning' | 'finishing' }

/** Steps run side by side, so progress also lists the ones already finished. */
export interface RepoProgress extends CollectProgress {
  finished: string[]
  contributorScan?: ContributorScanProgress
}

export interface CollectRepoOptions {
  owner: string
  repo: string
  year: number
  signal?: AbortSignal
  onProgress?: (progress: RepoProgress) => void
  /** Optional personal token (see `getBoostToken`). With a token no API responses are cached (the finished report may be, see `session.ts`). */
  token?: string | null
  /** Offer signed-in visitors a choice via onProgress when there are more dated commit pages to scan. */
  offerContributorScan?: boolean
  client?: GitHubClient
  /** Defaults to the current time. */
  now?: Date
}

export interface CollectRepoDeps {
  fetch?: typeof fetch
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>
  clock?: () => number
  /** `null` disables the ETag cache. Ignored with a token. */
  cache?: WrappedCache | null
}

/** The personal token for this tab, if the visitor opted in. */
export const repoToken = (): string | null => getBoostToken()

const SAML_FALLBACK_WARNING =
  'This organization requires SAML single sign-on for your sign-in, so this report uses public data only, as if you were signed out.'

// ---------------------------------------------------------------------------------------------------------------
// Parsers (throw on the wrong shape; the client turns that into an HttpError).

function parseRepo(json: unknown): RawRepo {
  const root = expectRecord(json, 'repository')
  const owner = str(dig(root, 'owner', 'login'))
  const name = str(root.name)
  const createdAt = str(root.created_at)
  if (!owner || !name || !createdAt || !Number.isFinite(Date.parse(createdAt))) {
    throw new TypeError('Repository is missing its name or a valid creation date')
  }
  const license = dig(root, 'license')
  const licenseName = isRecord(license) ? (str(license.spdx_id) && license.spdx_id !== 'NOASSERTION' ? str(license.spdx_id) : str(license.name)) : null
  return {
    owner,
    name,
    description: str(root.description),
    avatarUrl: str(dig(root, 'owner', 'avatar_url')),
    stars: num(root.stargazers_count),
    forks: num(root.forks_count),
    language: str(root.language),
    license: licenseName,
    createdAt,
    archived: bool(root.archived),
    isFork: bool(root.fork),
    isEmpty: num(root.size, 1) === 0,
  }
}

/**
 * With a token GitHub answers for private repositories the token can see. Repository Flashback stays public-only, so
 * the visibility comes back as a flag (a parser that throws would surface as a broken response, not "not found").
 */
function parseRepoMeta(json: unknown): { meta: RawRepo; isPublic: boolean } {
  const meta = parseRepo(json)
  const root = expectRecord(json, 'repository')
  const visibility = str(root.visibility)
  return { meta, isPublic: root.private !== true && (visibility === null || visibility === 'public') }
}

interface SearchItem {
  createdAt: string
  closedAt: string | null
  merged: boolean
}

interface SearchPage {
  total: number
  incomplete: boolean
  items: SearchItem[]
}

function parseSearch(json: unknown): SearchPage {
  const root = expectRecord(json, 'search results')
  const items = expectArray(root.items, 'search items').flatMap((item): SearchItem[] => {
    const createdAt = str(dig(item, 'created_at'))
    if (!createdAt) return []
    const mergedAt = str(dig(item, 'pull_request', 'merged_at'))
    return [{ createdAt, closedAt: mergedAt ?? str(dig(item, 'closed_at')), merged: mergedAt !== null }]
  })
  return { total: num(root.total_count), incomplete: bool(root.incomplete_results), items }
}

function parseCommitActivity(json: unknown): RawCommitWeek[] {
  return expectArray(json, 'commit activity').map((entry) => ({
    week: num(dig(entry, 'week')),
    total: num(dig(entry, 'total')),
    days: expectArray(dig(entry, 'days'), 'days').map((n) => num(n)),
  }))
}

/** Keeps only weeks with commits: zero weeks carry no information and the full history is large. */
function parseContributorStats(json: unknown) {
  const rows = expectArray(json, 'contributor stats')
  const entries = rows.flatMap((entry): RawContributorStats[] => {
    const login = str(dig(entry, 'author', 'login'))
    if (!login) return []
    return [
      {
        login,
        avatarUrl: str(dig(entry, 'author', 'avatar_url')),
        isBot: dig(entry, 'author', 'type') === 'Bot' || login.endsWith('[bot]'),
        weeks: expectArray(dig(entry, 'weeks'), 'weeks').flatMap((week) => {
          const c = num(dig(week, 'c'))
          return c > 0 ? [{ w: num(dig(week, 'w')), c }] : []
        }),
      },
    ]
  })
  return { entries, capped: rows.length >= CONTRIBUTOR_STATS_CAP }
}

function parsePunchCard(json: unknown): [number, number, number][] {
  return expectArray(json, 'punch card').flatMap((row): [number, number, number][] => {
    if (!Array.isArray(row) || row.length < 3) return []
    return [[num(row[0]), num(row[1]), num(row[2])]]
  })
}

interface ReleasePage {
  /** Entries on the page before drafts were dropped. */
  listed: number
  releases: RawRelease[]
}

function parseReleases(json: unknown): ReleasePage {
  const entries = expectArray(json, 'releases')
  const releases = entries.flatMap((entry): RawRelease[] => {
    if (dig(entry, 'draft') === true) return []
    const publishedAt = str(dig(entry, 'published_at')) ?? str(dig(entry, 'created_at'))
    const tag = str(dig(entry, 'tag_name'))
    if (!publishedAt || !tag) return []
    return [{ tag, name: strOr(dig(entry, 'name'), '') || tag, publishedAt, prerelease: dig(entry, 'prerelease') === true, url: strOr(dig(entry, 'html_url'), '') }]
  })
  return { listed: entries.length, releases }
}

function parseStarHistory(json: unknown): StarHistoryWeek[] {
  return expectArray(json, 'star history').map((entry) => {
    const week = dig(entry, 'week')
    const days = dig(entry, 'days')
    if (typeof week !== 'number' || !Number.isFinite(week) || !Array.isArray(days) || days.length !== 7 ||
      !days.every((d): d is number => typeof d === 'number' && Number.isSafeInteger(d) && d >= 0)) {
      throw new TypeError('GitHub returned an invalid week of star history')
    }
    return { startMs: week * 1000, days }
  })
}

const parseForkTimes = (json: unknown): number[] =>
  expectArray(json, 'forks').map((entry) => Date.parse(strOr(dig(entry, 'created_at'), ''))).filter((ms) => Number.isFinite(ms))

// ---------------------------------------------------------------------------------------------------------------

type StatsResult<T> = { kind: 'ready'; value: T } | { kind: 'empty' } | { kind: 'computing' }

const toCount = (page: SearchPage): RawCount => ({ total: page.total, incomplete: page.incomplete })
const toAgentPullRequests = (page: SearchPage): RawAgentPullRequests => ({
  ...toCount(page),
  merged: page.items.filter((item) => item.merged).length,
  read: page.items.length,
})
const NO_COUNT: RawCount = { total: 0, incomplete: false }
const noCopilot = (): RawCopilot => ({
  agentCommits: NO_COUNT,
  coAuthoredCommits: NO_COUNT,
  agentPullRequests: { ...NO_COUNT, merged: 0, read: 0 },
  reviewedPullRequests: NO_COUNT,
})
const timed = (items: SearchItem[]): RawTimedItem[] =>
  items.flatMap((item) => (item.closedAt ? [{ createdAt: item.createdAt, closedAt: item.closedAt }] : []))

export function emptyBudget(authenticated: boolean): RepoRaw['budget'] {
  return { requests: 0, rateLimitedUntil: null, authenticated }
}

export async function collectRepoRaw(options: CollectRepoOptions, deps: CollectRepoDeps = {}): Promise<RepoRaw> {
  const { owner, repo, year, signal } = options
  const now = options.now ?? new Date()
  if (!isValidUsername(owner) || !isValidRepoName(repo)) throw new RepoNotFoundError(owner, repo)
  const through = throughFor(year, now)
  const start = yearStart(year)
  const end = `${year}-12-31`
  const range = rangeQuery({ from: start, to: through })
  if (signal?.aborted) throw new AbortedError()

  const token = options.token?.trim() || null
  const sleep = deps.sleep ?? defaultSleep
  const warnings: string[] = []
  const state: { rateLimitedUntil: number | null } = { rateLimitedUntil: null }
  let waitMessage: string | undefined
  let contributorScan: ContributorScanProgress | undefined

  const finished = new Set<string>()
  const emit = (step: string, message?: string): void => {
    const total = REPO_STEPS.length
    options.onProgress?.({
      step,
      label: REPO_STEPS.find((s) => s.id === step)?.label ?? step,
      done: Math.min(finished.size, total),
      total,
      finished: [...finished],
      ...(message ? { message } : {}),
      ...(contributorScan ? { contributorScan } : {}),
    })
  }
  const finish = (step: string): void => {
    finished.add(step)
    emit(step, waitMessage)
  }
  const tracked = <T>(step: string, work: Promise<T>): Promise<T> =>
    work.then((value) => {
      finish(step)
      return value
    })

  const makeClient = (clientToken: string | null): GitHubClient =>
    new GitHubClient({
      token: clientToken ?? undefined,
      signal,
      fetch: deps.fetch,
      sleep: deps.sleep,
      now: deps.clock,
      cache: clientToken ? null : (deps.cache === undefined ? getSharedCache() : deps.cache)?.http,
      onWait: (notice) => {
        const prefix = notice.reason === 'search-pacing' ? 'Pacing GitHub requests:' : 'Rate limit: waiting'
        waitMessage = notice.seconds > 0 ? `${prefix} ${notice.seconds}s` : undefined
        emit(notice.step ?? 'repo', waitMessage)
      },
      // The token is not SAML-authorized for this organization, but the repository may still be public: any
      // blocked request (and every one after it) is read the way an anonymous visitor would.
      samlFallback: {
        client: () => makeClient(null),
        onFallback: () => warnings.push(SAML_FALLBACK_WARNING),
      },
    })
  const client = options.client ?? makeClient(token)
  const authenticated = (): boolean => client.authenticated && !client.samlBlocked

  const chooseContributorScan = (retry: boolean): Promise<boolean> => {
    if (!options.offerContributorScan || !options.onProgress || !authenticated()) return Promise.resolve(false)
    if (signal?.aborted) throw new AbortedError()
    return new Promise((resolve, reject) => {
      const onAbort = () => reject(new AbortedError())
      const choose = (extend: boolean) => {
        if (signal?.aborted || contributorScan?.status !== 'offered' || contributorScan.choose !== choose) return
        signal?.removeEventListener('abort', onAbort)
        contributorScan = { status: extend ? 'scanning' : 'finishing' }
        emit('people', waitMessage)
        resolve(extend)
      }
      signal?.addEventListener('abort', onAbort, { once: true })
      contributorScan = { status: 'offered', retry, choose }
      emit('people', waitMessage)
    })
  }

  emit('repo')
  let meta: RawRepo
  try {
    const answer = await client.get(`/repos/${owner}/${repo}`, parseRepoMeta, { step: 'repo' })
    // Treated exactly like an anonymous visitor would see it: a private repository is "not found".
    if (!answer.isPublic) throw new RepoNotFoundError(owner, repo)
    meta = answer.meta
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) throw new RepoNotFoundError(owner, repo, { cause: error })
    throw error
  }
  finish('repo')

  const path = `/repos/${meta.owner}/${meta.name}`
  const slug = `${meta.owner}/${meta.name}`
  const q = (query: string): string => `repo:${slug} ${query}`
  const ctx: CollectContext = makeContext(client, slug, year, { from: start, to: through }, {
    warn: (message) => {
      if (!warnings.includes(message)) warnings.push(message)
    },
    noteRateLimited: () => {
      state.rateLimitedUntil = state.rateLimitedUntil ?? client.rateLimit().resetAt ?? Math.ceil(Date.now() / 1000) + 60
    },
    graphqlSearch: authenticated(),
  })

  const raw: RepoRaw = {
    repo: meta,
    year,
    through,
    collectedAt: now.toISOString(),
    commits: null,
    prsOpened: null,
    prsMerged: null,
    prsClosedUnmerged: null,
    issuesOpened: null,
    issuesClosed: null,
    mergedSample: null,
    closedIssueSample: null,
    commitActivity: null,
    contributorStats: null,
    contributorSample: null,
    punchCard: null,
    languages: null,
    releases: null,
    releasesTruncated: false,
    stars: null,
    forksGained: null,
    copilot: null,
    warnings,
    budget: emptyBudget(authenticated()),
  }

  const createdAfterYear = meta.createdAt.slice(0, 10) > end
  if (createdAfterYear) {
    Object.assign(raw, {
      commits: { total: 0, incomplete: false },
      prsOpened: { total: 0, incomplete: false },
      prsMerged: { total: 0, incomplete: false },
      prsClosedUnmerged: { total: 0, incomplete: false },
      issuesOpened: { total: 0, incomplete: false },
      issuesClosed: { total: 0, incomplete: false },
      mergedSample: [],
      closedIssueSample: [],
      contributorStats: [],
      punchCard: [],
      languages: {},
      releases: [],
      stars: { gained: 0, pages: 0 },
      forksGained: { gained: 0, atLeast: false },
      copilot: noCopilot(),
    } satisfies Partial<RepoRaw>)
    for (const { id } of REPO_STEPS) finished.add(id)
    emit('stars')
    raw.budget = { requests: client.requestsMade, rateLimitedUntil: null, authenticated: authenticated() }
    return raw
  }

  /** Statistics endpoints answer 202 while GitHub computes them: retry with a bounded backoff, then give up. */
  const stats = async <T>(endpoint: string, parse: (json: unknown) => T, delays: number[], step: string): Promise<StatsResult<T>> => {
    for (let tries = 0; ; tries++) {
      try {
        return { kind: 'ready', value: await client.get(`${path}/stats/${endpoint}`, parse, { step }) }
      } catch (error) {
        if (!(error instanceof HttpError)) throw error
        if (error.status === 204) return { kind: 'empty' }
        if (error.status !== 202) throw error
        const delay = delays[tries]
        if (delay === undefined) return { kind: 'computing' }
        waitMessage = 'GitHub is still crunching the numbers for this repository'
        emit(step, waitMessage)
        await sleep(delay, signal)
        waitMessage = undefined
      }
    }
  }

  const computing = (what: string): void =>
    ctx.warn(`GitHub was still computing ${what} for this repository. Try again in a minute for the full picture.`)

  const nowDay = through
  const today = year === now.getUTCFullYear()
  const dailyCovered = today && commitActivityWindowStart(nowDay) <= sundayOf(start)
  const skipStats = meta.isEmpty

  // Token-backed issue/PR searches batch through GraphQL; the remaining REST Search calls stay serial and paced.
  const sampleOf = (page: SearchPage): { count: RawCount; items: RawTimedItem[] } => ({ count: toCount(page), items: timed(page.items) })
  const search = <T>(what: string, query: string, parse: (page: SearchPage) => T, kind: 'issues' | 'commits' = 'issues', perPage = 1, step = 'prs'): Promise<T | null> =>
    attempt(ctx, what, async () => {
      if (ctx.searchBatch && kind === 'issues' && !client.samlBlocked) {
        try {
          const result = await ctx.searchBatch.search({ type: 'ISSUE', query, first: perPage, step })
          return parse(parseSearch({
            total_count: result.total,
            incomplete_results: false,
            items: result.items,
          }))
        } catch (error) {
          if (isFatal(error)) throw error
        }
      }
      const params = new URLSearchParams({ q: query, per_page: String(perPage) })
      return parse(await client.get(`/search/${kind}?${params}`, parseSearch, { resource: 'search', step }))
    })

  // Queue the commit count first so the contributor scan can use it while the other searches run.
  const commitsWork = tracked(
    'commits',
    (async () => {
      if (skipStats) {
        raw.commits = { total: 0, incomplete: false }
        return 0
      }
      if (dailyCovered) {
        const result = await attempt(ctx, 'daily commit activity', () => stats('commit_activity', parseCommitActivity, OTHER_STATS_DELAYS, 'commits'))
        if (result?.kind === 'ready') raw.commitActivity = result.value
        else if (result?.kind === 'computing') computing('daily commit activity')
        const daily = dailyFromCommitActivity(raw)
        if (daily) return [...daily.days.values()].reduce((total, n) => total + n, 0)
      }
      raw.commits = await search('the commit count', q(`committer-date:${range}`), toCount, 'commits', 1, 'commits')
      return raw.commits && !raw.commits.incomplete ? raw.commits.total : null
    })(),
  )

  const prsWork = tracked(
    'prs',
    Promise.all([
      search('pull request counts', q(`is:pr created:${range}`), toCount),
      search('merged pull requests', q(`is:pr is:merged merged:${range}`), sampleOf, 'issues', SAMPLE_SIZE),
      search('closed pull requests', q(`is:pr is:unmerged is:closed closed:${range}`), toCount),
    ]).then(([opened, merged, unmerged]) => {
      raw.prsOpened = opened
      raw.prsMerged = merged?.count ?? null
      raw.mergedSample = merged?.items ?? null
      raw.prsClosedUnmerged = unmerged
    }),
  )
  const issuesWork = tracked(
    'issues',
    Promise.all([
      search('issue counts', q(`is:issue created:${range}`), toCount),
      search('closed issues', q(`is:issue closed:${range}`), sampleOf, 'issues', SAMPLE_SIZE),
    ]).then(([opened, closed]) => {
      raw.issuesOpened = opened
      raw.issuesClosed = closed?.count ?? null
      raw.closedIssueSample = closed?.items ?? null
    }),
  )

  // Is Copilot new to this repository? Looks for any of its commits dated before the year began, but only for the
  // kinds it committed this year, and stops at the first hit.
  const priorCopilotCommits = async (inYear: { co: number; agent: number }): Promise<RawCount | null> => {
    const before = `committer-date:<${start}`
    let unsure = false
    for (const [active, what, query] of [
      [inYear.co > 0, 'earlier Copilot co-authored commits', `"Co-authored-by: Copilot" ${before}`],
      [inYear.agent > 0, 'earlier Copilot coding agent commits', `author:copilot-swe-agent[bot] ${before}`],
    ] as const) {
      if (!active) continue
      const count = await search(what, q(query), toCount, 'commits', 1, 'copilot')
      if (!count || (count.total === 0 && count.incomplete)) unsure = true
      else if (count.total > 0) return count
    }
    return unsure ? null : NO_COUNT
  }

  // GitHub Copilot has no user profile, so contributor stats can't name it: count its work with search instead.
  const copilotWork = tracked(
    'copilot',
    skipStats
      ? Promise.resolve().then(() => {
          raw.copilot = noCopilot()
        })
      : Promise.all([
          search('Copilot co-authored commits', q(`"Co-authored-by: Copilot" committer-date:${range}`), toCount, 'commits', 1, 'copilot'),
          search('Copilot coding agent commits', q(`author:copilot-swe-agent[bot] committer-date:${range}`), toCount, 'commits', 1, 'copilot'),
          search('Copilot coding agent pull requests', q(`is:pr author:app/copilot-swe-agent created:${range}`), toAgentPullRequests, 'issues', SAMPLE_SIZE, 'copilot'),
          search('Copilot code reviews', q(`is:pr reviewed-by:app/copilot-pull-request-reviewer created:${range}`), toCount, 'issues', 1, 'copilot'),
        ]).then(async ([coAuthoredCommits, agentCommits, agentPullRequests, reviewedPullRequests]) => {
          const copilot: RawCopilot = { agentCommits, coAuthoredCommits, agentPullRequests, reviewedPullRequests }
          raw.copilot = copilot
          // Only worth the extra searches when it committed this year in a repository that is older than the year.
          const inYear = { co: coAuthoredCommits?.total ?? 0, agent: agentCommits?.total ?? 0 }
          if (inYear.co + inYear.agent > 0 && meta.createdAt.slice(0, 10) < start) copilot.priorCommits = await priorCopilotCommits(inYear)
        }),
  )

  const peopleWork = tracked(
    'people',
    (async () => {
      if (skipStats) {
        raw.contributorStats = []
        return
      }
      const result = await attempt(ctx, 'contributors', () => stats('contributors', parseContributorStats, CONTRIBUTOR_STATS_DELAYS, 'people'))
      if (result?.kind === 'ready' && result.value.entries.length > 0) {
        raw.contributorStats = result.value.entries
        raw.contributorStatsCapped = result.value.capped
      }
      if (result?.kind === 'computing') computing('the contributor breakdown')
      const needsAuthors = !raw.contributorStats || !!raw.contributorStatsCapped
      if (!needsAuthors && !authenticated()) return
      raw.contributorSample = await sampleContributors(ctx, meta, await commitsWork, needsAuthors, chooseContributorScan)
      if (contributorScan) contributorScan = { status: 'finishing' }
    })(),
  )

  const rhythmWork = tracked(
    'rhythm',
    (async () => {
      if (skipStats) {
        raw.punchCard = []
        return
      }
      const result = await attempt(ctx, 'the daily rhythm', () => stats('punch_card', parsePunchCard, OTHER_STATS_DELAYS, 'rhythm'))
      if (result?.kind === 'ready') raw.punchCard = result.value
      else if (result?.kind === 'empty') raw.punchCard = []
      else if (result?.kind === 'computing') computing('the daily rhythm')
    })(),
  )

  const releasesWork = tracked(
    'releases',
    Promise.all([
      attempt(ctx, 'languages', () => client.get(`${path}/languages`, parseRepoLanguageBytes, { step: 'releases' })).then((languages) => {
        raw.languages = languages
      }),
      attempt(ctx, 'releases', async () => {
        const collected: RawRelease[] = []
        let truncated = false
        for (let page = 1; page <= RELEASE_PAGES; page++) {
          const result = await client.get(`${path}/releases?per_page=100&page=${page}`, parseReleases, { step: 'releases' })
          collected.push(...result.releases)
          const oldest = result.releases.reduce<string | null>((min, r) => (min === null || r.publishedAt < min ? r.publishedAt : min), null)
          const more = result.listed >= 100 && oldest !== null && oldest.slice(0, 10) >= start
          if (!more) break
          if (page === RELEASE_PAGES) truncated = true
        }
        return { collected, truncated }
      }).then((result) => {
        raw.releases = result?.collected ?? null
        raw.releasesTruncated = result?.truncated ?? false
      }),
    ]),
  )

  const starPages = new Map<number, Promise<StarHistoryWeek[]>>()
  const fetchStarPage = (page: number) => {
    const cached = starPages.get(page)
    if (cached) return cached
    const pending = client.get(`${path}/stargazers/history?per_page=${STAR_HISTORY_PAGE_SIZE}&page=${page}`, parseStarHistory, { step: 'stars' })
    starPages.set(page, pending)
    return pending
  }
  const nowMs = now.getTime()
  const createdMs = Date.parse(meta.createdAt)
  const yearStartMs = Date.parse(start)
  const yearEndMs = Date.parse(addDays(through, 1))
  const starsWork = Promise.all([
    (async () => {
      if (meta.stars === 0) {
        const from = Math.max(yearStartMs, Date.parse(meta.createdAt.slice(0, 10)))
        const last = Math.min(yearEndMs - 1, nowMs)
        raw.stars = { gained: 0, pages: 0, series: from <= last ? starSeries(from, last) : undefined }
        return
      }
      raw.stars = await attempt<RawStarsResult>(ctx, 'stars gained', async () => {
        const result = await countStarsGained({
          startMs: yearStartMs,
          endMs: yearEndMs,
          createdMs,
          nowMs,
          maxPages: STAR_PAGES,
          fetchPage: fetchStarPage,
        })
        if (!result) throw new TypeError('The star history pages did not line up with the year')
        return result
      })
    })(),
    (async () => {
      if (meta.forks === 0) {
        raw.forksGained = { gained: 0, atLeast: false }
        return
      }
      raw.forksGained = await attempt<RawForksResult | null>(ctx, 'forks', async () => {
        const times = await client.get(`${path}/forks?sort=newest&per_page=100`, parseForkTimes, { step: 'stars' })
        const gained = times.filter((t) => t >= yearStartMs && t < yearEndMs).length
        const reachedStart = times.length < 100 || times.some((t) => t < yearStartMs)
        if (reachedStart) return { gained, atLeast: false }
        return gained > 0 ? { gained, atLeast: true } : null
      })
    })(),
  ])

  await Promise.all([prsWork, issuesWork, commitsWork, copilotWork, peopleWork, rhythmWork, releasesWork, starsWork])
  raw.starHistory = { year: raw.stars?.series ?? null, lifetime: null }
  if (raw.stars && createdMs <= nowMs) {
    if (meta.stars === 0) {
      raw.starHistory.lifetime = starSeries(createdMs, nowMs)
    } else if (state.rateLimitedUntil === null) {
      const remaining = client.rateLimit().remaining
      const extra = Math.max(0, Math.min(
        authenticated() ? LIFETIME_STAR_PAGES : REPO_REQUEST_BUDGET.worst - client.requestsMade,
        remaining === null ? Infinity : remaining - 5,
      ))
      const existing = starPages.size
      const lifetime = await attempt(ctx, 'lifetime star history', () => countStarsGained({
        startMs: Date.parse(meta.createdAt.slice(0, 10)), endMs: nowMs + 1, createdMs, nowMs,
        maxPages: Math.min(LIFETIME_STAR_PAGES, existing + extra),
        fetchPage: (page) => {
          if (!starPages.has(page) && starPages.size >= existing + extra) {
            throw new RangeError('The report reached its star history page budget')
          }
          return fetchStarPage(page)
        },
      }))
      raw.starHistory.lifetime = lifetime?.series ?? null
    }
  }
  finish('stars')
  raw.budget = { requests: client.requestsMade, rateLimitedUntil: state.rateLimitedUntil, authenticated: authenticated() }
  if (state.rateLimitedUntil !== null) {
    ctx.warn("GitHub's rate limit cut this report short, so some results may be incomplete or unavailable.")
  }
  return raw
}

export async function collectRepo(options: CollectRepoOptions, deps: CollectRepoDeps = {}): Promise<RepoStats> {
  return computeRepoStats(await collectRepoRaw(options, deps))
}
