/**
 * Contribution calendar.
 *
 * The public profile graph and signed-in GraphQL calendar go through `normaliseDays`. Without either, `fallbackDays`
 * rebuilds a lower bound from the dated commits, pull requests, and issues returned by GitHub Search.
 */
import { eachDay, utcDate, type DateSpan } from '../dates.ts'
import { isRecord, strOr } from '../json.ts'
import type { DayCount } from '../../stats/types.ts'

export const CALENDAR_FIELDS = 'totalContributions weeks{ contributionDays{ date contributionCount contributionLevel } }'

const LEVELS: Record<string, number> = {
  NONE: 0,
  FIRST_QUARTILE: 1,
  SECOND_QUARTILE: 2,
  THIRD_QUARTILE: 3,
  FOURTH_QUARTILE: 4,
}

/** Only use GitHub's total if every requested date is present once and the daily counts agree. */
export function parseGraphqlCalendar(value: unknown, span: DateSpan): DayCount[] | null {
  if (!isRecord(value) || !Array.isArray(value.weeks)) return null
  const days = new Map<string, { count: number; level: number }>()
  let sum = 0
  for (const week of value.weeks) {
    if (!isRecord(week) || !Array.isArray(week.contributionDays)) return null
    for (const day of week.contributionDays) {
      if (!isRecord(day)) return null
      const { date, contributionCount: count } = day
      if (typeof date !== 'string' || days.has(date) || typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) return null
      days.set(date, { count, level: LEVELS[strOr(day.contributionLevel, '')] ?? 0 })
      sum += count
    }
  }
  const dates = eachDay(span)
  if (sum !== value.totalContributions || days.size !== dates.length || !dates.every((date) => days.has(date))) return null
  return normaliseDays(days, span)
}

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