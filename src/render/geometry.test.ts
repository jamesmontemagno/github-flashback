import { describe, expect, it } from 'vitest'
import type { DayCount } from '../stats/types.ts'
import { contrastRatio, mixColors, parseColor, withAlpha } from './color.ts'
import { computeHeatmapGrid, heatmapLayout, monthLabelColumns, weeklyContributions } from './heatmap.ts'
import { linePoints, monotoneTangents } from './lines.ts'
import { formatCompact, formatNumber } from './number.ts'
import { donutSpans, peakIndex } from './rings.ts'

function days(start: string, n: number): DayCount[] {
  const t0 = Date.parse(`${start}T00:00:00Z`)
  return Array.from({ length: n }, (_, i) => ({ date: new Date(t0 + i * 86_400_000).toISOString().slice(0, 10), count: i % 5, level: (i % 5) as DayCount['level'] }))
}

describe('colour helpers', () => {
  it('parses hex and rgb forms; unknown input falls back to black', () => {
    expect(parseColor('#0FBF3E')).toEqual({ r: 15, g: 191, b: 62, a: 1 })
    expect(parseColor('#fff')).toEqual({ r: 255, g: 255, b: 255, a: 1 })
    expect(parseColor('rgba(255, 0, 0, 0.5)')).toEqual({ r: 255, g: 0, b: 0, a: 0.5 })
    expect(parseColor('#12345680').a).toBeCloseTo(128 / 255)
    expect(parseColor('not-a-colour')).toEqual({ r: 0, g: 0, b: 0, a: 1 })
  })

  it('mixes, fades, and measures contrast', () => {
    expect(mixColors('#000000', '#ffffff', 0.5)).toBe('rgba(128,128,128,1)')
    expect(withAlpha('rgba(255,255,255,0.5)', 0.5)).toBe('rgba(255,255,255,0.25)')
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 0)
    expect(contrastRatio('#101411', '#101411')).toBeCloseTo(1, 5)
  })
})

describe('heatmap grid', () => {
  it('puts days on Sunday-first weeks', () => {
    // 2025-01-05 is a Sunday
    const g = computeHeatmapGrid(days('2025-01-05', 14))
    expect(g.weeks).toBe(2)
    expect(g.cells[0]).toMatchObject({ week: 0, weekday: 0 })
    expect(g.cells[6]).toMatchObject({ week: 0, weekday: 6 })
    expect(g.cells[7]).toMatchObject({ week: 1, weekday: 0 })
  })

  it('offsets the first column for mid-week starts and supports Monday-first', () => {
    // 2025-01-08 is a Wednesday
    const sun = computeHeatmapGrid(days('2025-01-08', 10))
    expect(sun.cells[0]).toMatchObject({ week: 0, weekday: 3 })
    expect(sun.cells[4]).toMatchObject({ week: 1, weekday: 0 })
    const mon = computeHeatmapGrid(days('2025-01-08', 10), 1)
    expect(mon.cells[0]).toMatchObject({ week: 0, weekday: 2 })
  })

  it('keeps true positions across gaps and skips invalid dates / empty input', () => {
    const g = computeHeatmapGrid([
      { date: '2025-01-05', count: 1, level: 1 },
      { date: 'garbage', count: 1, level: 1 },
      { date: '2025-01-13', count: 9, level: 9 as DayCount['level'] },
    ])
    expect(g.cells).toHaveLength(2)
    expect(g.cells[1]).toMatchObject({ week: 1, weekday: 1, level: 4 })
    expect(computeHeatmapGrid([])).toEqual({ cells: [], weeks: 0 })
  })

  it('keeps partial and silent weeks in the card and video meters', () => {
    expect(weeklyContributions([
      { date: '2025-01-01', count: 4, level: 2 },
      { date: '2025-01-04', count: 5, level: 3 },
      { date: '2025-01-12', count: 2, level: 1 },
    ])).toEqual([9, 0, 2])
  })

  it('sizes the largest cell that fits and respects orientation', () => {
    const wide = heatmapLayout(53, { x: 0, y: 0, w: 1060, h: 400 }, { gap: 0 })
    expect(wide.cols).toBe(53)
    expect(wide.rows).toBe(7)
    expect(wide.cell).toBeCloseTo(20)
    expect(wide.grid.h).toBeLessThanOrEqual(400)
    const tall = heatmapLayout(53, { x: 0, y: 0, w: 350, h: 1060 }, { orientation: 'weeks-rows', gap: 0 })
    expect(tall.cols).toBe(7)
    expect(tall.rows).toBe(53)
    expect(tall.cell).toBeCloseTo(20)
    const labelled = heatmapLayout(53, { x: 0, y: 0, w: 1060, h: 400 }, { monthLabels: true })
    expect(labelled.labelH).toBeGreaterThan(0)
    expect(labelled.grid.y).toBeGreaterThanOrEqual(labelled.labelH)
  })

  it('month labels never sit closer than 3 columns', () => {
    const cols = monthLabelColumns(computeHeatmapGrid(days('2024-06-02', 365)))
    expect(cols.length).toBeGreaterThanOrEqual(11)
    for (let i = 1; i < cols.length; i++) expect(cols[i]!.week - cols[i - 1]!.week).toBeGreaterThanOrEqual(3)
    expect(monthLabelColumns({ cells: [], weeks: 0 })).toEqual([])
  })
})

describe('line + ring maths', () => {
  it('monotone tangents never overshoot: flat stays flat, extrema are flat', () => {
    const flat = monotoneTangents([0, 1, 2, 3].map((x) => ({ x, y: 5 })))
    expect(flat.every((m) => m === 0)).toBe(true)
    const t = monotoneTangents([0, 1, 2, 3].map((x, i) => ({ x, y: [0, 10, 0, 10][i]! })))
    expect(t[1]).toBe(0)
    expect(t[2]).toBe(0)
    expect(monotoneTangents([{ x: 0, y: 0 }])).toEqual([0])
  })

  it('maps values into the rect with the chosen baseline', () => {
    const rect = { x: 10, y: 20, w: 100, h: 50 }
    const pts = linePoints([0, 5, 10], rect)
    expect(pts[0]).toEqual({ x: 10, y: 70 })
    expect(pts[2]).toEqual({ x: 110, y: 20 })
    const stretched = linePoints([8, 9, 10], rect, { baseline: 'min' })
    expect(stretched[0]?.y).toBe(70)
    expect(linePoints([], rect)).toEqual([])
    expect(linePoints([4], rect)[0]?.x).toBe(60)
    expect(linePoints([3, 3, 3], rect).every((p) => Number.isFinite(p.y))).toBe(true)
  })

  it('donut spans sum to a full turn, start at 12 o\u2019clock, and ignore negatives', () => {
    const spans = donutSpans([1, 1, 2])
    expect(spans[0]?.start).toBeCloseTo(-Math.PI / 2)
    expect(spans[2]!.end - spans[0]!.start).toBeCloseTo(Math.PI * 2)
    expect(spans[2]!.end - spans[2]!.start).toBeCloseTo(Math.PI)
    expect(donutSpans([0, 0]).every((s) => s.end === s.start)).toBe(true)
    expect(donutSpans([-4, 2])[0]!.end).toBeCloseTo(donutSpans([-4, 2])[0]!.start)
  })

  it('peakIndex returns the first maximum or -1', () => {
    expect(peakIndex([1, 7, 7, 3])).toBe(1)
    expect(peakIndex([])).toBe(-1)
  })
})

describe('number formatting', () => {
  it('groups digits and handles non-finite input', () => {
    expect(formatNumber(12345)).toBe('12,345')
    expect(formatNumber(1234.5, 1)).toBe('1,234.5')
    expect(formatNumber(Number.NaN)).toBe('0')
    expect(formatNumber(Number.POSITIVE_INFINITY)).toBe('0')
  })

  it('compacts to at most three significant digits', () => {
    expect(formatCompact(842)).toBe('842')
    expect(formatCompact(1200)).toBe('1.2K')
    expect(formatCompact(12_000)).toBe('12K')
    expect(formatCompact(3_400_000)).toBe('3.4M')
    expect(formatCompact(1_000)).toBe('1K')
    expect(formatCompact(Number.NaN)).toBe('0')
  })
})
