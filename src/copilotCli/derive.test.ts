import { describe, expect, it } from 'vitest'
import { calendarLayout, chronotype, formatMinutes, heatLevels, modelRows, monthlyPrompts, peakSlot, shares, weekendShare } from './derive.ts'

const empty = () => Array.from({ length: 7 }, () => new Array<number>(24).fill(0))

describe('heatLevels', () => {
  it('gives zero its own level and spreads the rest across 1-4', () => {
    const level = heatLevels([0, 1, 2, 3, 4, 5, 6, 7, 8, 100])
    expect(level(0)).toBe(0)
    expect(level(1)).toBe(1)
    expect(level(100)).toBe(4)
    expect(new Set([1, 3, 5, 7, 100].map(level)).size).toBeGreaterThan(2)
  })

  it('shows flat data as a solid mid level instead of all-lowest', () => {
    const level = heatLevels([5, 5, 5])
    expect(level(5)).toBe(3)
    expect(level(0)).toBe(0)
  })

  it('handles no data at all', () => {
    expect(heatLevels([0, 0])(0)).toBe(0)
    expect(heatLevels([])(3)).toBe(0)
  })
})

describe('hour-of-week helpers', () => {
  it('finds the peak slot, or nothing', () => {
    const hours = empty()
    expect(peakSlot(hours)).toBeNull()
    ;(hours[3] as number[])[14] = 9
    ;(hours[0] as number[])[2] = 4
    expect(peakSlot(hours)).toEqual({ weekday: 3, hour: 14, count: 9 })
  })

  it('tells night owls, early birds, and daytime coders apart', () => {
    const owl = empty()
    ;(owl[2] as number[])[23] = 30
    ;(owl[2] as number[])[10] = 70
    expect(chronotype(owl).kind).toBe('night-owl')

    const lark = empty()
    ;(lark[2] as number[])[6] = 40
    ;(lark[2] as number[])[14] = 60
    expect(chronotype(lark).kind).toBe('early-bird')

    const day = empty()
    ;(day[2] as number[])[11] = 100
    expect(chronotype(day).kind).toBe('daytime')
    expect(chronotype(empty())).toEqual({ kind: 'daytime', share: 0 })
  })

  it('measures the weekend share', () => {
    const hours = empty()
    ;(hours[0] as number[])[10] = 1
    ;(hours[6] as number[])[10] = 1
    ;(hours[2] as number[])[10] = 2
    expect(weekendShare(hours)).toBe(0.5)
    expect(weekendShare(empty())).toBe(0)
  })
})

it('totals prompts through the last recorded month, retaining quiet months within the export', () => {
  expect(monthlyPrompts([])).toEqual([])
  expect(monthlyPrompts([
    { date: '2024-02-11', sessions: 1, turns: 5, tokens: 20 },
    { date: '2024-02-29', sessions: 2, turns: 8, tokens: 40 },
    { date: '2024-04-05', sessions: 1, turns: 7, tokens: 31 },
  ])).toEqual([0, 13, 0, 7])
})

describe('calendarLayout', () => {
  it('lays out every day of the year in Sunday-first week columns', () => {
    const layout = calendarLayout(2025, [{ date: '2025-03-04', sessions: 1, turns: 5, tokens: 10 }])
    expect(layout.cells).toHaveLength(365)
    expect(layout.cells[0]).toMatchObject({ date: '2025-01-01', row: 3, col: 0 }) // a Wednesday
    expect(layout.cells.find((c) => c.date === '2025-03-04')).toMatchObject({ turns: 5, sessions: 1, level: 3 })
    expect(layout.weeks).toBe(53)
    expect(layout.months[0]).toEqual({ label: 'Jan', col: 0 })
  })

  it('knows leap years', () => {
    expect(calendarLayout(2024, []).cells).toHaveLength(366)
  })
})

describe('small formatters', () => {
  it('formats durations', () => {
    expect(formatMinutes(0)).toBe('0m')
    expect(formatMinutes(45)).toBe('45m')
    expect(formatMinutes(60)).toBe('1h')
    expect(formatMinutes(440)).toBe('7h 20m')
    expect(formatMinutes(60 * 49)).toBe('2d 1h')
  })

  it('groups the long tail into Other and sums to one', () => {
    const rows = shares(
      [
        { name: 'a', value: 50 },
        { name: 'b', value: 30 },
        { name: 'c', value: 15 },
        { name: 'd', value: 5 },
        { name: 'zero', value: 0 },
      ],
      2,
    )
    expect(rows.map((r) => r.name)).toEqual(['a', 'b', 'Other'])
    expect(rows.reduce((s, r) => s + r.fraction, 0)).toBeCloseTo(1)
    expect(shares([], 3)).toEqual([])
  })
})

describe('modelRows', () => {
  it('merges ids that share a display name and sorts busiest first', () => {
    const rows = modelRows([
      { name: 'gpt-5-mini', requests: 10, tokens: 100, premiumRequests: 0 },
      { name: 'openai/gpt-5', requests: 20, tokens: 300, premiumRequests: 1 },
      { name: 'gpt-5', requests: 10, tokens: 200, premiumRequests: 2 },
    ])
    expect(rows).toEqual([
      { name: 'GPT-5', requests: 30, tokens: 500, premiumRequests: 3, fraction: 0.75 },
      { name: 'GPT-5 Mini', requests: 10, tokens: 100, premiumRequests: 0, fraction: 0.25 },
    ])
  })
})
