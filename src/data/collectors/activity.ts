/**
 * Search-based activity counts and samples.
 *
 * Search budget is the bottleneck (10 requests/min anonymous), so the whole plan is ~15 search calls:
 *   commits 4 + PRs 4 + merged PRs 1 + issues 2 + closed issues 1 + reviews 1 + commented 1 + OSS PRs 1
 * (+ 4 for Copilot, see copilot.ts). Each function issues its requests synchronously, so the order in which
 * `collectAll` calls them is the order in which they drain the throttle queue: most important first.
 *
 * Date qualifiers: `created:` is used for PRs, issues, reviews, and comments because it is immutable, so past
 * years never drift. The trade-off: a PR opened in December and merged in January counts for December, and a
 * review or comment on an older PR only counts when that PR was opened this year. `closed:` is used for closed
 * issues. Commits use `author-date:`, the date the author wrote the commit (not when it was pushed).
 */
import { daysBetween, rangeQuery, splitSpan, type DateSpan } from '../dates.ts'
import type { Counted, RawCommit, RawIssue, RawPr, RawThread } from '../types.ts'
import { attempt, failedCount, settleAll, type CollectContext } from './context.ts'
import type { ReposResult } from './repos.ts'
import { parseCommit, parseIssue, parsePr, parseThread, searchCount, searchPage, sumPages } from './search.ts'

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
}

/** Per-chunk searches give both the total and a sample spread across the whole year (not just the newest 300). */
export async function collectCommits(ctx: CollectContext): Promise<CommitsResult> {
  const chunks = chunksFor(ctx.span, 4)
  const perPage = Math.min(MAX_PAGE_SIZE, Math.ceil(COMMIT_SAMPLE / chunks.length))
  const jobs = chunks.map((chunk) =>
    searchPage(
      ctx,
      {
        kind: 'commits',
        terms: [`author:${ctx.login}`, `author-date:${rangeQuery(chunk)}`],
        perPage,
        sort: 'author-date',
        step: 'commits',
      },
      parseCommit,
    ),
  )
  const { values, failed } = await settleAll(ctx, 'your commits', jobs)
  const sample = values
    .flatMap((page) => page.items)
    .sort((a, b) => Date.parse(b.authoredAt) - Date.parse(a.authoredAt))
  return { counted: sumPages(values, failed > 0), sample }
}

export interface PullRequestsResult {
  opened: Counted
  merged: Counted
  sample: RawPr[]
}

export async function collectPullRequests(ctx: CollectContext): Promise<PullRequestsResult> {
  const chunks = chunksFor(ctx.span, 4)
  const perPage = Math.min(MAX_PAGE_SIZE, Math.ceil(PR_SAMPLE / chunks.length))
  const openedJobs = chunks.map((chunk) =>
    searchPage(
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
  const sample = opened.values.flatMap((page) => page.items)
  return { opened: sumPages(opened.values, opened.failed > 0), merged: merged ?? failedCount(), sample }
}

export interface IssuesResult {
  opened: Counted
  closed: Counted
  sample: RawIssue[]
}

export async function collectIssues(ctx: CollectContext): Promise<IssuesResult> {
  const halves = chunksFor(ctx.span, 2)
  const openedJobs = halves.map((half) =>
    searchPage(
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
  const closedJob = attempt(ctx, 'your closed issues', () =>
    searchCount(ctx, { kind: 'issues', terms: ['type:issue', `author:${ctx.login}`, `closed:${ctx.range}`], step: 'issues' }),
  )
  const [opened, closed] = await Promise.all([settleAll(ctx, 'your issues', openedJobs), closedJob])
  return {
    opened: sumPages(opened.values, opened.failed > 0),
    closed: closed ?? failedCount(),
    sample: opened.values.flatMap((page) => page.items),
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
  const ossJob = attempt(ctx, 'your open-source pull requests', () =>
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
