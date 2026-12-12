/** Number/date formatting helpers. Dates are `YYYY-MM-DD` strings and are formatted in UTC so they never shift a day. */
import type { CommitSearchProgress } from '../data/types.ts'

const intFmt = new Intl.NumberFormat('en-US')
const compactFmt = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const

export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const

export function formatInt(n: number): string {
  return intFmt.format(Math.round(n))
}

export function formatCompact(n: number): string {
  return n < 10_000 ? formatInt(n) : compactFmt.format(n)
}

export function formatPercent(fraction: number, digits = 0): string {
  return `${(fraction * 100).toFixed(digits)}%`
}

export function formatSignedPercent(fraction: number): string {
  const pct = Math.round(fraction * 100)
  return `${pct > 0 ? '+' : ''}${pct}%`
}

function parseIso(date: string): Date {
  const [y = 1970, m = 1, d = 1] = date.slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

export function formatDate(date: string, style: 'long' | 'short' | 'monthDay' = 'long'): string {
  const d = parseIso(date)
  const opts: Intl.DateTimeFormatOptions =
    style === 'long'
      ? { month: 'long', day: 'numeric', year: 'numeric' }
      : style === 'short'
        ? { month: 'short', day: 'numeric', year: 'numeric' }
        : { month: 'long', day: 'numeric' }
  return new Intl.DateTimeFormat('en-US', { ...opts, timeZone: 'UTC' }).format(d)
}

const relativeFmt = new Intl.RelativeTimeFormat('en-US', { numeric: 'auto' })
const AGE_STEPS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['minute', 60_000],
  ['hour', 3_600_000],
  ['day', 86_400_000],
]

/** 0 -> "just now", 5 minutes -> "5 minutes ago", 26 hours -> "yesterday", 3 days -> "3 days ago". */
export function formatAge(ms: number): string {
  if (!(ms >= 60_000)) return 'just now'
  let unit: Intl.RelativeTimeFormatUnit = 'minute'
  let size = 60_000
  for (const [candidate, candidateSize] of AGE_STEPS) {
    if (ms >= candidateSize) [unit, size] = [candidate, candidateSize]
  }
  return relativeFmt.format(-Math.floor(ms / size), unit)
}

/** Epoch milliseconds -> "Mar 12, 2026, 3:04 PM" in the visitor's time zone. */
export function formatTimestamp(ms: number): string {
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(ms)
}

export function weekdayOf(date: string): number {
  return parseIso(date).getUTCDay()
}

/** 0 -> "12 AM", 13 -> "1 PM". */
export function hourLabel(hour: number): string {
  const h = ((Math.round(hour) % 24) + 24) % 24
  const suffix = h < 12 ? 'AM' : 'PM'
  return `${h % 12 === 0 ? 12 : h % 12} ${suffix}`
}

/** Human duration for PR lifetimes: "9 minutes", "5 hours", "3 days", "11 weeks". */
export function formatHours(hours: number): string {
  const minutes = hours * 60
  if (minutes < 1) return 'under a minute'
  if (minutes < 90) return `${Math.round(minutes)} minute${Math.round(minutes) === 1 ? '' : 's'}`
  if (hours < 48) return `${Math.round(hours)} hours`
  const days = hours / 24
  if (days < 14) return `${Math.round(days)} days`
  if (days < 70) return `${Math.round(days / 7)} weeks`
  return `${Math.round(days)} days`
}

export function plural(n: number, one: string, many: string = `${one}s`): string {
  return n === 1 ? one : many
}

export function formatCommitSearch({ checked, totalMatches, distinct, state, estimate }: CommitSearchProgress): string {
  const commits = `${formatInt(distinct)} distinct ${plural(distinct, 'commit')}`
  if (state === 'unavailable') return 'Commit count unavailable'
  if (state === 'partial') return `Commit search incomplete · at least ${commits} found`
  if (state === 'complete') return `Found ${commits}`
  if (state === 'estimated') {
    const projected = estimate ?? distinct
    return `Estimated about ${formatInt(projected)} ${plural(projected, 'commit')} · ${formatInt(checked)} ${plural(checked, 'match', 'matches')} checked`
  }
  const of = totalMatches === null ? '' : ` of ${formatInt(totalMatches)}`
  return `Checked ${formatInt(checked)}${of} ${plural(totalMatches ?? checked, 'match', 'matches')} · ${commits} found so far`
}

/** Estimates under this are not worth announcing. */
const MIN_TIME_LEFT_SECONDS = 20

/** A coarse "about 3 minutes left", or null when the wait is short or still unknown. Coarse so it does not flicker. */
export function formatTimeLeft(seconds: number | null | undefined): string | null {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < MIN_TIME_LEFT_SECONDS) return null
  if (seconds < 50) return 'under a minute left'
  const minutes = Math.max(1, Math.round(seconds / 60))
  return minutes === 1 ? 'about a minute left' : `about ${minutes} minutes left`
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n))
}

/** Format epoch seconds as a local time such as "3:42 PM". */
export function formatClock(epochSeconds: number): string {
  return new Date(epochSeconds * 1000).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
}

/** "12s", "3m 05s". */
export function formatCountdown(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  return `${m}m ${String(s % 60).padStart(2, '0')}s`
}
