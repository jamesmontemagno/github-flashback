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
  SKIPPED_NOTE,
  statFromCounted,
  sum,
  unavailableStat,
  worstProvenance,
} from './shared.ts'

const COMMITS_NOTE = 'Distinct default-branch commits found by GitHub search, counted once per SHA across repositories'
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
  return exactStat(calendar.total, STRICT_CALENDAR_NOTE)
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
  // A projection is not a floor, so the larger figure is simply the better estimate.
  if (search.provenance === 'estimated') return search
  return { value: search.value, provenance: search.provenance, atLeast: true, note: LOWER_BOUND_NOTE }
}

function countedStars(value: number, partial: boolean, note: string): Stat<number> {
  return partial ? { ...sampledStat(value, `${note}; some repositories were not counted`), atLeast: true } : exactStat(value, note)
}

function repositoryStars(data: CollectedData) {
  const own = new Map(data.repos.filter((r) => isOwnRepo(r.fullName, data.username)).map((r) => [r.fullName.toLowerCase(), r]))
  const ownedStars = (fork: boolean, note: string) => {
    if (!own.size && data.profile.publicRepos > 0) return unavailableStat(0)
    const stars = sum([...own.values()].filter((r) => r.fork === fork).map((r) => r.stars))
    return countedStars(stars, own.size < data.profile.publicRepos, note)
  }
  const starsEarned = ownedStars(false, 'All-time stars on owned public repositories, excluding forks')
  const starsOnForks = ownedStars(true, 'All-time stars on owned public forks')
  const member = data.collaboratorStars
  const starsOnCollaborations = member.ok
    ? countedStars(member.total, member.incomplete, 'All-time stars on other public repositories where GitHub lists this account as a collaborator')
    : unavailableStat(0, member.skipped ? SKIPPED_NOTE : undefined)
  const parts = [starsEarned, starsOnForks, starsOnCollaborations]
  const starsAcrossRepos = parts.some((part) => part.provenance === 'unavailable')
    ? unavailableStat(0, member.skipped ? SKIPPED_NOTE : undefined)
    : countedStars(sum(parts.map((part) => part.value)), parts.some((part) => part.atLeast), 'All-time stars on owned repos, forks, and collaborations')
  return { starsEarned, starsOnForks, starsOnCollaborations, starsAcrossRepos }
}

function starsGivenStat(data: CollectedData): Stat<number> {
  const { total, ok, incomplete } = data.starsGiven
  if (!ok) return unavailableStat(0)
  return incomplete ? sampledStat(total, 'Counted from your most recent stars') : exactStat(total)
}

export function computeTotals(data: CollectedData, calendar: CalendarStats): Totals {
  const exact = data.boost?.exactCounts ?? {}
  const commits = statFromCounted(data.counts.commits, COMMITS_NOTE)
  if (commits.provenance === 'sampled') commits.atLeast = true

  return {
    contributions: contributionsStat(data, calendar),
    commits: largerOf(commits, exact.commits),
    ...pullRequestTotals(data.counts),
    issuesOpened: largerOf(statFromCounted(data.counts.issuesOpened), exact.issues),
    issuesClosed: statFromCounted(data.counts.issuesClosed),
    reviews: largerOf(statFromCounted(data.counts.reviews, 'Pull requests you reviewed'), exact.reviews),
    commentedThreads: statFromCounted(data.counts.commentedThreads, 'Issues and pull requests you joined the conversation on'),
    newRepos: statFromCounted(data.counts.newRepos),
    ...repositoryStars(data),
    starsGiven: starsGivenStat(data),
  }
}
