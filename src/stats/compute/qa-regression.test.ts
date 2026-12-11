import { describe, expect, it } from 'vitest'
import { sampleStats } from '../sample.ts'
import { computeCalendar } from './calendar.ts'
import { makeCalendarDays, makeCollectedData } from './fixtures.ts'
import { computeTopRepos } from './repos.ts'

describe('computeTopRepos for repos the user does not own', () => {
  it('reports unknown stars as 0 and unknown language as null (UIs hide both)', () => {
    const data = makeCollectedData({ username: 'octo', repos: [] })
    const top = computeTopRepos(data, new Map([['someone/else', { fullName: 'someone/else', activity: 4 }]]))
    expect(top).toHaveLength(1)
    expect(top[0]).toMatchObject({ fullName: 'someone/else', isOwn: false, stars: 0, language: null })
    expect(top[0]?.url).toBe('https://github.com/someone/else')
  })
})

describe('busiestWeek', () => {
  it('never starts before the first day of the stats year', () => {
    // 2025-01-01 is a Wednesday, so its Monday is 2024-12-30.
    const days = makeCalendarDays(2025, '2025-12-31', (d) => (d >= '2025-01-01' && d <= '2025-01-05' ? 10 : 1))
    const cal = computeCalendar({ year: 2025, through: '2025-12-31', days, source: 'graphql', isPartialYear: false })
    expect(cal.busiestWeek?.start).toBe('2025-01-01')
    expect(cal.busiestWeek?.count).toBe(50)
  })

  it('keeps the Monday for weeks fully inside the year', () => {
    const days = makeCalendarDays(2025, '2025-12-31', (d) => (d >= '2025-03-03' && d <= '2025-03-09' ? 10 : 1))
    const cal = computeCalendar({ year: 2025, through: '2025-12-31', days, source: 'graphql', isPartialYear: false })
    expect(cal.busiestWeek?.start).toBe('2025-03-03')
  })
})

it('includes December 31 in a leap-year sample and its monthly totals', () => {
  const { calendar } = sampleStats('heavy', 2024)
  expect(calendar.days.at(-1)?.date).toBe('2024-12-31')
  expect(calendar.byMonth[11]).toBe(calendar.days.slice(-31).reduce((total, day) => total + day.count, 0))
})

describe('determinism', () => {
  it('sampleStats is stable across calls', () => {
    for (const kind of ['heavy', 'light', 'no-copilot'] as const) {
      expect(JSON.stringify(sampleStats(kind))).toBe(JSON.stringify(sampleStats(kind)))
    }
  })
})
