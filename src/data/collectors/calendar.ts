/**
 * Contribution calendar.
 *
 * Default source: a calendar rebuilt from the dated commits, pull requests, and issues fetched from GitHub's own
 * APIs (see `fallbackDays`). It is a lower bound: a day only shows what we actually saw on it. A token's GraphQL
 * calendar (`boost.ts`) is the exact source and goes through `normaliseDays`.
 */
import { eachDay, utcDate, type DateSpan } from '../dates.ts'
import type { DayCount } from '../../stats/types.ts'

const clampLevel = (level: number): DayCount['level'] =>
  level >= 4 ? 4 : level >= 3 ? 3 : level >= 2 ? 2 : level >= 1 ? 1 : 0

/** One entry for every day of `span`: gaps become zeros, days outside the span (the future) are dropped. */
export function normaliseDays(days: Map<string, { count: number; level: number }>, span: DateSpan): DayCount[] {
  return eachDay(span).map((date) => {
    const entry = days.get(date)
    return entry ? { date, count: Math.max(0, entry.count), level: clampLevel(entry.level) } : { date, count: 0, level: 0 }
  })
}

/**
 * A lower-bound calendar built from real dated events (commit/PR/issue timestamps we already fetched).
 * Counts are NOT redistributed or estimated: a day only shows what we actually saw on it. Heatmap levels scale
 * against the busiest observed day.
 */
export function fallbackDays(span: DateSpan, timestamps: string[]): DayCount[] {
  const perDay = new Map<string, number>()
  for (const timestamp of timestamps) {
    const date = utcDate(timestamp)
    if (date && date >= span.from && date <= span.to) perDay.set(date, (perDay.get(date) ?? 0) + 1)
  }
  const max = Math.max(0, ...perDay.values())
  return eachDay(span).map((date) => {
    const count = perDay.get(date) ?? 0
    return { date, count, level: count === 0 ? 0 : clampLevel(Math.ceil((4 * count) / max)) }
  })
}