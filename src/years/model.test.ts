import { describe, expect, it } from 'vitest'
import { sampleStats } from '../stats/sample.ts'
import type { WrappedStats, YearHistoryEntry } from '../stats/types.ts'
import {
  ageCallout,
  buildYearsModel,
  describeYears,
  growthCallout,
  growthFor,
  hasYears,
  inProgressYearOf,
  longestGrowthStreak,
  ordinal,
  rankOf,
  signed,
  streakCallout,
  wholeYearsBetween,
} from './model.ts'

const history = (totals: number[], first = 2018): YearHistoryEntry[] => totals.map((total, i) => ({ year: first + i, total }))

const statsWith = (yearHistory: YearHistoryEntry[] | null, patch: Partial<WrappedStats> = {}): WrappedStats => ({
  ...sampleStats('heavy'),
  yearHistory,
  ...patch,
})

describe('signed, ordinal and rankOf', () => {
  it('signs differences with a real minus sign', () => {
    expect(signed(1_234)).toBe('+1,234')
    expect(signed(-1_234)).toBe('−1,234')
    expect(signed(0)).toBe('0')
  })

  it('writes ordinals, teens included', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 103, 111].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '103rd', '111th'])
  })

  it('ranks years from the busiest, ties sharing a rank', () => {
    const entries = history([5, 9, 9, 1])
    expect(rankOf(entries, 2019)).toBe(1)
    expect(rankOf(entries, 2020)).toBe(1)
    expect(rankOf(entries, 2018)).toBe(3)
    expect(rankOf(entries, 2021)).toBe(4)
  })
})

describe('hasYears', () => {
  it('needs two years with something in them', () => {
    expect(hasYears(statsWith(history([3, 4])))).toBe(true)
    expect(hasYears(statsWith(history([3])))).toBe(false)
    expect(hasYears(statsWith(history([0, 0, 0])))).toBe(false)
    expect(hasYears(statsWith([]))).toBe(false)
    expect(hasYears(statsWith(null))).toBe(false)
  })

  it('ignores entries that are not usable numbers', () => {
    const bad = [{ year: 2020, total: Number.NaN }, { year: 2021, total: -4 }, { year: 2022, total: 9 }]
    expect(hasYears(statsWith(bad))).toBe(false)
  })

  it('holds for the demo stories', () => {
    expect(hasYears(sampleStats('heavy'))).toBe(true)
    expect(hasYears(sampleStats('light'))).toBe(true)
  })
})

describe('wholeYearsBetween', () => {
  it('counts anniversaries', () => {
    expect(wholeYearsBetween('2011-01-25T18:44:36Z', '2026-01-02T09:00:00Z')).toBe(14)
    expect(wholeYearsBetween('2011-01-25T18:44:36Z', '2026-01-25T00:00:00Z')).toBe(15)
    expect(wholeYearsBetween('2025-06-01T00:00:00Z', '2025-12-01T00:00:00Z')).toBe(0)
  })

  it('is null for unusable or backwards dates', () => {
    expect(wholeYearsBetween('nope', '2026-01-02T09:00:00Z')).toBeNull()
    expect(wholeYearsBetween('2026-01-02T09:00:00Z', '2020-01-01T00:00:00Z')).toBeNull()
  })
})

describe('inProgressYearOf', () => {
  const entries = history([1, 2, 3], 2024)

  it('is the year the stats were made in, when the history reaches it', () => {
    expect(inProgressYearOf(statsWith(entries, { generatedAt: '2026-03-04T10:00:00Z' }), entries)).toBe(2026)
  })

  it('is null once the year is over', () => {
    expect(inProgressYearOf(statsWith(entries, { generatedAt: '2027-01-02T10:00:00Z' }), entries)).toBeNull()
  })

  it('falls back to a partial selected year', () => {
    const stats = statsWith(entries, { generatedAt: 'garbage', year: 2025, isPartialYear: true })
    expect(inProgressYearOf(stats, entries)).toBe(2025)
    expect(inProgressYearOf({ ...stats, isPartialYear: false }, entries)).toBeNull()
  })
})

describe('growthFor', () => {
  const entries = history([100, 150, 90, 120], 2020)

  it('compares a complete year with the one before', () => {
    expect(growthFor(entries, 2021, null, null)).toEqual({ kind: 'full', year: 2021, previousYear: 2020, total: 150, previousTotal: 100, delta: 50 })
    expect(growthFor(entries, 2022, null, null)).toMatchObject({ kind: 'full', delta: -60 })
  })

  it('treats the year in progress as partial, with how far along it is', () => {
    expect(growthFor(entries, 2023, 2023, null)).toMatchObject({ kind: 'partial', previousTotal: 90, total: 120, delta: 30, fraction: 120 / 90 })
    expect(growthFor(history([0, 40], 2022), 2023, 2023, null)).toMatchObject({ kind: 'partial', fraction: 0 })
  })

  it('has nothing to compare for a first year', () => {
    expect(growthFor(entries, 2020, null, null)).toBeNull()
    expect(growthFor(entries, 1999, null, null)).toBeNull()
  })

  it('falls back to the stats year-over-year when the history skips the previous year', () => {
    const gap: YearHistoryEntry[] = [{ year: 2019, total: 10 }, { year: 2021, total: 30 }]
    const fallback = { previousYear: 2020, previousTotal: 25, deltaPct: 20 }
    expect(growthFor(gap, 2021, null, fallback)).toMatchObject({ previousYear: 2020, previousTotal: 25, delta: 5 })
    expect(growthFor(gap, 2021, null, null)).toBeNull()
  })
})

describe('longestGrowthStreak', () => {
  it('needs at least two years in a row of growth', () => {
    expect(longestGrowthStreak(history([1, 2]), null)).toBeNull()
    expect(longestGrowthStreak(history([5, 4, 3]), null)).toBeNull()
  })

  it('finds the longest run, the latest on a tie', () => {
    expect(longestGrowthStreak(history([1, 2, 3, 2, 3, 4, 5]), null)).toEqual({ length: 3, from: 2021, to: 2024 })
    expect(longestGrowthStreak(history([1, 2, 3, 1, 2, 3]), null)).toEqual({ length: 2, from: 2021, to: 2023 })
  })

  it('does not count the unfinished year', () => {
    expect(longestGrowthStreak(history([1, 2, 3, 4]), 2021)).toEqual({ length: 2, from: 2018, to: 2020 })
  })

  it('stops at a gap in the years', () => {
    const gap: YearHistoryEntry[] = [{ year: 2018, total: 1 }, { year: 2019, total: 2 }, { year: 2021, total: 3 }]
    expect(longestGrowthStreak(gap, null)).toBeNull()
  })
})

describe('callout copy', () => {
  it('shows a gain as an absolute difference, not the percentage the Numbers chapter has', () => {
    const callout = growthCallout({ kind: 'full', year: 2025, previousYear: 2024, total: 3_000, previousTotal: 2_000, delta: 1_000 })
    expect(callout).toMatchObject({ label: 'Versus 2024', value: '+1,000', tone: 'up', sub: '2,000 in 2024 → 3,000 in 2025' })
    expect(callout.value).not.toContain('%')
  })

  it('is kind about a quieter year', () => {
    const callout = growthCallout({ kind: 'full', year: 2025, previousYear: 2024, total: 1_500, previousTotal: 2_000, delta: -500 })
    expect(callout).toMatchObject({ value: '−500', tone: 'down' })
    expect(callout.sub).toContain('Breathers are part of any long run.')
  })

  it('handles a flat year and a fresh start', () => {
    expect(growthCallout({ kind: 'full', year: 2025, previousYear: 2024, total: 7, previousTotal: 7, delta: 0 })).toMatchObject({ value: 'Steady', tone: 'flat' })
    expect(growthCallout({ kind: 'full', year: 2025, previousYear: 2024, total: 7, previousTotal: 0, delta: 7 }).sub).toBe('A fresh start after a quiet 2024.')
  })

  it('reports an unfinished year as progress toward the last one', () => {
    const behind = growthCallout({ kind: 'partial', year: 2026, previousYear: 2025, total: 1_800, previousTotal: 3_000, delta: -1_200, fraction: 0.6 })
    expect(behind).toMatchObject({ label: 'On the way to 2025’s total', value: '60%', tone: 'up' })
    expect(growthCallout({ kind: 'partial', year: 2026, previousYear: 2025, total: 2_999, previousTotal: 3_000, delta: -1, fraction: 0.9996 }).value).toBe('99%')
    expect(growthCallout({ kind: 'partial', year: 2026, previousYear: 2025, total: 3_400, previousTotal: 3_000, delta: 400, fraction: 1.13 })).toMatchObject({ label: 'Already past 2025', value: '+400' })
    expect(growthCallout({ kind: 'partial', year: 2026, previousYear: 2025, total: 3_000, previousTotal: 3_000, delta: 0, fraction: 1 }).value).toBe('Even')
  })

  it('says how long you have been here, or falls back to the span of the history', () => {
    const base = { entries: history([1, 2, 3], 2020), firstYear: 2020 }
    expect(ageCallout({ ...base, yearsOnGitHub: 14, joined: 'January 25, 2011' })).toMatchObject({ label: 'On GitHub for', value: '14 years', sub: 'Joined January 25, 2011.' })
    expect(ageCallout({ ...base, yearsOnGitHub: 1, joined: null }).value).toBe('1 year')
    expect(ageCallout({ ...base, yearsOnGitHub: 0, joined: null }).value).toBe('Under a year')
    expect(ageCallout({ ...base, yearsOnGitHub: null, joined: null })).toMatchObject({ label: 'Years of activity', value: '3 years', sub: 'Since 2020.' })
  })

  it('celebrates a streak', () => {
    expect(streakCallout({ length: 4, from: 2019, to: 2023 })).toMatchObject({ value: '4 years', sub: 'Every year beat the one before, 2019 to 2023.' })
  })
})

describe('describeYears', () => {
  it('reads the whole chart out in words', () => {
    const entries = history([100, 500, 300], 2023)
    const text = describeYears({ entries, firstYear: 2023, peak: { year: 2024, total: 500, isSelected: false, isInProgress: false }, selectedYear: 2025, inProgressYear: 2025 })
    expect(text).toBe(
      'Bar chart of your contributions for each year from 2023 to 2025. Your biggest year was 2024 with 500 contributions. 2025, the year you are viewing, had 300 so far. 2025 is still in progress.',
    )
  })
})

describe('buildYearsModel', () => {
  it('is null without enough history', () => {
    expect(buildYearsModel(statsWith(null))).toBeNull()
    expect(buildYearsModel(statsWith(history([4])))).toBeNull()
  })

  it('tells the heavy demo story', () => {
    const stats = sampleStats('heavy')
    const model = buildYearsModel(stats)!
    expect(model).not.toBeNull()
    expect(model.login).toBe('octocat')
    expect(model.selectedYear).toBe(2025)
    expect(model.firstYear).toBe(2011)
    expect(model.entries.map((e) => e.year)).toEqual(Array.from({ length: 15 }, (_, i) => 2011 + i))
    expect(model.inProgressYear).toBeNull()
    expect(model.yearsOnGitHub).toBe(14)
    expect(model.peak).toMatchObject({ year: 2025, isSelected: true, isInProgress: false })
    expect(model.growth).toMatchObject({ kind: 'full', year: 2025, previousYear: 2024 })
    expect(model.lifetimeTotal).toBe(stats.yearHistory!.reduce((sum, e) => sum + e.total, 0))
    expect(model.description).toContain('from 2011 to 2025')
  })

  it('tells the light demo story', () => {
    const model = buildYearsModel(sampleStats('light'))!
    expect(model.entries).toHaveLength(15)
    expect(model.peak.total).toBe(Math.max(...model.entries.map((e) => e.total)))
  })

  it('links every year but the one on screen to its own results page', () => {
    const model = buildYearsModel(sampleStats('heavy'))!
    const selected = model.chips.find((chip) => chip.isSelected)!
    expect(selected).toMatchObject({ year: 2025, href: null })
    expect(model.chips.filter((chip) => chip.href === null)).toHaveLength(1)
    expect(model.chips.find((chip) => chip.year === 2020)?.href).toBe('#/u/octocat?year=2020')
  })

  it('skips years the router cannot open, but never the selected one', () => {
    const early: YearHistoryEntry[] = [{ year: 2007, total: 5 }, { year: 2008, total: 9 }, { year: 2025, total: 50 }]
    const model = buildYearsModel(statsWith(early))!
    expect(model.chips.map((chip) => chip.year)).toEqual([2008, 2025])
    expect(model.rows.map((row) => row.year)).toEqual([2025, 2008, 2007])
  })

  it('lists the table newest first with the change from the year before', () => {
    const model = buildYearsModel(statsWith(history([10, 40, 25], 2023), { year: 2025 }))!
    expect(model.rows).toEqual([
      { year: 2025, total: 25, isInProgress: false, change: -15 },
      { year: 2024, total: 40, isInProgress: false, change: 30 },
      { year: 2023, total: 10, isInProgress: false, change: null },
    ])
  })

  it('flags the year that is still going', () => {
    const stats = statsWith(history([10, 40, 25], 2024), { year: 2026, generatedAt: '2026-04-01T10:00:00Z', isPartialYear: true })
    const model = buildYearsModel(stats)!
    expect(model.inProgressYear).toBe(2026)
    expect(model.chips.find((chip) => chip.year === 2026)?.isInProgress).toBe(true)
    expect(model.growth?.kind).toBe('partial')
    expect(model.peak).toMatchObject({ year: 2025, isInProgress: false })
    expect(model.description).toContain('2026 is still in progress.')
  })

  it('copes with an unreadable join date', () => {
    const stats = statsWith(history([1, 2, 3]), { profile: { ...sampleStats('heavy').profile, createdAt: 'not a date' } })
    const model = buildYearsModel(stats)!
    expect(model.yearsOnGitHub).toBeNull()
    expect(model.joined).toBeNull()
  })
})
