import { describe, expect, it } from 'vitest'
import {
  formatCompact,
  formatDateWithYear,
  formatDurationHours,
  formatLongDate,
  formatNumber,
  formatPercent,
  formatShortDate,
  formatWeekdayDate,
  hourLabel,
  monthName,
  ordinal,
  plural,
  weekdayName,
} from './format.ts'

describe('formatNumber', () => {
  it('groups thousands (en-US) and rounds to whole numbers', () => {
    expect(formatNumber(0)).toBe('0')
    expect(formatNumber(999)).toBe('999')
    expect(formatNumber(1234)).toBe('1,234')
    expect(formatNumber(1234567.5)).toBe('1,234,568')
    expect(formatNumber(999.5)).toBe('1,000')
  })

  it('never prints "-0" or NaN', () => {
    expect(formatNumber(-0.4)).toBe('0')
    expect(formatNumber(Number.NaN)).toBe('0')
    expect(formatNumber(Number.POSITIVE_INFINITY)).toBe('0')
  })
})

describe('formatCompact', () => {
  it('uses K/M/B with one decimal below 10 of a unit', () => {
    expect(formatCompact(0)).toBe('0')
    expect(formatCompact(950)).toBe('950')
    expect(formatCompact(1000)).toBe('1K')
    expect(formatCompact(1234)).toBe('1.2K')
    expect(formatCompact(12_345)).toBe('12K')
    expect(formatCompact(3_400_000)).toBe('3.4M')
    expect(formatCompact(2_000_000_000)).toBe('2B')
  })

  it('promotes to the next unit instead of printing "1000K"', () => {
    expect(formatCompact(999_950)).toBe('1M')
    expect(formatCompact(999_499)).toBe('999K')
    expect(formatCompact(9_999)).toBe('10K')
  })

  it('handles negatives and non-finite input', () => {
    expect(formatCompact(-1500)).toBe('-1.5K')
    expect(formatCompact(Number.NaN)).toBe('0')
  })
})

describe('formatPercent', () => {
  it('formats a 0..1 ratio', () => {
    expect(formatPercent(0.342)).toBe('34%')
    expect(formatPercent(0.3333, 1)).toBe('33.3%')
    expect(formatPercent(0)).toBe('0%')
    expect(formatPercent(1)).toBe('100%')
    expect(formatPercent(1.5)).toBe('150%')
  })

  it('rounds halves up despite binary float noise', () => {
    expect(formatPercent(0.125)).toBe('13%')
    expect(formatPercent(0.345)).toBe('35%')
    expect(formatPercent(0.0005, 1)).toBe('0.1%')
  })

  it('is safe for NaN and silly digit counts', () => {
    expect(formatPercent(Number.NaN)).toBe('0%')
    expect(formatPercent(0.5, -3)).toBe('50%')
    expect(formatPercent(0.5, 2)).toBe('50.00%')
  })
})

describe('dates (UTC calendar strings, parsed by parts)', () => {
  it('formats long, short, and with-year', () => {
    expect(formatLongDate('2025-03-14')).toBe('March 14')
    expect(formatLongDate('2025-12-01')).toBe('December 1')
    expect(formatShortDate('2025-03-14')).toBe('Mar 14')
    expect(formatDateWithYear('2025-03-14')).toBe('March 14, 2025')
  })

  it('does not drift across DST transitions or year boundaries', () => {
    expect(formatLongDate('2025-03-09')).toBe('March 9')
    expect(formatLongDate('2025-11-02')).toBe('November 2')
    expect(formatLongDate('2026-01-01')).toBe('January 1')
    expect(formatLongDate('2025-12-31')).toBe('December 31')
    expect(formatWeekdayDate('2025-03-09')).toBe('Sunday, March 9')
    expect(formatWeekdayDate('2025-11-02')).toBe('Sunday, November 2')
    expect(formatWeekdayDate('2025-03-14')).toBe('Friday, March 14')
  })

  it('returns the input unchanged when it is not a date', () => {
    expect(formatLongDate('soon')).toBe('soon')
    expect(formatShortDate('')).toBe('')
    expect(formatWeekdayDate('nope')).toBe('nope')
  })
})

describe('weekdayName / monthName / hourLabel', () => {
  it('names weekdays Sunday-first, with a short form', () => {
    expect(weekdayName(0)).toBe('Sunday')
    expect(weekdayName(6)).toBe('Saturday')
    expect(weekdayName(3, true)).toBe('Wed')
  })

  it('names months, with a short form', () => {
    expect(monthName(0)).toBe('January')
    expect(monthName(11)).toBe('December')
    expect(monthName(8, true)).toBe('Sep')
  })

  it('wraps out-of-range indices instead of returning undefined', () => {
    expect(weekdayName(7)).toBe('Sunday')
    expect(weekdayName(-1)).toBe('Saturday')
    expect(monthName(12)).toBe('January')
    expect(monthName(-1)).toBe('December')
  })

  it('labels hours on a 12-hour clock', () => {
    expect(hourLabel(0)).toBe('12am')
    expect(hourLabel(1)).toBe('1am')
    expect(hourLabel(11)).toBe('11am')
    expect(hourLabel(12)).toBe('12pm')
    expect(hourLabel(13)).toBe('1pm')
    expect(hourLabel(23)).toBe('11pm')
    expect(hourLabel(24)).toBe('12am')
    expect(hourLabel(-1)).toBe('11pm')
  })
})

describe('formatDurationHours', () => {
  it('picks a friendly unit', () => {
    expect(formatDurationHours(0)).toBe('under a minute')
    expect(formatDurationHours(0.2)).toBe('12 min')
    expect(formatDurationHours(0.5)).toBe('30 min')
    expect(formatDurationHours(1)).toBe('1 hour')
    expect(formatDurationHours(1.5)).toBe('1.5 hours')
    expect(formatDurationHours(4.2)).toBe('4.2 hours')
    expect(formatDurationHours(5)).toBe('5 hours')
    expect(formatDurationHours(12.4)).toBe('12 hours')
    expect(formatDurationHours(24)).toBe('1 day')
    expect(formatDurationHours(72)).toBe('3 days')
    expect(formatDurationHours(36)).toBe('1.5 days')
    expect(formatDurationHours(24 * 30)).toBe('30 days')
  })

  it('rolls over at the boundaries and tolerates bad input', () => {
    expect(formatDurationHours(59.7 / 60)).toBe('1 hour')
    expect(formatDurationHours(23.6)).toBe('1 day')
    expect(formatDurationHours(-3)).toBe('under a minute')
    expect(formatDurationHours(Number.NaN)).toBe('under a minute')
  })
})

describe('plural / ordinal', () => {
  it('returns the singular only for exactly 1', () => {
    expect(plural(1, 'commit')).toBe('commit')
    expect(plural(0, 'commit')).toBe('commits')
    expect(plural(2, 'commit')).toBe('commits')
    expect(plural(1, 'person', 'people')).toBe('person')
    expect(plural(5, 'person', 'people')).toBe('people')
  })

  it('handles the teens and the 1st/2nd/3rd family', () => {
    const expected: [number, string][] = [
      [0, '0th'],
      [1, '1st'],
      [2, '2nd'],
      [3, '3rd'],
      [4, '4th'],
      [11, '11th'],
      [12, '12th'],
      [13, '13th'],
      [21, '21st'],
      [22, '22nd'],
      [23, '23rd'],
      [101, '101st'],
      [111, '111th'],
      [112, '112th'],
      [113, '113th'],
    ]
    for (const [n, text] of expected) expect(ordinal(n)).toBe(text)
  })
})
