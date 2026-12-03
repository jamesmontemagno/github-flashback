/** Human-readable caveats for the Methodology page and card footnotes, derived from provenance and collector warnings. */
import type { CollectedData } from '../../data/types.ts'
import type { CalendarStats, CopilotStats, Totals, WrappedStats } from '../types.ts'
import { formatLongDate, formatNumber } from '../format.ts'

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
  starsEarned: 'stars earned',
  starsGiven: 'stars given',
}

function joinList(items: readonly string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

function labelsWhere(totals: Totals, provenance: 'unavailable' | 'sampled'): string[] {
  return (Object.keys(TOTAL_LABELS) as (keyof Totals)[])
    .filter((key) => totals[key].provenance === provenance)
    .map((key) => TOTAL_LABELS[key])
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
  } else if (calendar.days.length === 0) {
    notes.push('The contribution calendar could not be loaded, so calendar-based stats are empty.')
  }

  const unavailable = labelsWhere(totals, 'unavailable')
  if (unavailable.length > 0) {
    notes.push(`Couldn't load ${joinList(unavailable)} (GitHub's rate limit or restricted data), so they are left out.`)
  }

  const sampled = labelsWhere(totals, 'sampled')
  if (sampled.length > 0) {
    notes.push(`GitHub search returns at most 1,000 results, so ${joinList(sampled)} may be higher than shown.`)
  }

  const commits = totals.commits
  if (commitSampleSize > 0 && commits.provenance !== 'unavailable' && commitSampleSize < commits.value) {
    notes.push(
      `Time-of-day and commit-message stats come from a sample of ${formatNumber(commitSampleSize)} of your ${formatNumber(commits.value)} commits.`,
    )
  }

  if (data.boost?.exactCounts?.commits === undefined) {
    notes.push("Commit counts come from GitHub search, which only sees commits on a repository's default branch.")
  }

  if (copilot.coAuthoredCommits.value > 0) {
    notes.push('Copilot co-authored commits are detected from commit message text, so they may under- or over-count.')
  }

  if (data.boost) {
    notes.push(
      data.boost.includesPrivate === false
        ? 'Boost is on with private contributions left out: everything here comes from public repositories, and your read-only token stays in memory only.'
        : 'Boost is on: exact counts and private activity come from your read-only token, which stays in memory only.',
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
