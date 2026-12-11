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
const MERGE_MISMATCH_NOTE = 'GitHub search returned more merged pull requests than opened ones, so the merge rate is left out'

function contributionsStat(data: CollectedData, calendar: CalendarStats): Stat<number> {
  const boosted = data.boost?.exactCounts?.contributions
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

/** merged / opened. Null when there are no PRs, and unavailable when either input failed or they contradict. */
function mergeRateStat(opened: Stat<number>, merged: Stat<number>): Stat<number | null> {
  const provenance = worstProvenance(opened.provenance, merged.provenance)
  if (provenance === 'unavailable') return unavailableStat(null)
  if (opened.value <= 0) return { value: null, provenance: 'exact' }
  if (merged.value > opened.value) return unavailableStat(null, MERGE_MISMATCH_NOTE)
  const value = Math.max(0, merged.value / opened.value)
  return provenance === 'exact' ? exactStat(value, 'Merged pull requests / opened pull requests') : { value, provenance }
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

  const commits = largerOf(statFromCounted(data.counts.commits, COMMITS_NOTE), exact.commits)
  const pullRequests = statFromCounted(data.counts.pullRequests)
  const pullRequestsMerged = statFromCounted(data.counts.pullRequestsMerged)

  return {
    contributions: contributionsStat(data, calendar),
    commits,
    pullRequests,
    pullRequestsMerged,
    mergeRate: mergeRateStat(pullRequests, pullRequestsMerged),
    issuesOpened: largerOf(statFromCounted(data.counts.issuesOpened), exact.issues),
    issuesClosed: statFromCounted(data.counts.issuesClosed),
    reviews: largerOf(statFromCounted(data.counts.reviews, 'Pull requests you reviewed'), exact.reviews),
    commentedThreads: statFromCounted(data.counts.commentedThreads, 'Issues and pull requests you joined the conversation on'),
    newRepos: statFromCounted(data.counts.newRepos),
    starsEarned: starsEarnedStat(data),
    starsGiven: starsGivenStat(data),
  }
}
