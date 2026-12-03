const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const DAY_MS = 86_400_000

export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const match = DATE_RE.exec(value)
  if (!match) return false
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

function dayNumber(date: string): number {
  const [y = 1970, m = 1, d = 1] = date.split('-').map(Number)
  return Date.UTC(y, m - 1, d) / DAY_MS
}

/** Longest run of consecutive calendar days in a sorted list of `YYYY-MM-DD` strings. */
export function longestStreakOf(sortedDates: readonly string[]): { days: number; start: string; end: string } | null {
  let best: { days: number; start: string; end: string } | null = null
  let runStart = 0
  for (let i = 0; i < sortedDates.length; i++) {
    const date = sortedDates[i] as string
    const previous = sortedDates[i - 1]
    if (previous === undefined || dayNumber(date) - dayNumber(previous) !== 1) runStart = i
    const days = i - runStart + 1
    if (!best || days > best.days) best = { days, start: sortedDates[runStart] as string, end: date }
  }
  return best
}
