/**
 * Contribution calendar.
 *
 * Default source: a calendar rebuilt from the dated commits, pull requests and issues fetched from GitHub's own
 * APIs (see `fallbackDays`). It is a lower bound: a day only shows what we actually saw on it.
 *
 * Opt-in source: github-contributions-api.jogruber.de, a THIRD-PARTY community service (not GitHub) that reads the
 * public contribution graph, so it has the exact per-day counts. It receives the GitHub username (and nothing else:
 * no token, no cookies) from the visitor's browser, so it is only ever called after the visitor chose "Use the exact
 * calendar" for that run. A token's GraphQL calendar (`boost.ts`) is the other exact source.
 */
import type { GitHubClient } from '../client.ts'
import { eachDay, utcDate, type DateSpan } from '../dates.ts'
import { AbortedError } from '../errors.ts'
import { expectArray, expectRecord, isRecord, num, str } from '../json.ts'
import type { DayCount } from '../../stats/types.ts'

export const CALENDAR_ORIGIN = 'https://github-contributions-api.jogruber.de'

interface CalendarPayload {
  /** Contribution totals keyed by year, as reported by the service. */
  totals: Map<string, number>
  days: Map<string, { count: number; level: number }>
}

function parsePayload(json: unknown): CalendarPayload {
  const root = expectRecord(json, 'calendar')
  const entries = expectArray(root.contributions, 'contributions')
  if (entries.length === 0) throw new TypeError('empty calendar')
  const days = new Map<string, { count: number; level: number }>()
  for (const entry of entries) {
    if (!isRecord(entry)) continue
    const date = str(entry.date)
    if (date) days.set(date, { count: num(entry.count), level: num(entry.level) })
  }
  const totals = new Map<string, number>()
  if (isRecord(root.total)) {
    for (const [year, value] of Object.entries(root.total)) totals.set(year, num(value))
  }
  return { totals, days }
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

export interface JogruberCalendar {
  days: DayCount[]
  previousYearTotal: number | null
}

/** Returns `null` when the service is unavailable or returned something unusable (caller falls back). */
export async function fetchJogruberCalendar(
  client: GitHubClient,
  login: string,
  year: number,
  span: DateSpan,
): Promise<JogruberCalendar | null> {
  const url = (y: number) => `${CALENDAR_ORIGIN}/v4/${encodeURIComponent(login)}?y=${y}`
  const [current, previous] = await Promise.allSettled([
    client.getExternal(url(year), parsePayload),
    client.getExternal(url(year - 1), parsePayload),
  ])
  for (const result of [current, previous]) {
    if (result.status === 'rejected' && result.reason instanceof AbortedError) throw result.reason
  }
  if (current.status === 'rejected') return null
  const previousYearTotal = previous.status === 'fulfilled' ? (previous.value.totals.get(String(year - 1)) ?? null) : null
  return { days: normaliseDays(current.value.days, span), previousYearTotal }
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