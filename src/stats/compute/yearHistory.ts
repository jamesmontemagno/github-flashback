import type { YearHistoryEntry } from '../types.ts'

/**
 * Oldest-first, one entry per year, no negatives, without the leading run of empty years (before the account's first
 * contribution); `null` when there is nothing worth charting.
 */
export function computeYearHistory(
  history: readonly YearHistoryEntry[] | null | undefined,
  profileYear?: YearHistoryEntry,
): YearHistoryEntry[] | null {
  if (!history?.length) return null
  const byYear = new Map<number, number>()
  for (const entry of history) {
    if (!Number.isInteger(entry.year) || !Number.isFinite(entry.total)) continue
    byYear.set(entry.year, Math.max(0, Math.round(entry.total)))
  }
  // The viewer-relative GraphQL total can differ from the public graph used for this report.
  if (profileYear) byYear.set(profileYear.year, profileYear.total)
  const sorted = [...byYear].map(([year, total]) => ({ year, total })).sort((a, b) => a.year - b.year)
  const firstActive = sorted.findIndex((entry) => entry.total > 0)
  return firstActive === -1 ? null : sorted.slice(firstActive)
}
