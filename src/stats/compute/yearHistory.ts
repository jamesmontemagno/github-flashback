import type { YearHistoryEntry } from '../types.ts'

/**
 * Oldest-first, one entry per year, no negatives, without the leading run of empty years (before the account's first
 * contribution); `null` when there is nothing worth charting.
 */
export function computeYearHistory(history: readonly YearHistoryEntry[] | null | undefined): YearHistoryEntry[] | null {
  if (!history) return null
  const byYear = new Map<number, number>()
  for (const entry of history) {
    if (!Number.isInteger(entry.year) || !Number.isFinite(entry.total)) continue
    byYear.set(entry.year, Math.max(0, Math.round(entry.total)))
  }
  const sorted = [...byYear].map(([year, total]) => ({ year, total })).sort((a, b) => a.year - b.year)
  const firstActive = sorted.findIndex((entry) => entry.total > 0)
  return firstActive === -1 ? null : sorted.slice(firstActive)
}
