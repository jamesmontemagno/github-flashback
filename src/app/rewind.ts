/** The "rewind" counter on loading screens: a date that runs backward from Dec 31 to Jan 1 as the load progresses. */

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'] as const

const clamp01 = (n: number): number => Math.min(1, Math.max(0, Number.isFinite(n) ? n : 0))

/** Number of days in a calendar year. */
export function daysInYear(year: number): number {
  return (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / 86_400_000
}

export interface RewindDate {
  month: number
  day: number
  /** `DEC 31` style label, uppercase, zero-padded day. */
  label: string
}

/** The date shown at `fraction` (0..1) of the load: Dec 31 at 0, Jan 1 at 1. Never leaves the year. */
export function rewindDate(fraction: number, year: number): RewindDate {
  const last = daysInYear(year) - 1
  const offset = Math.round((1 - clamp01(fraction)) * last)
  const date = new Date(Date.UTC(year, 0, 1 + offset))
  const month = date.getUTCMonth()
  const day = date.getUTCDate()
  return { month, day, label: `${MONTHS[month]} ${String(day).padStart(2, '0')}` }
}
