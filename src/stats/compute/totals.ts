/**
 * Headline totals with honest provenance. Pull requests always come from search, so "merged" stays a subset of
 * "opened". With private contributions on, commits, issues, and reviews show the larger of search and GitHub's
 * contribution count as a lower bound, because each misses work the other sees.
 */
import type { CollectedData } from '../../data/types.ts'
import type { CalendarStats, Stat, Totals } from '../types.ts'
import {
  estimatedStat,
  exactStat,
  isOwnRepo,
  sampledStat,
  statFromCounted,
  sum,
  unavailableStat,
  worstProvenance,
} from './shared.ts'

const COMMITS_NOTE = 'Search only sees default-branch commits'
const BOOST_NOTE = 'Exact count from GitHub'
const STRICT_CALENDAR_NOTE = "Exact count from GitHub's contribution calendar"
const PROFILE_NOTE = 'The total on the contribution graph of the GitHub profile'
const LOWER_BOUND_NOTE =
  "The larger of GitHub's contribution count and its search results. Each misses some activity, so the real number may be higher"

function contributionsStat(data: CollectedData, calendar: CalendarStats): Stat<number> {
  const boosted = calendar.source === 'graphql' ? data.boost?.exactCounts?.contributions : undefined
  if (boosted !== undefined) {
    return exactStat(boosted, data.boost?.includesPrivate === false ? STRICT_CALENDAR_NOTE : `${BOOST_NOTE}, including private contributions`)
  }
  if (data.calendar.days.length === 0) return unavailableStat(0, 'Your contribution calendar could not be loaded')
  if (calendar.source === 'search-fallback') {
    return estimatedStat(calendar.total, 'Estimated from public GitHub search results, so this is a lower bound')
  }
  if (calendar.source === 'profile') return exactStat(calendar.total, PROFILE_NOTE)
  return exactStat(calendar.total)
}

function pullRequestTotals(counts: CollectedData['counts']): Pick<Totals, 'pullRequests' | 'pullRequestsMerged' | 'mergeRate'> {
  const pullRequests = statFromCounted(counts.pullRequests)
  const pullRequestsMerged = statFromCounted(counts.pullRequestsMerged)
  const provenance = worstProvenance(pullRequests.provenance, pullRequestsMerged.provenance)
  if (provenance === 'unavailable') return { pullRequests, pullRequestsMerged, mergeRate: unavailableStat(null) }

  if (pullRequestsMerged.value > pullRequests.value) {
    // Prefer a complete search. If both have the same coverage, keep the primary (opened) count.
    const hideOpened = counts.pullRequests.incomplete && !counts.pullRequestsMerged.incomplete
    const note = `GitHub search returned more merged pull requests than opened ones, so the ${hideOpened ? 'opened' : 'merged'} count and merge rate are left out.`
    return {
      pullRequests: hideOpened ? unavailableStat(0, note) : pullRequests,
      pullRequestsMerged: hideOpened ? pullRequestsMerged : unavailableStat(0, note),
      mergeRate: unavailableStat(null, note),
    }
  }

  if (pullRequests.value <= 0) return { pullRequests, pullRequestsMerged, mergeRate: exactStat(null) }
  const value = Math.max(0, pullRequestsMerged.value / pullRequests.value)
  const mergeRate = provenance === 'exact' ? exactStat(value, 'Merged pull requests / opened pull requests') : { value, provenance }
  return { pullRequests, pullRequestsMerged, mergeRate }
}

/** The larger of a search total and GitHub's contribution count, as a lower bound. Search alone without the count. */
function largerOf(search: Stat<number>, contributions: number | undefined): Stat<number> {
  if (contributions === undefined) return search
  if (search.provenance === 'unavailable' || contributions >= search.value) {
    return { value: contributions, provenance: 'exact', atLeast: true, note: LOWER_BOUND_NOTE }
  }
  return { value: search.value, provenance: search.provenance, atLeast: true, note: LOWER_BOUND_NOTE }
}

function starsEarnedStat(data: CollectedData): Stat<number> {
  const own = data.repos.filter((r) => !r.fork && isOwnRepo(r.fullName, data.username))
  const publicRepos = data.profile.publicRepos
  if (data.repos.length === 0 && publicRepos > 0) return unavailableStat(0)
  const stars = sum(own.map((r) => r.stars))
  const note = 'Stars across your own public repos (all-time)'
  if (data.repos.length < publicRepos) {
    return sampledStat(stars, `${note}; based on ${data.repos.length} of ${publicRepos} public repos`)
  }
  return exactStat(stars, note)
}

function starsGivenStat(data: CollectedData): Stat<number> {
  const { total, ok, incomplete } = data.starsGiven
  if (!ok) return unavailableStat(0)
  return incomplete ? sampledStat(total, 'Counted from your most recent stars') : exactStat(total)
}

export function computeTotals(data: CollectedData, calendar: CalendarStats): Totals {
  const exact = data.boost?.exactCounts ?? {}

  return {
    contributions: contributionsStat(data, calendar),
    commits: largerOf(statFromCounted(data.counts.commits, COMMITS_NOTE), exact.commits),
    ...pullRequestTotals(data.counts),
    issuesOpened: largerOf(statFromCounted(data.counts.issuesOpened), exact.issues),
    issuesClosed: statFromCounted(data.counts.issuesClosed),
    reviews: largerOf(statFromCounted(data.counts.reviews, 'Pull requests you reviewed'), exact.reviews),
    commentedThreads: statFromCounted(data.counts.commentedThreads, 'Issues and pull requests you joined the conversation on'),
    newRepos: statFromCounted(data.counts.newRepos),
    starsEarned: starsEarnedStat(data),
    starsGiven: starsGivenStat(data),
  }
}
