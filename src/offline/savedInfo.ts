/** Tiny helpers shared by the dashboard banner, the offline page and the packer (kept apart from the heavy validator). */
import { isoFromParts } from '../stats/compute/dates.ts'
import { formatDateWithYear } from '../stats/format.ts'
import type { WrappedStats } from '../stats/types.ts'

/** "March 14, 2026", in the reader's own time zone. */
export function formatSavedDate(savedAt: Date | string): string {
  const date = savedAt instanceof Date ? savedAt : new Date(savedAt)
  if (!Number.isFinite(date.getTime())) return 'an unknown date'
  return formatDateWithYear(isoFromParts(date.getFullYear(), date.getMonth() + 1, date.getDate()))
}

/** True when the numbers on screen may come from private repositories (a Boost run that did not stay strictly public). */
export function includesPrivateWork(stats: WrappedStats): boolean {
  return stats.mode === 'boost' && stats.boost != null && stats.boost.includesPrivate !== false
}
