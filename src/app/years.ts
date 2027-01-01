/** Year picker helpers. GitHub launched in 2008; the picker offers the most recent six years. */

export const FIRST_GITHUB_YEAR = 2008
export const YEAR_OPTION_COUNT = 6

export function currentYear(now: Date = new Date()): number {
  return now.getFullYear()
}

export function defaultYear(now: Date = new Date()): number {
  const year = currentYear(now)
  return now.getMonth() === 0 ? Math.max(FIRST_GITHUB_YEAR, year - 1) : year
}

/** Most recent years first, e.g. [2026, 2025, 2024, 2023, 2022, 2021]. */
export function yearOptions(now: Date = new Date(), count: number = YEAR_OPTION_COUNT): number[] {
  const latest = currentYear(now)
  const years: number[] = []
  for (let y = latest; y > latest - count && y >= FIRST_GITHUB_YEAR; y--) years.push(y)
  return years
}

/** Returns a valid in-range integer year or null. */
export function normalizeYear(raw: string | number | null | undefined, now: Date = new Date()): number | null {
  if (raw === null || raw === undefined || raw === '') return null
  const n = typeof raw === 'number' ? raw : /^\d{4}$/.test(raw.trim()) ? Number(raw.trim()) : Number.NaN
  if (!Number.isInteger(n)) return null
  if (n < FIRST_GITHUB_YEAR || n > currentYear(now)) return null
  return n
}
