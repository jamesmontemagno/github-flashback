/** Date helpers. Everything is UTC and works on `YYYY-MM-DD` strings. */
import type { IsoDate } from '../stats/types.ts'
import { InvalidYearError } from './errors.ts'

const DAY_MS = 86_400_000
const FIRST_GITHUB_YEAR = 2008

export interface DateSpan {
  from: IsoDate
  to: IsoDate
}

function toMs(date: IsoDate): number {
  const [y, m, d] = date.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

function fromMs(ms: number): IsoDate {
  return new Date(ms).toISOString().slice(0, 10)
}

export function addDays(date: IsoDate, days: number): IsoDate {
  return fromMs(toMs(date) + days * DAY_MS)
}

/** Whole days from `a` to `b` (b - a). */
export function daysBetween(a: IsoDate, b: IsoDate): number {
  return Math.round((toMs(b) - toMs(a)) / DAY_MS)
}

/** UTC calendar date of an instant. Offsets in the timestamp are honoured, then normalised to UTC. */
export function utcDate(timestamp: string): IsoDate | null {
  const ms = Date.parse(timestamp)
  return Number.isNaN(ms) ? null : fromMs(ms)
}

export function yearStart(year: number): IsoDate {
  return `${year}-01-01`
}

/** Today (UTC) for the current year, Dec 31 for past years. */
export function throughFor(year: number, now: Date): IsoDate {
  const currentYear = now.getUTCFullYear()
  if (!Number.isInteger(year) || year < FIRST_GITHUB_YEAR || year > currentYear) throw new InvalidYearError(year)
  return year === currentYear ? now.toISOString().slice(0, 10) : `${year}-12-31`
}

/** GitHub search date range, e.g. `2026-01-01..2026-12-03`. */
export function rangeQuery(span: DateSpan): string {
  return `${span.from}..${span.to}`
}

/**
 * Splits `from..to` into at most `parts` contiguous, equally sized, inclusive spans
 * (fewer when there are fewer days than parts). Spans never overlap, so per-span search totals add up.
 */
export function splitSpan(span: DateSpan, parts: number): DateSpan[] {
  const total = daysBetween(span.from, span.to) + 1
  const count = Math.max(1, Math.min(parts, total))
  const base = Math.floor(total / count)
  const extra = total % count
  const spans: DateSpan[] = []
  let cursor = span.from
  for (let i = 0; i < count; i++) {
    const length = base + (i < extra ? 1 : 0)
    const to = addDays(cursor, length - 1)
    spans.push({ from: cursor, to })
    cursor = addDays(to, 1)
  }
  return spans
}

/** Every date from `from` to `to`, inclusive. */
export function eachDay(span: DateSpan): IsoDate[] {
  const days: IsoDate[] = []
  const end = toMs(span.to)
  for (let ms = toMs(span.from); ms <= end; ms += DAY_MS) days.push(fromMs(ms))
  return days
}
