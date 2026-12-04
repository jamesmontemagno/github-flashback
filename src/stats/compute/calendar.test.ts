import { describe, expect, it } from 'vitest'
import type { DayCount } from '../types.ts'
import { computeCalendar, currentStreakOf, longestRun, normalizeDays } from './calendar.ts'
import { makeCalendarDays } from './fixtures.ts'

const year = 2025
const through = '2025-12-31'

function calendarFor(countFor: (date: string) => number, opts: { year?: number; through?: string; partial?: boolean } = {}) {
  const y = opts.year ?? year
  const t = opts.through ?? `${y}-12-31`
  return computeCalendar({
    year: y,
    through: t,
    days: makeCalendarDays(y, t, (date) => countFor(date)),
    source: 'jogruber',
    isPartialYear: opts.partial ?? false,
  })
}

describe('computeCalendar streaks', () => {
  it('handles an all-zero year', () => {
    const cal = calendarFor(() => 0)
    expect(cal.total).toBe(0)
    expect(cal.activeDays).toBe(0)
    expect(cal.busiestDay).toBeNull()
    expect(cal.busiestMonth).toBeNull()
    expect(cal.busiestWeekday).toBeNull()
    expect(cal.busiestWeek).toBeNull()
    expect(cal.longestStreak).toEqual({ days: 0, start: null, end: null })
    expect(cal.currentStreak).toEqual({ days: 0, start: null, end: null })
    expect(cal.quietestStretch).toEqual({ days: 365, start: '2025-01-01', end: '2025-12-31' })
    expect(cal.weekendShare).toBe(0)
  })

  it('handles an all-active year (and counts the leap day)', () => {
    const cal = calendarFor(() => 1)
    expect(cal.longestStreak).toEqual({ days: 365, start: '2025-01-01', end: '2025-12-31' })
    expect(cal.currentStreak).toEqual({ days: 365, start: '2025-01-01', end: '2025-12-31' })
    expect(cal.quietestStretch.days).toBe(0)

    const leap = calendarFor(() => 1, { year: 2024 })
    expect(leap.days).toHaveLength(366)
    expect(leap.longestStreak.days).toBe(366)
  })

  it('ignores days outside the stats year so streaks never cross the year boundary', () => {
    const inYear = makeCalendarDays(2025, '2025-12-31', (d) => (d >= '2025-12-30' ? 3 : 0))
    const nextYear: DayCount[] = ['2026-01-01', '2026-01-02', '2026-01-03'].map((date) => ({ date, count: 5, level: 4 }))
    const cal = computeCalendar({
      year: 2025,
      through: '2026-01-03',
      days: [...inYear, ...nextYear],
      source: 'jogruber',
      isPartialYear: false,
    })
    expect(cal.days).toHaveLength(365)
    expect(cal.days.at(-1)?.date).toBe('2025-12-31')
    expect(cal.longestStreak).toEqual({ days: 2, start: '2025-12-30', end: '2025-12-31' })
    expect(cal.total).toBe(6)
  })

  it('treats a streak that starts on January 1 correctly', () => {
    const cal = calendarFor((d) => (d <= '2025-01-04' ? 2 : 0))
    expect(cal.longestStreak).toEqual({ days: 4, start: '2025-01-01', end: '2025-01-04' })
    expect(cal.currentStreak.days).toBe(0)
  })

  it('lets an empty "today" keep the current streak alive only in a partial year', () => {
    const active = (d: string) => (d >= '2026-02-01' && d <= '2026-02-09' ? 1 : 0)
    const partial = calendarFor(active, { year: 2026, through: '2026-02-10', partial: true })
    expect(partial.currentStreak).toEqual({ days: 9, start: '2026-02-01', end: '2026-02-09' })

    const complete = calendarFor(active, { year: 2026, through: '2026-02-10', partial: false })
    expect(complete.currentStreak.days).toBe(0)
  })

  it('breaks streak ties by choosing the earliest run and finds the longest quiet stretch', () => {
    const cal = calendarFor((d) => ((d >= '2025-02-01' && d <= '2025-02-03') || (d >= '2025-06-01' && d <= '2025-06-03') ? 1 : 0))
    expect(cal.longestStreak).toEqual({ days: 3, start: '2025-02-01', end: '2025-02-03' })
    expect(cal.quietestStretch).toEqual({ days: 211, start: '2025-06-04', end: '2025-12-31' })
  })

  it('exposes the run helpers directly', () => {
    const days = makeCalendarDays(2025, '2025-01-06', (d) => (d === '2025-01-03' ? 0 : 1))
    expect(longestRun(days, (d) => d.count > 0)).toEqual({ days: 3, start: '2025-01-04', end: '2025-01-06' })
    expect(currentStreakOf([], true)).toEqual({ days: 0, start: null, end: null })
    expect(normalizeDays(2025, '2025-01-03', [])).toHaveLength(3)
  })
})

describe('computeCalendar busiest periods', () => {
  it('picks the earliest day when counts tie', () => {
    const cal = calendarFor((d) => (d === '2025-05-20' || d === '2025-03-14' || d === '2025-09-01' ? 9 : 1))
    expect(cal.busiestDay).toEqual({ date: '2025-03-14', count: 9 })
  })

  it('picks the lowest month and weekday index on ties', () => {
    const cal = calendarFor((d) => (d === '2025-04-02' || d === '2025-07-09' ? 5 : 0)) // both Wednesdays
    expect(cal.busiestMonth).toEqual({ month: 3, count: 5 })
    expect(cal.busiestWeekday).toEqual({ weekday: 3, count: 10 })
  })

  it('aggregates by month and weekday', () => {
    const cal = calendarFor((d) => (d === '2025-01-05' ? 4 : d === '2025-12-25' ? 6 : 0)) // Sunday, Thursday
    expect(cal.byMonth).toHaveLength(12)
    expect(cal.byMonth[0]).toBe(4)
    expect(cal.byMonth[11]).toBe(6)
    expect(cal.byWeekday).toHaveLength(7)
    expect(cal.byWeekday[0]).toBe(4)
    expect(cal.byWeekday[4]).toBe(6)
    expect(cal.weekendShare).toBeCloseTo(0.4, 10)
  })

  it('reports the busiest Monday-to-Sunday week, clamped to Jan 1 when that week began in the previous December', () => {
    const cal = calendarFor((d) => (d === '2025-01-01' || d === '2025-01-02' ? 10 : 1))
    expect(cal.busiestWeek).toEqual({ start: '2025-01-01', count: 23 })
  })

  it('does not drift with the viewer timezone: dates are plain calendar strings', () => {
    const cal = calendarFor((d) => (d === '2025-03-09' || d === '2025-11-02' ? 7 : 0)) // US DST change days
    expect(cal.busiestDay?.date).toBe('2025-03-09')
    expect(cal.byWeekday[0]).toBe(14)
  })
})

describe('computeCalendar holidays', () => {
  it('reports the fixed holidays with their counts, including zeros', () => {
    const cal = calendarFor((d) => (d === '2025-12-25' ? 3 : d === '2025-01-01' ? 1 : 0))
    const byLabel = new Map(cal.holidayContributions.map((h) => [h.label, h]))
    expect(byLabel.get('Christmas Day')).toEqual({ date: '2025-12-25', label: 'Christmas Day', count: 3 })
    expect(byLabel.get("New Year's Day")?.count).toBe(1)
    expect(byLabel.get('Christmas Eve')?.count).toBe(0)
    expect(byLabel.get("Programmers' Day")?.date).toBe('2025-09-13')
    expect(byLabel.has('Leap Day')).toBe(false)
    expect(cal.holidayContributions.map((h) => h.date)).toEqual([...cal.holidayContributions.map((h) => h.date)].sort())
  })

  it('includes Leap Day in leap years and only covers holidays inside the covered range', () => {
    const leap = calendarFor(() => 1, { year: 2024 })
    expect(leap.holidayContributions.find((h) => h.label === 'Leap Day')?.date).toBe('2024-02-29')
    expect(leap.holidayContributions.find((h) => h.label === "Programmers' Day")?.date).toBe('2024-09-12')

    const early = calendarFor(() => 1, { year: 2026, through: '2026-02-20', partial: true })
    expect(early.holidayContributions.map((h) => h.label)).toEqual(["New Year's Day", "Valentine's Day"])
  })
})

describe('computeCalendar partial coverage', () => {
  it('densifies a series with gaps and clamps to `through`', () => {
    const cal = computeCalendar({
      year: 2025,
      through,
      days: [{ date: '2025-01-03', count: 2, level: 2 }],
      source: 'search-fallback',
      isPartialYear: false,
    })
    expect(cal.source).toBe('search-fallback')
    expect(cal.days).toHaveLength(365)
    expect(cal.activeDays).toBe(1)
    expect(cal.total).toBe(2)
  })
})
