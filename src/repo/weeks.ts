/**
 * Week bucketing shared by the collector (to decide which endpoints are worth a request) and `computeRepoStats`.
 *
 * GitHub's statistics endpoints report Sunday-start weeks. A week belongs to the year that holds its middle day
 * (Wednesday), so every week lands in exactly one year: year-over-year totals never double count a week, and a year
 * has 52 or 53 weeks.
 */
import { addDays, daysBetween } from '../data/dates.ts'
import type { IsoDate } from '../stats/types.ts'

export const isoOfSeconds = (seconds: number): IsoDate => new Date(seconds * 1000).toISOString().slice(0, 10)

export const isoOfMs = (ms: number): IsoDate => new Date(ms).toISOString().slice(0, 10)

/** 0 = Sunday. */
export function weekdayOfIso(date: IsoDate): number {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number]
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

/** The Sunday on or before `date`. */
export const sundayOf = (date: IsoDate): IsoDate => addDays(date, -weekdayOfIso(date))

export const yearOfIso = (date: IsoDate): number => Number(date.slice(0, 4))

/** Sunday-start weeks of `year`, up to and including the week that starts on or before `through`. */
export function yearWeekStarts(year: number, through: IsoDate): IsoDate[] {
  const starts: IsoDate[] = []
  let cursor = sundayOf(`${year}-01-01`)
  if (yearOfIso(addDays(cursor, 3)) < year) cursor = addDays(cursor, 7)
  while (cursor <= through && yearOfIso(addDays(cursor, 3)) === year) {
    starts.push(cursor)
    cursor = addDays(cursor, 7)
  }
  return starts
}

/** Whole weeks between two Sundays. */
export const weeksBetween = (a: IsoDate, b: IsoDate): number => Math.round(daysBetween(a, b) / 7)

/** The Sunday that starts the oldest of the 52 weeks `stats/commit_activity` returns on `today`. */
export const commitActivityWindowStart = (today: IsoDate): IsoDate => addDays(sundayOf(today), -51 * 7)
