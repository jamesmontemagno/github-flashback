/**
 * Calendar-date helpers that treat `YYYY-MM-DD` strings as plain calendar dates (UTC arithmetic on the
 * parts), so results never drift with the viewer's timezone or DST.
 */
import type { IsoDate } from '../types.ts'

export const MS_PER_DAY = 86_400_000

export interface DateParts {
  year: number
  /** 1-12 */
  month: number
  day: number
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})/

/** Parses the leading `YYYY-MM-DD` of an ISO date or timestamp. Returns null when it does not look like one. */
export function parseIsoDate(iso: string): DateParts | null {
  const m = ISO_DATE.exec(iso)
  if (!m) return null
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  return { year, month, day }
}

export function toUtcMs(iso: string): number {
  const p = parseIsoDate(iso)
  return p ? Date.UTC(p.year, p.month - 1, p.day) : Number.NaN
}

export function isoFromUtcMs(ms: number): IsoDate {
  return new Date(ms).toISOString().slice(0, 10)
}

export function isoFromParts(year: number, month: number, day: number): IsoDate {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

export function addDays(iso: string, days: number): IsoDate {
  return isoFromUtcMs(toUtcMs(iso) + days * MS_PER_DAY)
}

/** Whole days from `a` to `b` (b - a). */
export function dayDiff(a: string, b: string): number {
  return Math.round((toUtcMs(b) - toUtcMs(a)) / MS_PER_DAY)
}

/** 0 = Sunday .. 6 = Saturday */
export function weekdayOf(iso: string): number {
  return new Date(toUtcMs(iso)).getUTCDay()
}

/** Monday of the Mon-Sun week containing `iso`. */
export function mondayOf(iso: string): IsoDate {
  const sinceMonday = (weekdayOf(iso) + 6) % 7
  return addDays(iso, -sinceMonday)
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}

export function daysInYear(year: number): number {
  return isLeapYear(year) ? 366 : 365
}
