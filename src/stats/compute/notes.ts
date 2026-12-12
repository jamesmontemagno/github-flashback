/** Human-readable caveats for the Methodology page and card footnotes, derived from provenance and collector warnings. */
import type { CollectedData } from '../../data/types.ts'
import type { CalendarStats, CopilotStats, Totals, WrappedStats } from '../types.ts'
import { formatList, formatLongDate, formatNumber } from '../format.ts'
import { SKIPPED_NOTE, UNAVAILABLE_NOTE } from './shared.ts'

export interface NotesInput {
  data: CollectedData
  isPartialYear: boolean
  totals: Totals
  calendar: CalendarStats
  copilot: CopilotStats
  yearOverYear: WrappedStats['yearOverYear']
  commitSampleSize: number
}

const TOTAL_LABELS: Record<keyof Totals, string> = {
  contributions: 'contributions',
  commits: 'commits',
  pullRequests: 'pull requests',
  pullRequestsMerged: 'merged pull requests',
  mergeRate: 'merge rate',
  issuesOpened: 'issues opened',
  issuesClosed: 'issues closed',
  reviews: 'reviews',
  commentedThreads: 'conversations joined',
  newRepos: 'new repos',
  starsEarned: 'stars on owned repositories',
  starsOnForks: 'stars on forks',
  starsOnCollaborations: 'stars on collaborations',
  starsAcrossRepos: 'total repository stars',
  starsGiven: 'stars given',
}

const capitalise = (s: string): string => (s.length > 0 ? s.charAt(0).toUpperCase() + s.slice(1) : s)

export function computeNotes(input: NotesInput): string[] {
  const { data, isPartialYear, totals, calendar, copilot, yearOverYear, commitSampleSize } = input
  const notes: string[] = []

  if (isPartialYear) {
    notes.push(`Stats cover January 1 through ${formatLongDate(data.through)}, because ${data.year} isn't over yet.`)
    if (yearOverYear) {
      notes.push(`Year-over-year compares ${data.year} so far with all of ${yearOverYear.previousYear}.`)
    }
  }

  if (calendar.source === 'search-fallback') {
    notes.push(
      'Daily activity is estimated from public GitHub search results, so quiet days may be understated and private contributions are left out.',
    )
  } else if (calendar.source === 'profile') {
    notes.push(
      'Contributions and daily activity match the graph on the GitHub profile. It can include private contributions that GitHub does not break down into commits, pull requests, issues, or reviews.',
    )
  } else if (calendar.days.length === 0) {
    notes.push('The contribution calendar could not be loaded, so calendar-based stats are empty.')
  }

  const unavailable: string[] = []
  const sampled: string[] = []
  for (const key of Object.keys(TOTAL_LABELS) as (keyof Totals)[]) {
    const stat = totals[key]
    if (!stat) continue
    const { provenance, note } = stat
    if (provenance === 'sampled' && !stat.atLeast) sampled.push(TOTAL_LABELS[key])
    if (provenance !== 'unavailable' || note === SKIPPED_NOTE) continue
    if (note && note !== UNAVAILABLE_NOTE) notes.push(note)
    else unavailable.push(TOTAL_LABELS[key])
  }
  if (unavailable.length > 0) {
    notes.push(`Couldn't load ${formatList(unavailable)} (GitHub's rate limit or restricted data), so they are left out.`)
  }

  if (sampled.length > 0) {
    notes.push(`GitHub returned partial results, so ${formatList(sampled)} may be higher than shown.`)
  }
  if (totals.starsEarned.atLeast || totals.starsOnCollaborations?.atLeast) {
    notes.push('Some public repositories were out of reach. A + marks star counts that may be higher.')
  }

  if (data.quick) {
    const left = formatList(['closed issues', 'open-source pull requests', 'stars on collaborations', 'Copilot co-authored commits'])
    notes.push(`This comparison used a quick collection that reads only what it shows, so ${left} are left out and commits are estimated.`)
  }

  const commits = totals.commits
  if (commitSampleSize > 0 && commits.provenance !== 'unavailable' && commitSampleSize < commits.value) {
    notes.push(
      `Time-of-day and commit-message stats come from a sample of ${formatNumber(commitSampleSize)} of your ${formatNumber(commits.value)}${commits.atLeast ? '+' : ''} commits.`,
    )
  }

  if (data.boost?.exactCounts?.commits === undefined) {
    notes.push("GitHub search only sees commits on a repository's default branch. Flashback counts each commit SHA once, even if multiple repositories share its history.")
    if (commits.atLeast) notes.push('Not all search results were available, so the + means the number of distinct commits may be higher than shown.')
    if (commits.provenance === 'estimated' && !data.quick) {
      notes.push('Commits are estimated from the first pages of GitHub search results instead of being counted one by one, so the real number could be higher or lower.')
    }
  }

  const lowerBounds = (['commits', 'issuesOpened', 'reviews'] as const).filter((key) =>
    totals[key].atLeast && (key !== 'commits' || data.boost?.exactCounts?.commits !== undefined),
  )
  if (lowerBounds.length > 0) {
    notes.push(
      `${capitalise(formatList(lowerBounds.map((key) => TOTAL_LABELS[key])))} show the larger of GitHub's contribution count and its search results, because each misses some activity, so the real numbers may be higher.`,
    )
  }

  if (copilot.coAuthoredCommits.value > 0) {
    notes.push(
      copilot.coAuthoredCommits.provenance === 'estimated'
        ? 'Copilot co-authored commits are detected from commit message text and estimated from the first pages of results, so they may under- or over-count.'
        : 'Copilot co-authored commits are detected from commit message text, so they may under- or over-count.',
    )
  }

  if (data.boost) {
    notes.push(
      data.boost.includesPrivate === false
        ? 'Signed in: searches are limited to public repositories, and your sign-in stays in this tab only.'
        : 'Signed in: exact counts and private activity come from your GitHub sign-in, which stays in this tab only.',
    )
    if (data.boost.copilotPremium === null) {
      notes.push("Copilot premium request usage isn't available for this account (for example, organization-billed seats).")
    }
  }

  for (const warning of data.warnings) {
    const text = capitalise(warning.trim())
    if (text) notes.push(text)
  }

  const seen = new Set<string>()
  return notes.filter((note) => {
    const key = note.toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
