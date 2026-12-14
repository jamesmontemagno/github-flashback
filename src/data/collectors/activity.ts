/**
 * Search-based activity counts. Signed-in profiles retain all available authored PRs and issues.
 *
 * The initial searches queue first. Additional commit pages share the same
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
import { fullSearch, type FullSearchResult } from './fullSearch.ts'

const COMMIT_SAMPLE = 300
const PR_SAMPLE = 300
const ISSUE_PAGE = 100
const THREAD_SAMPLE = 100
const MAX_PAGE_SIZE = 100
const FAST_WINDOWS = 10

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
const FAST_MATCH_BUDGET = FAST_WINDOWS * MAX_PAGE_SIZE
const commitMatchKey = (item: RawCommit) => `${item.repo.toLowerCase()}@${item.sha}`

function reliableFirstPage(page: SearchPage<RawCommit>): boolean {
  return !page.incomplete && page.items.length === Math.min(MAX_PAGE_SIZE, page.total) &&
    new Set(page.items.map(commitMatchKey)).size === page.items.length
}

/** Give each time window its first page, then divide unused sample slots among windows with more matches. */
async function fastPageLimits(firstPages: Promise<SearchPage<RawCommit>>[], annualTotal: number): Promise<number[]> {
  const first = await Promise.allSettled(firstPages)
  const limits = first.map(() => 1)
  const pages = first.flatMap((p) => p.status === 'fulfilled' ? [p.value] : [])
  if (pages.length !== first.length || !pages.every(reliableFirstPage) ||
      pages.reduce((sum, p) => sum + p.total, 0) !== annualTotal) return limits
  let left = FAST_MATCH_BUDGET - pages.reduce((sum, p) => sum + p.items.length, 0)
  let extra = MAX_SEARCH_PAGES - 1
  for (let page = 2; page <= MAX_SEARCH_PAGES && left > 0; page++) {
    for (const [i, p] of pages.entries()) {
      const size = Math.min(MAX_PAGE_SIZE, p.total - (page - 1) * MAX_PAGE_SIZE)
      if (size <= 0 || size > left || limits[i] !== page - 1) continue
      limits[i] = page
      left -= size
      if (--extra === 0) return limits
    }
  }
  return limits
}

/**
 * Why one date range stopped paging. `done` is a full, consistent read; `skip` is the visitor (or Fast) stopping early,
 * which can be projected; `cap` hit the paging limits; `error` is a failed or inconsistent page.
 */
type Stop = 'done' | 'skip' | 'cap' | 'error'

/**
 * Count a SHA once, even when unrelated repos contain copies of the same Git history.
 *
 * Paging stops early at the Fast detail budget or when `ctx.settle` fires. If nothing else went wrong the unread
 * matches are then projected (`Counted.estimate`), instead of reporting a lower bound.
 *
 * Signed-in Exact pages through profile commits. Fast samples up to ten date ranges, quick comparisons use up to
 * four, and the Copilot trailer search gets one page in either mode.
 */
export async function collectCommits(
  ctx: CollectContext,
  step: 'commits' | 'copilot' = 'commits',
  onProgress?: (progress: CommitSearchProgress) => void,
): Promise<CommitsResult> {
  const trailer = step === 'copilot'
  const sampleOnly = ctx.fastCommits || trailer
  if (ctx.client.authenticated && !sampleOnly) return collectFullCommits(ctx, onProgress)
  const what = trailer ? 'your Copilot co-authored commits' : 'your commits'
  const read = (span: DateSpan, page: number, cancel?: AbortSignal) => {
    const terms = [`author:${ctx.login}`, `author-date:${rangeQuery(span)}`]
    if (trailer) terms.unshift('"Co-authored-by: Copilot"')
    return searchPage(ctx, { kind: 'commits', terms, perPage: MAX_PAGE_SIZE, page, sort: 'author-date', step, cancel }, parseCommit)
  }
  let chunks = trailer ? [ctx.span] : chunksFor(ctx.span, 4)
  let probe: SearchPage<RawCommit> | null = null
  if (ctx.fastCommits && !ctx.quick && !trailer) {
    probe = await attempt(ctx, what, () => read(ctx.span, 1))
    if (!probe) {
      ctx.ledger?.set(step, 0)
      onProgress?.({ checked: 0, distinct: 0, totalMatches: null, state: 'unavailable' })
      return { counted: failedCount(), sample: [], dates: [] }
    }
    // Small profiles finish with this page. For busy profiles, spend the detail budget across the year,
    // not on the most recent 1,000 matches (the maximum GitHub lets a single query page through).
    chunks = probe.total > FAST_MATCH_BUDGET && reliableFirstPage(probe)
      ? splitSpan(ctx.span, FAST_WINDOWS)
      : [ctx.span]
  }
  const unique = new Map<string, RawCommit>()
  const readings: (RangeReading | null)[] = chunks.map(() => null)
  // Extra pages each range still plans to request, once its first page has reported a total.
  const planned: number[] = chunks.map(() => 0)
  let checked = 0
  let reportedMatches = 0
  let rangesRead = 0
  let reliableTotal = true
  // Bound extra requests across all ranges for Fast and signed-out Exact.
  let extraPages = MAX_SEARCH_PAGES - 1
  // Exact pages stay skippable while queued or in flight.
  let requested = 0
  const syncLedger = () => {
    if (rangesRead !== chunks.length) return
    const remaining = Math.min(extraPages, planned.reduce((sum, pages) => sum + pages, 0))
    if (sampleOnly) ctx.ledger?.setMandatory(step, remaining)
    else ctx.ledger?.set(step, remaining, requested)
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
  const firstPages = chunks.map((chunk) => chunks.length === 1 && probe ? Promise.resolve(probe) : read(chunk, 1))
  const fastLimits = probe ? fastPageLimits(firstPages, probe.total).then((limits) => {
    for (const [index, limit] of limits.entries()) planned[index] = limit - 1
    return limits
  }) : null
  const jobs = chunks.map(async (chunk, index): Promise<Stop> => {
    const first = await firstPages[index]
    const pages = Math.min(MAX_SEARCH_PAGES, Math.ceil(first.total / MAX_PAGE_SIZE))
    const reading: RangeReading = { total: first.total, retrieved: 0, distinct: 0 }
    readings[index] = reading
    if (!sampleOnly) planned[index] = Math.max(0, pages - 1)
    // Publish the last range's total with the Fast plan it makes possible.
    if (fastLimits && rangesRead === chunks.length - 1) await fastLimits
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
        matches.add(commitMatchKey(item))
        shas.add(item.sha)
        if (!unique.has(item.sha)) unique.set(item.sha, item)
      }
      reading.retrieved = received
      reading.distinct = shas.size
      report('counting')
    }
    record(first)
    const limit = fastLimits ? (await fastLimits)[index] : sampleOnly ? 1 : MAX_SEARCH_PAGES
    let stop: Stop = 'done'
    for (let page = 2; page <= pages; page++) {
      // A short page means GitHub held results back, so what was read stays a lower bound even when Fast or skipped.
      if (received < (page - 1) * MAX_PAGE_SIZE) {
        stop = 'error'
        break
      }
      if (page > limit || ctx.settle?.aborted) {
        stop = 'skip'
        break
      }
      if (extraPages <= 0) {
        stop = 'cap'
        break
      }
      extraPages--
      planned[index]--
      requested++
      syncLedger()
      const next = await attempt(ctx, what, async () => {
        try {
          return await read(chunk, page, ctx.settle ?? undefined)
        } catch (error) {
          if (error instanceof SkippedError) return 'skipped' as const
          throw error
        }
      }).finally(() => {
        requested--
        syncLedger()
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
    // A repeated result within one repo can mean an index change shifted the page boundary, so it cannot be projected either.
    if (unreliable || matches.size !== received) return 'error'
    if (stop !== 'done') return stop
    if (received === first.total) return 'done'
    // A busy Fast window can spend the entire budget before reaching its last match.
    return fastLimits && received === MAX_SEARCH_PAGES * MAX_PAGE_SIZE ? 'skip' : 'cap'
  })
  let settled: Settled<Stop>
  try {
    settled = await settleAll(ctx, what, jobs)
  } finally {
    // Whatever happened, nothing more is planned, so the time left no longer waits on these pages.
    for (let i = 0; i < planned.length; i++) planned[i] = 0
    extraPages = 0
    requested = 0
    ctx.ledger?.set(step, 0)
  }
  const { values: stops, failed } = settled
  // The annual probe and the disjoint windows describe the same matches. If a window failed or the index
  // moved between requests, keep the known SHAs (including the probe), but don't extrapolate.
  const unreliableWindow = stops.includes('error') || stops.includes('cap')
  const overlappingShas = unique.size < readings.reduce((sum, range) => sum + (range?.distinct ?? 0), 0)
  if (probe && chunks.length > 1 && (failed || reportedMatches !== probe.total || unreliableWindow || overlappingShas)) {
    reliableTotal = false
    checked += probe.items.length
    for (const item of probe.items) if (!unique.has(item.sha)) unique.set(item.sha, item)
  }
  const projectable = reliableTotal && failed === 0 && stops.includes('skip') && !unreliableWindow
  const incomplete = !reliableTotal || failed > 0 || stops.some((stop) => stop !== 'done')
  let counted: Counted
  if (incomplete && !unique.size) counted = failedCount()
  else if (projectable) {
    const projected = projectDistinct(readings.filter((reading) => reading !== null))
    counted = {
      total: projected,
      ok: true,
      incomplete: true,
      estimate: { matches: reportedMatches, checked, distinct: unique.size, by: trailer ? 'trailer' : ctx.fastCommits ? 'fast' : 'skip' },
    }
  } else counted = { total: unique.size, ok: true, incomplete }
  report(!counted.ok ? 'unavailable' : counted.estimate ? 'estimated' : incomplete ? 'partial' : 'complete', counted.estimate ? counted.total : undefined)
  const ordered = [...unique.values()].sort((a, b) => Date.parse(b.authoredAt) - Date.parse(a.authoredAt))
  // Spread the retained details across the year without limiting the headline or the fallback calendar.
  const sampleLimit = ctx.fastCommits && !ctx.quick ? FAST_MATCH_BUDGET : ctx.client.authenticated ? Infinity : COMMIT_SAMPLE
  const sample = ordered.length <= sampleLimit
    ? ordered
    : Array.from({ length: sampleLimit }, (_, i) => ordered[Math.floor(i * ordered.length / sampleLimit)])
  return { counted, sample, dates: ordered.map((c) => c.authoredAt) }
}

/**
 * Signed-in Exact count: every commit is read, subdividing date ranges past GitHub's 1,000-result cap. The visitor can
 * still skip the rest (`ctx.settle`), which projects the unread matches the same way as `collectCommits`.
 */
async function collectFullCommits(
  ctx: CollectContext,
  onProgress?: (progress: CommitSearchProgress) => void,
): Promise<CommitsResult> {
  const step = 'commits'
  const what = 'your commits'
  const spans = chunksFor(ctx.span, 4)
  const unique = new Map<string, RawCommit>()
  // Per date range. A subdivided range reads its first page again, so matches are held as a set and not a tally.
  const ranges = spans.map(() => ({ total: null as number | null, matches: new Set<string>(), shas: new Set<string>(), done: false }))
  const readings = (): RangeReading[] | null => {
    const known: RangeReading[] = []
    for (const range of ranges) {
      if (range.total === null) return null
      known.push({ total: range.total, retrieved: range.matches.size, distinct: range.shas.size })
    }
    return known
  }
  let checked = 0
  let requested = 0
  const syncLedger = () => {
    const known = readings()
    if (!known) return
    const unread = known.reduce(
      (sum, range, index) => sum + (ranges[index].done ? 0 : Math.ceil(Math.max(0, range.total - range.retrieved) / MAX_PAGE_SIZE)),
      0,
    )
    ctx.ledger?.set(step, Math.max(0, unread - requested), requested)
  }
  let settled: Settled<FullSearchResult<RawCommit>>
  try {
    settled = await settleAll(ctx, what, spans.map((span, index) =>
      fullSearch(ctx, span, {
        kind: 'commits',
        terms: [`author:${ctx.login}`],
        date: 'author-date',
        sort: 'author-date',
        step,
        what,
        parse: parseCommit,
        key: commitMatchKey,
        settle: ctx.settle,
        onRequest: (change) => {
          requested += change
          syncLedger()
        },
        onPage: (page) => {
          const range = ranges[index]
          // The first page a range reports is its own, before any subdivision.
          range.total ??= page.total
          checked += page.items.length
          for (const item of page.items) {
            range.matches.add(commitMatchKey(item))
            range.shas.add(item.sha)
            if (!unique.has(item.sha)) unique.set(item.sha, item)
          }
          syncLedger()
          const known = readings()
          onProgress?.({ checked, distinct: unique.size, totalMatches: null, state: 'counting', ...(known ? { estimate: projectDistinct(known) } : {}) })
        },
      }).finally(() => {
        ranges[index].done = true
        syncLedger()
      }),
    ))
  } finally {
    requested = 0
    ctx.ledger?.set(step, 0)
  }
  const { values, failed } = settled
  const known = readings()
  const projectable = failed === 0 && known !== null && values.some((value) => value.settled) && values.every((value) => value.complete || value.settled)
  const incomplete = failed > 0 || values.some((value) => !value.complete)
  let counted: Counted
  if (!unique.size && incomplete) counted = failedCount()
  else if (projectable) {
    counted = {
      total: projectDistinct(known),
      ok: true,
      incomplete: true,
      estimate: {
        matches: known.reduce((sum, range) => sum + range.total, 0),
        checked: known.reduce((sum, range) => sum + range.retrieved, 0),
        distinct: unique.size,
        by: 'skip',
      },
    }
  } else counted = { total: unique.size, ok: true, incomplete }
  onProgress?.({
    checked,
    distinct: unique.size,
    totalMatches: failed || values.some((value) => value.incomplete) ? null : values.reduce((sum, value) => sum + value.total, 0),
    state: !counted.ok ? 'unavailable' : counted.estimate ? 'estimated' : incomplete ? 'partial' : 'complete',
    ...(counted.estimate ? { estimate: counted.total } : {}),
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
    ctx.client.authenticated && !ctx.quick ? fullSearch(ctx, chunk, {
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
    ctx.client.authenticated && !ctx.quick ? fullSearch(ctx, half, {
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
