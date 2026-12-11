import { describe, expect, it } from 'vitest'
import { daysInYear, rewindDate } from './rewind.ts'

describe('rewindDate', () => {
  it('runs backward from the last day of the year to January 1', () => {
    expect(rewindDate(0, 2025).label).toBe('DEC 31')
    expect(rewindDate(1, 2025).label).toBe('JAN 01')
    expect(rewindDate(0.5, 2025).label).toBe('JUL 02')
  })

  it('knows leap years and never leaves the year', () => {
    expect(daysInYear(2024)).toBe(366)
    expect(daysInYear(2025)).toBe(365)
    expect(rewindDate(0, 2024)).toMatchObject({ month: 11, day: 31 })
    expect(rewindDate(-3, 2024).label).toBe('DEC 31')
    expect(rewindDate(7, 2024).label).toBe('JAN 01')
    expect(rewindDate(Number.NaN, 2024).label).toBe('DEC 31')
  })

  it('only moves earlier as the load progresses', () => {
    let last = Infinity
    for (let i = 0; i <= 20; i++) {
      const { month, day } = rewindDate(i / 20, 2025)
      const ordinal = month * 31 + day
      expect(ordinal).toBeLessThanOrEqual(last)
      last = ordinal
    }
  })
})
