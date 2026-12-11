/**
 * When is a saved result still worth showing? Pure rules shared by Flashback, Compare, and Repo Flashback.
 *
 *  - Current year: usable until the UTC day rolls over (a new day means new activity), and never past 24 hours.
 *  - Past years: the numbers are settled, so a copy is usable for 30 days, unless it was saved before the year ended.
 *  - Anything stamped in the future (clock changes) or older than the 90-day retention is never usable.
 *
 * Usable results show instantly with their age and a Refresh button; unusable ones are fetched again. Every entry is
 * still a fallback while GitHub's rate limit is in the way, as long as it is within retention.
 */
import type { IsoDate } from '../stats/types.ts'

const HOUR_MS = 3_600_000
const DAY_MS = 24 * HOUR_MS

export const CURRENT_YEAR_MAX_AGE_MS = DAY_MS
export const PAST_YEAR_MAX_AGE_MS = 30 * DAY_MS
/** Saved entries older than this are dropped outright, even as a rate-limit fallback. */
export const MAX_RETENTION_MS = 90 * DAY_MS

export interface FreshnessInput {
  year: number
  /** Last day the saved data covers, `YYYY-MM-DD`. */
  through: IsoDate
  /** Epoch milliseconds when the data was saved. */
  storedAt: number
}

export type StaleReason = 'future' | 'expired' | 'new-day' | 'too-old' | 'year-ended'

export interface Freshness {
  usable: boolean
  /** How old the saved data is (0 when stamped in the future). */
  ageMs: number
  /** Why it is not usable. */
  reason?: StaleReason
}

/**
 * Whether stats already in this tab's memory are still worth showing, judged by when they were fetched from GitHub
 * (they may have come from an older saved copy). Stats without a fetch time are trusted as they are.
 */
export function isFetchUsable(stats: { year: number; through: IsoDate; fetchedAt?: string }, now: Date): boolean {
  if (stats.fetchedAt === undefined) return true
  const storedAt = Date.parse(stats.fetchedAt)
  return Number.isFinite(storedAt) && assessFreshness({ year: stats.year, through: stats.through, storedAt }, now).usable
}

/** True while an entry may still be kept and used as a fallback. */
export function isRetained(storedAt: number, now: Date): boolean {
  const age = now.getTime() - storedAt
  return age >= 0 && age <= MAX_RETENTION_MS
}

export function assessFreshness(entry: FreshnessInput, now: Date): Freshness {
  const ageMs = now.getTime() - entry.storedAt
  if (ageMs < 0) return { usable: false, ageMs: 0, reason: 'future' }
  if (ageMs > MAX_RETENTION_MS) return { usable: false, ageMs, reason: 'expired' }
  const currentYear = now.getUTCFullYear()
  if (entry.year >= currentYear) {
    if (entry.through !== now.toISOString().slice(0, 10)) return { usable: false, ageMs, reason: 'new-day' }
    if (ageMs >= CURRENT_YEAR_MAX_AGE_MS) return { usable: false, ageMs, reason: 'too-old' }
    return { usable: true, ageMs }
  }
  if (entry.storedAt < Date.UTC(entry.year + 1, 0, 1) || entry.through !== `${entry.year}-12-31`) {
    return { usable: false, ageMs, reason: 'year-ended' }
  }
  if (ageMs >= PAST_YEAR_MAX_AGE_MS) return { usable: false, ageMs, reason: 'too-old' }
  return { usable: true, ageMs }
}
