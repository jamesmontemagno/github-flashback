/**
 * `collectAll`: gathers everything the Wrapped stats need from public GitHub data, entirely in the browser.
 *
 * Flow: validate -> (fresh cached result? done) -> profile (fails fast, saves search budget) -> fan out the
 * calendar, repos/orgs, stars and the Search plan concurrently -> assemble `CollectedData`.
 *
 * Failure policy: only an unknown user, an unsupported account, a bad token, cancellation, or a rate limit that
 * hits before anything useful was fetched rejects. Every other problem degrades the affected stat
 * (`Counted.ok = false`) and adds a human-readable entry to `warnings`.
 */
import { getSharedCache, isFresh, type StoredResult, type WrappedCache } from './cache.ts'
import { GitHubClient, type ClientOptions } from './client.ts'
import { collectBoost, reconcileBoost } from './collectors/boost.ts'
import { fallbackDays, fetchJogruberCalendar } from './collectors/calendar.ts'
import {
  collectCommits,
  collectCommunity,
  collectIssues,
  collectPullRequests,
  collectReviews,
  countNewRepos,
} from './collectors/activity.ts'
import { attempt, makeContext } from './collectors/context.ts'
import { collectCopilot } from './collectors/copilot.ts'
import { fetchYearHistory } from './collectors/history.ts'
import { fetchOrgs, fetchProfile } from './collectors/profile.ts'
import { fetchRepos } from './collectors/repos.ts'
import { fetchStarsGiven } from './collectors/starred.ts'
import { throughFor, yearStart } from './dates.ts'
import { AbortedError, RateLimitError, UserNotFoundError } from './errors.ts'
import { ProgressTracker } from './progress.ts'
import type { CollectedData, CollectOptions, RawBoost } from './types.ts'

/** Test seams. None of these are needed in the browser. */
export interface CollectDeps {
  fetch?: typeof fetch
  /** `null` disables caching entirely. Defaults to the shared IndexedDB-backed cache. */
  cache?: WrappedCache | null
  sleep?: ClientOptions['sleep']
  /** Epoch-millisecond clock used for rate-limit maths. */
  clock?: () => number
}

const USERNAME_PATTERN = /^[A-Za-z0-9-]{1,39}$/
const MAX_LISTED_REPOS = 200

const CALENDAR_FALLBACK_WARNING =
  "The community contribution-calendar service (github-contributions-api.jogruber.de) wasn't reachable, so the calendar is " +
  'rebuilt from the commits, pull requests and issues we could fetch. Quiet days may be understated.'

/** Number of stats that are missing or degraded; used to decide whether a stale cached result is the better answer. */
function degradedStats(data: CollectedData): number {
  const entries: { ok: boolean }[] = [
    ...Object.values(data.counts),
    data.starsGiven,
    data.copilot.codingAgentPrs,
    data.copilot.codingAgentPrsMerged,
    data.copilot.reviewedByCopilot,
    data.copilot.coAuthoredCommits,
  ]
  return entries.filter((entry) => !entry.ok).length + (data.calendar.source === 'search-fallback' ? 1 : 0)
}

function staleResult(stored: StoredResult): CollectedData {
  const saved = new Date(stored.storedAt).toISOString().slice(0, 10)
  const warning = `GitHub's rate limit was reached, so these stats are the ones we saved on ${saved}.`
  return { ...stored.data, warnings: [...stored.data.warnings, warning] }
}

export async function collectAll(options: CollectOptions, deps: CollectDeps = {}): Promise<CollectedData> {
  const { year, signal } = options
  const now = options.now ?? new Date()
  const login = options.username.trim().replace(/^@/, '')
  if (!USERNAME_PATTERN.test(login)) throw new UserNotFoundError(options.username)
  const through = throughFor(year, now)
  const span = { from: yearStart(year), to: through }
  if (signal?.aborted) throw new AbortedError()

  const authenticated = Boolean(options.token?.trim())
  // Token runs can see private-repository search results, so they never read or write the shared cache.
  const cache = authenticated ? null : deps.cache === undefined ? getSharedCache() : deps.cache
  const progress = new ProgressTracker(options.onProgress, { boost: authenticated })
  progress.start()

  const stored = await cache?.results.get(login, year).catch(() => undefined)
  if (stored && isFresh(stored, now) && stored.data.through === through) {
    progress.complete()
    return stored.data
  }

  const client = new GitHubClient({
    token: options.token,
    signal,
    fetch: deps.fetch,
    sleep: deps.sleep,
    now: deps.clock,
    cache: cache?.http,
    onWait: (notice) => progress.wait(notice),
  })

  const warnings: string[] = []
  let rateLimited = false

  try {
    const profile = await fetchProfile(client, login)
    progress.finish('profile')

    const ctx = makeContext(client, profile.login, year, span, {
      warn: (message) => {
        if (!warnings.includes(message)) warnings.push(message)
      },
      noteRateLimited: () => {
        rateLimited = true
      },
    })
    const tracked = <T>(step: string, work: Promise<T>): Promise<T> =>
      work.then((value) => {
        progress.finish(step)
        return value
      })

    // Search work goes first and in priority order: it is serial and throttled, everything else runs beside it.
    const commitsWork = tracked('commits', collectCommits(ctx))
    const prsWork = tracked('prs', collectPullRequests(ctx))
    const issuesWork = tracked('issues', collectIssues(ctx))
    const reviewsWork = tracked('reviews', collectReviews(ctx))
    const copilotWork = tracked('copilot', collectCopilot(ctx))
    const communityWork = tracked('community', collectCommunity(ctx))

    const calendarWork = tracked('calendar', fetchJogruberCalendar(client, profile.login, year, span))
    const historyWork = tracked(
      'history',
      attempt(ctx, 'your contribution history', () => fetchYearHistory(client, profile.login)),
    )
    const boostWork: Promise<RawBoost | null> = authenticated
      ? tracked('boost', attempt(ctx, 'your exact numbers', () => collectBoost(ctx)))
      : Promise.resolve(null)
    const reposListWork = attempt(ctx, 'your repositories', () => fetchRepos(client, profile.login))
    const orgsWork = attempt(ctx, 'your organizations', () => fetchOrgs(client, profile.login))
    const reposWork = tracked(
      'repos',
      Promise.all([reposListWork, orgsWork]).then(async ([listed, orgs]) => ({
        listed,
        orgs,
        newRepos: await countNewRepos(ctx, listed),
      })),
    )
    const starsWork = tracked('stars', fetchStarsGiven(ctx))

    const [commits, prs, issues, reviews, copilot, community, jogruber, history, boost, repoBundle, starsGiven] =
      await Promise.all([
        commitsWork,
        prsWork,
        issuesWork,
        reviewsWork,
        copilotWork,
        communityWork,
        calendarWork,
        historyWork,
        boostWork,
        reposWork,
        starsWork,
      ])

    if (repoBundle.listed && !repoBundle.listed.complete) {
      ctx.warn(`You have more than ${MAX_LISTED_REPOS} public repositories; repository stats use the ${MAX_LISTED_REPOS} most recently pushed.`)
    }

    // Boost's exact calendar replaces the public one, unless it is missing contributions the public graph counts.
    const exact = reconcileBoost(boost, jogruber, ctx.warn)
    let calendar: CollectedData['calendar']
    if (exact.calendar) {
      calendar = exact.calendar
    } else if (jogruber) {
      calendar = { days: jogruber.days, source: 'jogruber', previousYearTotal: jogruber.previousYearTotal }
    } else {
      ctx.warn(CALENDAR_FALLBACK_WARNING)
      const observed = [
        ...commits.sample.map((commit) => commit.authoredAt),
        ...prs.sample.map((pr) => pr.createdAt),
        ...issues.sample.map((issue) => issue.createdAt),
      ]
      calendar = { days: fallbackDays(span, observed), source: 'search-fallback', previousYearTotal: null }
    }

    const data: CollectedData = {
      username: profile.login,
      year,
      fetchedAt: now.toISOString(),
      through,
      profile,
      orgs: repoBundle.orgs ?? [],
      repos: repoBundle.listed?.repos ?? [],
      calendar,
      counts: {
        commits: commits.counted,
        pullRequests: prs.opened,
        pullRequestsMerged: prs.merged,
        issuesOpened: issues.opened,
        issuesClosed: issues.closed,
        reviews: reviews.counted,
        commentedThreads: community.commented.counted,
        ossPullRequests: community.oss,
        newRepos: repoBundle.newRepos,
      },
      starsGiven,
      samples: {
        pullRequests: prs.sample,
        issues: issues.sample,
        commits: commits.sample,
        commentedThreads: community.commented.sample,
        reviewedThreads: reviews.sample,
      },
      copilot,
      boost: exact.boost,
      history,
      warnings,
      rateLimit: client.rateLimit(),
    }

    if (rateLimited && stored && degradedStats(data) > degradedStats(stored.data)) {
      progress.complete()
      return staleResult(stored)
    }
    if (cache && !rateLimited && degradedStats(data) === 0) {
      await cache.results.set(data, now.getTime()).catch(() => undefined)
    }
    progress.complete()
    return data
  } catch (error) {
    if (error instanceof RateLimitError && stored) {
      progress.complete()
      return staleResult(stored)
    }
    throw error
  }
}
