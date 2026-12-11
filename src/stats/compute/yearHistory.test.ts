import { describe, expect, it } from 'vitest'
import { computeYearHistory } from './yearHistory.ts'

describe('computeYearHistory', () => {
  it('is null without usable data', () => {
    expect(computeYearHistory(null)).toBeNull()
    expect(computeYearHistory(undefined)).toBeNull()
    expect(computeYearHistory([])).toBeNull()
    expect(computeYearHistory([{ year: 2024, total: 0 }, { year: 2025, total: 0 }])).toBeNull()
    expect(computeYearHistory([{ year: Number.NaN, total: 5 }, { year: 2024, total: Number.POSITIVE_INFINITY }])).toBeNull()
  })

  it('sorts oldest first, rounds, clamps negatives, and lets the last duplicate win', () => {
    expect(
      computeYearHistory([
        { year: 2025, total: 10.4 },
        { year: 2023, total: 3 },
        { year: 2024, total: -8 },
        { year: 2023, total: 7 },
      ]),
    ).toEqual([
      { year: 2023, total: 7 },
      { year: 2024, total: 0 },
      { year: 2025, total: 10 },
    ])
  })

  it('trims the years before the first contribution but keeps quiet years after it', () => {
    expect(
      computeYearHistory([
        { year: 2019, total: 0 },
        { year: 2020, total: 0 },
        { year: 2021, total: 4 },
        { year: 2022, total: 0 },
        { year: 2023, total: 9 },
      ]),
    ).toEqual([
      { year: 2021, total: 4 },
      { year: 2022, total: 0 },
      { year: 2023, total: 9 },
    ])
  })
})
