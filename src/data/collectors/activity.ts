/**
 * Search-based activity counts. Signed-in runs retain all available commits, PRs, and issues.
 *
 * The initial searches (up to 15, plus 4 for Copilot) queue first. Additional commit pages share the same
 * paced Search lane, behind the other stats, so a busy repository cannot starve them.
 *
 * Date qualifiers: `created:` is used for PRs, issues, reviews, and comments because it is immutable, so past
 * years never drift. The trade-off: a PR opened in December and merged in January counts for December, and a
 * review or comment on an older PR only counts when that PR was opened this year. `closed:` is used for closed
 * issues. Commits use `author-date:`, the date the author wrote the commit (not when it was pushed).
 */
import { daysBetween, rangeQuery, splitSpan, type DateSpan } from '../dates.ts'
import type { CommitSearchProgress, Counted, RawCommit, RawIssue, RawPr, RawThread } from '../types.ts'
import { projectDistinct, type RangeReading } from '../commitEstimate.ts'
import { SkippedError } from '../errors.ts'
import { attempt, failedCount, settleAll, skippedCount, type CollectContext, type Settled } from './context.ts'
import type { ReposResult } from './repos.ts'
import { parseCommit, parseIssue, parsePr, parseThread, searchCount, searchPage, sumPages, type SearchPage } from './search.ts'
import { fullSearch } from './fullSearch.ts'

const COMMIT_SAMPLE = 300
const PR_SAMPLE = 300
const ISSUE_PAGE = 100
const THREAD_SAMPLE = 100
const MAX_PAGE_SIZE = 100

/** Fewer, bigger chunks for short spans (January of the current year) so we do not waste search calls. */
function chunksFor(span: DateSpan, preferred: number): DateSpan[] {
  const days = daysBetween(span.from, span.to) + 1
  const parts = days >= 120 ? preferred : days >= 30 ? Math.min(preferred, 2) : 1
  return splitSpan(span, parts)
}

export interface CommitsResult {
  counted: Counted
  sample: RawCommit[]
  dates: string[]
}

const MAX_SEARCH_PAGES = 10 // GitHub returns at most 1,000 matches per query.

/**
 * Why one date range stopped paging. `done` is a full, consistent read; `skip` is the visitor (or Fast) stopping early,
 * which can be projected; `cap` hit the paging limits; `error` is a failed or inconsistent page.
 */
type Stop = 'done' | 'skip' | 'cap' | 'error'

/**
 * Count a SHA once, even when unrelated repos contain copies of the same Git history.
 *
 * Paging stops early when `ctx.fastCommits` is set or `ctx.settle` fires. If nothing else went wrong the unread
 * matches are then projected (`Counted.estimate`), instead of reporting a lower bound.
 */
export async function collectCommits(
  ctx: CollectContext,
  step: 'commits' | 'copilot' = 'commits',
  onProgress?: (progress: CommitSearchProgress) => void,
): Promise<CommitsResult> {
  if (ctx.client.authenticated) return collectFullCommits(ctx, step, onProgress)
  const trailer = step === 'copilot'
  const what = trailer ? 'your Copilot co-authored commits' : 'your commits'
  const chunks = trailer ? [ctx.span] : chunksFor(ctx.span, 4)
  const unique = new Map<string, RawCommit>()
  const readings: (RangeReading | null)[] = chunks.map(() => null)
  // Extra pages each range still plans to request, once its first page has reported a total.
  const planned: number[] = chunks.map(() => 0)
  let checked = 0
  let reportedMatches = 0
  let rangesRead = 0
  let reliableTotal = true
  // Bound anonymous paging to one extra search window across all date ranges.
  let extraPages = MAX_SEARCH_PAGES - 1
  const syncLedger = () => {
    if (rangesRead === chunks.length) ctx.ledger?.set(step, Math.min(extraPages, planned.reduce((sum, pages) => sum + pages, 0)))
  }
  const report = (state: CommitSearchProgress['state'], estimate?: number) => {
    const known = rangesRead === chunks.length && reliableTotal
    const projected = estimate ?? (known && state === 'counting' ? projectDistinct(readings.filter((reading) => reading !== null)) : undefined)
    onProgress?.({
      checked, distinct: unique.size, state,
      totalMatches: known ? reportedMatches : null,
      ...(projected === undefined ? {} : { estimate: projected }),
    })
  }
  const jobs = chunks.map(async (chunk, index): Promise<Stop> => {
    const terms = [`author:${ctx.login}`, `author-date:${rangeQuery(chunk)}`]
    if (trailer) terms.unshift('"Co-authored-by: Copilot"')
    const read = (page: number, cancel?: AbortSignal) =>
      searchPage(ctx, { kind: 'commits', terms, perPage: MAX_PAGE_SIZE, page, sort: 'author-date', step, cancel }, parseCommit)
    const first = await read(1)
    const pages = Math.min(MAX_SEARCH_PAGES, Math.ceil(first.total / MAX_PAGE_SIZE))
    const reading: RangeReading = { total: first.total, retrieved: 0, distinct: 0 }
    readings[index] = reading
    planned[index] = Math.max(0, pages - 1)
    rangesRead++
    reportedMatches += first.total
    syncLedger()
    let received = 0
    let unreliable = false
    const matches = new Set<string>()
    const shas = new Set<string>()
    const record = (result: SearchPage<RawCommit>) => {
      received += result.items.length
      checked += result.items.length
      if (result.incomplete || result.total !== first.total || received > first.total) {
        unreliable = true
        reliableTotal = false
      }
      for (const item of result.items) {
        matches.add(`${item.repo.toLowerCase()}@${item.sha}`)
        shas.add(item.sha)
        if (!unique.has(item.sha)) unique.set(item.sha, item)
      }
      reading.retrieved = received
      reading.distinct = shas.size
      report('counting')
    }
    record(first)
    let stop: Stop = 'done'
    for (let page = 2; page <= pages; page++) {
      if (ctx.fastCommits || ctx.settle?.aborted) {
        stop = 'skip'
        break
      }
      if (received < (page - 1) * MAX_PAGE_SIZE) {
        stop = 'error'
        break
      }
      if (extraPages <= 0) {
        stop = 'cap'
        break
      }
      extraPages--
      planned[index] = pages - page
      syncLedger()
      const next = await attempt(ctx, what, async () => {
        try {
          return await read(page, ctx.settle ?? undefined)
        } catch (error) {
          if (error instanceof SkippedError) return 'skipped' as const
          throw error
        }
      })
      if (next === 'skipped') {
        stop = 'skip'
        break
      }
      if (!next) {
        stop = 'error'
        break
      }
      record(next)
    }
    planned[index] = 0
    syncLedger()
    // A repeated result within one repo can mean an index change shifted the page boundary.
    if (unreliable) return 'error'
    if (stop !== 'done') return stop
    if (received < first.total) return 'cap'
    return matches.size === first.total ? 'done' : 'error'
  })
  let settled: Settled<Stop>
  try {
    settled = await settleAll(ctx, what, jobs)
  } finally {
    // Whatever happened, nothing more is planned, so the time left no longer waits on these pages.
    for (let i = 0; i < planned.length; i++) planned[i] = 0
    extraPages = 0
    ctx.ledger?.set(step, 0)
  }
  const { values: stops, failed } = settled
  const projectable = failed === 0 && stops.includes('skip') && !stops.includes('error')
  const incomplete = failed > 0 || stops.some((stop) => stop !== 'done')
  let counted: Counted
  if (incomplete && !unique.size) counted = failedCount()
  else if (projectable) {
    const projected = projectDistinct(readings.filter((reading) => reading !== null))
    counted = {
      total: projected,
      ok: true,
      incomplete: true,
      estimate: { matches: reportedMatches, checked, distinct: unique.size, by: ctx.fastCommits ? 'fast' : 'skip' },
    }
  } else counted = { total: unique.size, ok: true, incomplete }
  report(!counted.ok ? 'unavailable' : counted.estimate ? 'estimated' : incomplete ? 'partial' : 'complete', counted.estimate ? counted.total : undefined)
  const ordered = [...unique.values()].sort((a, b) => Date.parse(b.authoredAt) - Date.parse(a.authoredAt))
  // Spread the retained details across the year without limiting the headline or the fallback calendar.
  const sample = ordered.length <= COMMIT_SAMPLE
    ? ordered
    : Array.from({ length: COMMIT_SAMPLE }, (_, i) => ordered[Math.floor(i * ordered.length / COMMIT_SAMPLE)])
  return { counted, sample, dates: ordered.map((c) => c.authoredAt) }
}

async function collectFullCommits(
  ctx: CollectContext,
  step: 'commits' | 'copilot',
  onProgress?: (progress: CommitSearchProgress) => void,
): Promise<CommitsResult> {
  const trailer = step === 'copilot'
  const what = trailer ? 'your Copilot co-authored commits' : 'your commits'
  const unique = new Map<string, RawCommit>()
  let checked = 0
  const { values, failed } = await settleAll(ctx, what, (trailer ? [ctx.span] : chunksFor(ctx.span, 4)).map((span) =>
    fullSearch(ctx, span, {
      kind: 'commits',
      terms: [...(trailer ? ['"Co-authored-by: Copilot"'] : []), `author:${ctx.login}`],
      date: 'author-date',
      sort: 'author-date',
      step,
      what,
      parse: parseCommit,
      key: (item) => `${item.repo.toLowerCase()}@${item.sha}`,
      onPage: (page) => {
        checked += page.items.length
        for (const item of page.items) if (!unique.has(item.sha)) unique.set(item.sha, item)
        onProgress?.({ checked, distinct: unique.size, totalMatches: null, state: 'counting' })
      },
    }),
  ))
  const incomplete = failed > 0 || values.some((value) => !value.complete)
  const counted = !unique.size && (failed > 0 || incomplete)
    ? failedCount()
    : { total: unique.size, ok: true, incomplete }
  onProgress?.({
    checked,
    distinct: unique.size,
    totalMatches: failed || values.some((value) => value.incomplete) ? null : values.reduce((sum, value) => sum + value.total, 0),
    state: !counted.ok ? 'unavailable' : incomplete ? 'partial' : 'complete',
  })
  const sample = [...unique.values()].sort((a, b) => Date.parse(b.authoredAt) - Date.parse(a.authoredAt))
  return { counted, sample, dates: sample.map((commit) => commit.authoredAt) }
}

export interface PullRequestsResult {
  opened: Counted
  merged: Counted
  sample: RawPr[]
}

export async function collectPullRequests(ctx: CollectContext): Promise<PullRequestsResult> {
  // A quick comparison needs only the total, which one search over the whole year reports exactly.
  const chunks = ctx.quick ? [ctx.span] : chunksFor(ctx.span, 4)
  const perPage = Math.min(MAX_PAGE_SIZE, Math.ceil(PR_SAMPLE / chunks.length))
  const openedJobs = chunks.map((chunk) =>
    ctx.client.authenticated ? fullSearch(ctx, chunk, {
      kind: 'issues',
      terms: ['type:pr', `author:${ctx.login}`],
      date: 'created',
      sort: 'created',
      step: 'prs',
      what: 'your pull requests',
      parse: parsePr,
      key: (item) => `${item.repo.toLowerCase()}#${item.number}`,
    }) : searchPage(
      ctx,
      {
        kind: 'issues',
        terms: ['type:pr', `author:${ctx.login}`, `created:${rangeQuery(chunk)}`],
        perPage,
        sort: 'created',
        step: 'prs',
      },
      parsePr,
    ),
  )
  const mergedJob = attempt(ctx, 'your merged pull requests', () =>
    searchCount(ctx, { kind: 'issues', terms: ['type:pr', `author:${ctx.login}`, 'is:merged', `created:${ctx.range}`], step: 'prs' }),
  )
  const [opened, merged] = await Promise.all([settleAll(ctx, 'your pull requests', openedJobs), mergedJob])
  const sample = [...new Map(opened.values.flatMap((page) => page.items).map((item) => [`${item.repo.toLowerCase()}#${item.number}`, item])).values()]
  return { opened: sumPages(opened.values, opened.failed > 0), merged: merged ?? failedCount(), sample }
}

export interface IssuesResult {
  opened: Counted
  closed: Counted
  sample: RawIssue[]
}

export async function collectIssues(ctx: CollectContext): Promise<IssuesResult> {
  const halves = ctx.quick ? [ctx.span] : chunksFor(ctx.span, 2)
  const openedJobs = halves.map((half) =>
    ctx.client.authenticated ? fullSearch(ctx, half, {
      kind: 'issues',
      terms: ['type:issue', `author:${ctx.login}`],
      date: 'created',
      sort: 'created',
      step: 'issues',
      what: 'your issues',
      parse: parseIssue,
      key: (item) => `${item.repo.toLowerCase()}#${item.number}`,
    }) : searchPage(
      ctx,
      {
        kind: 'issues',
        terms: ['type:issue', `author:${ctx.login}`, `created:${rangeQuery(half)}`],
        perPage: ISSUE_PAGE,
        sort: 'created',
        step: 'issues',
      },
      parseIssue,
    ),
  )
  const closedJob = ctx.quick
    ? Promise.resolve(skippedCount())
    : attempt(ctx, 'your closed issues', () =>
        searchCount(ctx, { kind: 'issues', terms: ['type:issue', `author:${ctx.login}`, `closed:${ctx.range}`], step: 'issues' }),
      )
  const [opened, closed] = await Promise.all([settleAll(ctx, 'your issues', openedJobs), closedJob])
  return {
    opened: sumPages(opened.values, opened.failed > 0),
    closed: closed ?? failedCount(),
    sample: [...new Map(opened.values.flatMap((page) => page.items).map((item) => [`${item.repo.toLowerCase()}#${item.number}`, item])).values()],
  }
}

export interface ThreadsResult {
  counted: Counted
  sample: RawThread[]
}

/** PRs by other people that the user reviewed. Sorted by comment count so the sample holds the hottest threads. */
export async function collectReviews(ctx: CollectContext): Promise<ThreadsResult> {
  const page = await attempt(ctx, 'your reviews', () =>
    searchPage(
      ctx,
      {
        kind: 'issues',
        terms: ['type:pr', `reviewed-by:${ctx.login}`, `-author:${ctx.login}`, `created:${ctx.range}`],
        perPage: THREAD_SAMPLE,
        sort: 'comments',
        step: 'reviews',
      },
      parseThread,
    ),
  )
  return page
    ? { counted: { total: page.total, ok: true, incomplete: page.incomplete }, sample: page.items }
    : { counted: failedCount(), sample: [] }
}

export interface CommunityResult {
  commented: ThreadsResult
  oss: Counted
}

/** Threads (not individual comments) the user joined on other people's issues/PRs, plus PRs sent to repos they do not own. */
export async function collectCommunity(ctx: CollectContext): Promise<CommunityResult> {
  const commentedJob = attempt(ctx, 'the threads you commented on', () =>
    searchPage(
      ctx,
      {
        kind: 'issues',
        terms: [`commenter:${ctx.login}`, `-author:${ctx.login}`, `created:${ctx.range}`],
        perPage: THREAD_SAMPLE,
        sort: 'comments',
        step: 'community',
      },
      parseThread,
    ),
  )
  // `is:public` keeps the anonymous and token numbers comparable: the token would otherwise also see private repos.
  const ossJob = ctx.quick
    ? Promise.resolve(skippedCount())
    : attempt(ctx, 'your open-source pull requests', () =>
        searchCount(ctx, {
          kind: 'issues',
          terms: ['type:pr', `author:${ctx.login}`, `-user:${ctx.login}`, 'is:public', `created:${ctx.range}`],
          step: 'community',
        }),
      )
  const [commented, oss] = await Promise.all([commentedJob, ossJob])
  return {
    commented: commented
      ? { counted: { total: commented.total, ok: true, incomplete: commented.incomplete }, sample: commented.items }
      : { counted: failedCount(), sample: [] },
    oss: oss ?? failedCount(),
  }
}

/**
 * Repos created in the year, from the repo list we already have (free). Only when the account has more repos than
 * we listed do we spend one search call; repository search excludes forks by default, matching the list-based count.
 */
export async function countNewRepos(ctx: CollectContext, listed: ReposResult | null): Promise<Counted> {
  if (listed?.complete) {
    const total = listed.repos.filter(
      (repo) => !repo.fork && repo.createdAt.slice(0, 10) >= ctx.span.from && repo.createdAt.slice(0, 10) <= ctx.span.to,
    ).length
    return { total, ok: true, incomplete: false }
  }
  const searched = await attempt(ctx, 'the repositories you created', () =>
    searchCount(ctx, { kind: 'repositories', terms: [`user:${ctx.login}`, `created:${ctx.range}`], step: 'repos' }),
  )
  return searched ?? failedCount()
}
