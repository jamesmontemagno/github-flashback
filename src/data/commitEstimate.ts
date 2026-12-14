/**
 * Commit-count projection and time-left planning.
 *
 * Search reports `total_count` as raw matches, and the same SHA can match in several repositories, so an exact
 * distinct count needs every page (up to ten per date range). When paging stops early, because the visitor skipped
 * it or chose Fast, the pages that were read say how many matches were distinct and the rest is projected from that.
 */
import type { CollectedData } from './types.ts'

/** A saved Fast result has estimated commits, which an Exact run does not accept. One the visitor skipped stays good. */
export function hasFastEstimate(data: Pick<CollectedData, 'counts' | 'copilot'>): boolean {
  return data.counts.commits.estimate?.by === 'fast' || data.copilot.coAuthoredCommits.estimate?.by === 'fast'
}

/** What one date range's search has shown so far. */
export interface RangeReading {
  /** `total_count` from the first page. */
  total: number
  /** Matches read across the pages fetched. */
  retrieved: number
  /** Distinct SHAs among those. Date ranges never overlap, so these add up across ranges. */
  distinct: number
}

/**
 * Distinct commits across date ranges, projecting each range's unread matches at its own rate of distinct matches
 * (falling back to the overall rate for a range nothing was read from). A fully read range is exact, and the result
 * never drops below what was found or rises above the raw matches.
 */
export function projectDistinct(ranges: readonly RangeReading[]): number {
  let matches = 0
  let retrieved = 0
  let distinct = 0
  for (const range of ranges) {
    matches += range.total
    retrieved += range.retrieved
    distinct += range.distinct
  }
  const pooled = retrieved > 0 ? distinct / retrieved : 1
  let projected = 0
  for (const range of ranges) {
    const unread = Math.max(0, range.total - range.retrieved)
    const rate = range.retrieved > 0 ? range.distinct / range.retrieved : pooled
    projected += range.distinct + unread * rate
  }
  return Math.max(distinct, Math.min(matches, Math.round(projected)))
}

export type LedgerKey = 'commits' | 'copilot'

/** Tracks future requests for the ETA separately from the unread Exact pages the visitor can skip. */
export class SearchLedger {
  private readonly pages = new Map<LedgerKey, { planned: number; skippable: number }>()

  /** Exact pages remain skippable even after they have been requested. */
  set(key: LedgerKey, planned: number, requested = 0): void {
    planned = Math.max(0, planned)
    this.pages.set(key, { planned, skippable: planned + Math.max(0, requested) })
  }

  /** Fast pages count toward the ETA, but not toward the time saved by skipping Exact. */
  setMandatory(key: LedgerKey, planned: number): void {
    this.pages.set(key, { planned: Math.max(0, planned), skippable: 0 })
  }

  /** Skippable pages across both searches, or null until the profile's own commit search has a plan. */
  pagesLeft(): number | null {
    if (!this.pages.has('commits')) return null
    return [...this.pages.values()].reduce((sum, { skippable }) => sum + skippable, 0)
  }

  /** Unread pages not requested yet. The requested ones already count as pending on the Search lane. */
  unrequested(): number {
    return [...this.pages.values()].reduce((sum, { planned }) => sum + planned, 0)
  }
}

export interface SearchOutlook {
  /** Searches running or queued on the shared lane. */
  pending: number
  /** Smoothed milliseconds per search, pacing included. */
  cycleMs: number
}

/** Seconds until the planned searches finish at the pace seen so far. */
export function secondsLeft({ pending, cycleMs }: SearchOutlook, pagesLeft: number): number {
  return Math.ceil(((pending + pagesLeft) * cycleMs) / 1000)
}
