/** Headline totals with honest provenance. Search counts can be superseded by Boost's exact GraphQL counts. */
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
const STRICT_CALENDAR_NOTE = "Exact count from GitHub's contribution calendar, the same number your profile shows"

function contributionsStat(data: CollectedData, calendar: CalendarStats): Stat<number> {
  const boosted = data.boost?.exactCounts?.contributions
  if (boosted !== undefined) {
    return exactStat(boosted, data.boost?.includesPrivate === false ? STRICT_CALENDAR_NOTE : `${BOOST_NOTE}, including private contributions`)
  }
  if (data.calendar.days.length === 0) return unavailableStat(0, 'Your contribution calendar could not be loaded')
  if (calendar.source === 'search-fallback') {
    return estimatedStat(calendar.total, 'Estimated from public GitHub search results, so this is a lower bound')
  }
  return exactStat(calendar.total)
}

/** merged / opened, clamped to 0..1. Null when there are no PRs or either input could not be loaded. */
function mergeRateStat(opened: Stat<number>, merged: Stat<number>): Stat<number | null> {
  const provenance = worstProvenance(opened.provenance, merged.provenance)
  if (provenance === 'unavailable') return unavailableStat(null)
  if (opened.value <= 0) return { value: null, provenance: 'exact' }
  const value = Math.min(1, Math.max(0, merged.value / opened.value))
  return provenance === 'exact' ? exactStat(value, 'Merged pull requests / opened pull requests') : { value, provenance }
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
  const override = (value: number | undefined, fallback: Stat<number>): Stat<number> =>
    value === undefined ? fallback : exactStat(value, BOOST_NOTE)

  const commits = override(exact.commits, statFromCounted(data.counts.commits, COMMITS_NOTE))
  const pullRequests = override(exact.pullRequests, statFromCounted(data.counts.pullRequests))
  const pullRequestsMerged = statFromCounted(data.counts.pullRequestsMerged)

  return {
    contributions: contributionsStat(data, calendar),
    commits,
    pullRequests,
    pullRequestsMerged,
    mergeRate: mergeRateStat(pullRequests, pullRequestsMerged),
    issuesOpened: override(exact.issues, statFromCounted(data.counts.issuesOpened)),
    issuesClosed: statFromCounted(data.counts.issuesClosed),
    reviews: override(exact.reviews, statFromCounted(data.counts.reviews, 'Pull requests you reviewed')),
    commentedThreads: statFromCounted(data.counts.commentedThreads, 'Issues and pull requests you joined the conversation on'),
    newRepos: statFromCounted(data.counts.newRepos),
    starsEarned: starsEarnedStat(data),
    starsGiven: starsGivenStat(data),
  }
}
