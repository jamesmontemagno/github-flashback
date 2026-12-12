/**
 * Calendar-derived stats (busiest day/month/weekday/week, streaks, quiet stretch, holidays).
 * Works on the contribution calendar only: days are normalised to a dense Jan 1 .. `through` series first,
 * so gaps or days past `through` in the source can never skew streaks.
 */
import type { CalendarStats, DayCount, IsoDate, StreakInfo } from '../types.ts'
import { addDays, dayDiff, isLeapYear, isoFromParts, mondayOf, weekdayOf } from './dates.ts'

export interface CalendarInput {
  year: number
  through: IsoDate
  days: readonly DayCount[]
  source: CalendarStats['source']
  /** The search fallback was built from only part of the year's dated activity. */
  partial?: boolean
  /** When true, a zero-contribution final day ("today") does not break the current streak. */
  isPartialYear: boolean
}

const EMPTY_STREAK: StreakInfo = { days: 0, start: null, end: null }

/** Dense series from Jan 1 through `through` (clamped to the year); missing days become zero days. */
export function normalizeDays(year: number, through: IsoDate, days: readonly DayCount[]): DayCount[] {
  const start = isoFromParts(year, 1, 1)
  const yearEnd = isoFromParts(year, 12, 31)
  const last = through > yearEnd ? yearEnd : through
  const length = Math.max(0, dayDiff(start, last) + 1)
  const byDate = new Map<string, DayCount>()
  for (const d of days) byDate.set(d.date, d)
  const out: DayCount[] = []
  for (let i = 0; i < length; i++) {
    const date = addDays(start, i)
    const src = byDate.get(date)
    const count = src && Number.isFinite(src.count) ? Math.max(0, Math.round(src.count)) : 0
    out.push({ date, count, level: count > 0 ? (src?.level ? src.level : 1) : 0 })
  }
  return out
}

/** Longest run of days matching `pred`. Ties go to the earliest run. */
export function longestRun(days: readonly DayCount[], pred: (d: DayCount) => boolean): StreakInfo {
  let best: StreakInfo = EMPTY_STREAK
  let runStart = -1
  for (let i = 0; i <= days.length; i++) {
    const inRun = i < days.length && pred(days[i] as DayCount)
    if (inRun && runStart < 0) runStart = i
    if (!inRun && runStart >= 0) {
      const length = i - runStart
      if (length > best.days) {
        best = { days: length, start: (days[runStart] as DayCount).date, end: (days[i - 1] as DayCount).date }
      }
      runStart = -1
    }
  }
  return best
}

/** The active streak ending on the last day (or the day before when the final day is still "today" and empty). */
export function currentStreakOf(days: readonly DayCount[], isPartialYear: boolean): StreakInfo {
  let end = days.length - 1
  if (end >= 0 && (days[end] as DayCount).count === 0 && isPartialYear) end -= 1
  let i = end
  while (i >= 0 && (days[i] as DayCount).count > 0) i--
  const length = end - i
  if (length <= 0) return EMPTY_STREAK
  return { days: length, start: (days[i + 1] as DayCount).date, end: (days[end] as DayCount).date }
}

interface HolidayDef {
  label: string
  month: number
  day: number
}

function holidayDefs(year: number): HolidayDef[] {
  const defs: HolidayDef[] = [
    { label: "New Year's Day", month: 1, day: 1 },
    { label: "Valentine's Day", month: 2, day: 14 },
    { label: 'Pi Day', month: 3, day: 14 },
    { label: 'Halloween', month: 10, day: 31 },
    // The 256th day of the year.
    { label: "Programmers' Day", month: 9, day: isLeapYear(year) ? 12 : 13 },
    { label: 'Christmas Eve', month: 12, day: 24 },
    { label: 'Christmas Day', month: 12, day: 25 },
    { label: "New Year's Eve", month: 12, day: 31 },
  ]
  if (isLeapYear(year)) defs.push({ label: 'Leap Day', month: 2, day: 29 })
  return defs
}

function holidayContributions(year: number, days: readonly DayCount[]): CalendarStats['holidayContributions'] {
  const byDate = new Map(days.map((d) => [d.date, d.count]))
  return holidayDefs(year)
    .map((h) => ({ date: isoFromParts(year, h.month, h.day), label: h.label }))
    .filter((h) => byDate.has(h.date))
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .map((h) => ({ ...h, count: byDate.get(h.date) ?? 0 }))
}

/** Index of the first maximum (earliest wins ties), or -1 when every value is 0. */
function argMax(values: readonly number[]): number {
  let bestIndex = -1
  let best = 0
  for (let i = 0; i < values.length; i++) {
    const v = values[i] as number
    if (v > best) {
      best = v
      bestIndex = i
    }
  }
  return bestIndex
}

export function computeCalendar(input: CalendarInput): CalendarStats {
  const days = normalizeDays(input.year, input.through, input.days)

  const byMonth = new Array<number>(12).fill(0)
  const byWeekday = new Array<number>(7).fill(0)
  const byWeek = new Map<IsoDate, number>()
  let total = 0
  let activeDays = 0
  let busiestDay: CalendarStats['busiestDay'] = null

  for (const d of days) {
    total += d.count
    if (d.count > 0) activeDays++
    const month = Number(d.date.slice(5, 7)) - 1
    const weekday = weekdayOf(d.date)
    byMonth[month] = (byMonth[month] as number) + d.count
    byWeekday[weekday] = (byWeekday[weekday] as number) + d.count
    const monday = mondayOf(d.date)
    byWeek.set(monday, (byWeek.get(monday) ?? 0) + d.count)
    if (d.count > 0 && (busiestDay === null || d.count > busiestDay.count)) {
      busiestDay = { date: d.date, count: d.count }
    }
  }

  const monthIndex = argMax(byMonth)
  const weekdayIndex = argMax(byWeekday)

  // Weeks are Mon-Sun; `start` is that Monday, clamped to Jan 1 so the first week never reports the previous December.
  const firstDay = days[0]?.date
  let busiestWeek: CalendarStats['busiestWeek'] = null
  for (const [monday, count] of byWeek) {
    const start = firstDay && monday < firstDay ? firstDay : monday
    if (count > 0 && (busiestWeek === null || count > busiestWeek.count)) busiestWeek = { start, count }
  }

  return {
    days,
    source: input.source,
    ...(input.partial && input.source === 'search-fallback' ? { partial: true as const } : {}),
    total,
    activeDays,
    busiestDay,
    busiestMonth: monthIndex < 0 ? null : { month: monthIndex, count: byMonth[monthIndex] as number },
    busiestWeekday: weekdayIndex < 0 ? null : { weekday: weekdayIndex, count: byWeekday[weekdayIndex] as number },
    busiestWeek,
    longestStreak: longestRun(days, (d) => d.count > 0),
    currentStreak: currentStreakOf(days, input.isPartialYear),
    quietestStretch: longestRun(days, (d) => d.count === 0),
    byMonth,
    byWeekday,
    weekendShare: total > 0 ? ((byWeekday[0] as number) + (byWeekday[6] as number)) / total : 0,
    holidayContributions: holidayContributions(input.year, days),
  }
}
