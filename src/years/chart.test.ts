import { describe, expect, it } from 'vitest'
import { barPath, chartLayout, niceTicks, peakOf, shortNumber, yearLabel, yearLabelPlan } from './chart.ts'

const years = (totals: number[], first = 2012) => totals.map((total, i) => ({ year: first + i, total }))
const layout = (totals: number[], width = 900, selectedYear: number | null = null, inProgressYear: number | null = null) =>
  chartLayout({ entries: years(totals), width, height: 300, selectedYear, inProgressYear })

describe('shortNumber', () => {
  it.each([
    [0, '0'],
    [999, '999'],
    [1_000, '1k'],
    [2_500, '2.5k'],
    [9_231, '9.2k'],
    [12_345, '12.3k'],
    [123_456, '123k'],
    [1_250_000, '1.3M'],
    [-5, '0'],
  ])('%d -> %s', (n, text) => {
    expect(shortNumber(n)).toBe(text)
  })
})

describe('niceTicks', () => {
  it.each([
    [0, [0, 1]],
    [3, [0, 1, 2, 3]],
    [9, [0, 5, 10]],
    [18, [0, 5, 10, 15, 20]],
    [3_731, [0, 1_000, 2_000, 3_000, 4_000]],
    [9_231, [0, 2_500, 5_000, 7_500, 10_000]],
    [100_000, [0, 25_000, 50_000, 75_000, 100_000]],
  ])('max %d', (max, ticks) => {
    expect(niceTicks(max)).toEqual(ticks)
  })

  it('always reaches the max with whole numbers', () => {
    for (const max of [1, 2, 7, 13, 99, 250, 777, 4_321, 56_789, 1_234_567]) {
      const ticks = niceTicks(max)
      expect(ticks[0]).toBe(0)
      expect(ticks.at(-1)).toBeGreaterThanOrEqual(max)
      expect(ticks.every(Number.isInteger)).toBe(true)
      expect(ticks.length).toBeLessThanOrEqual(7)
    }
  })
})

describe('year labels', () => {
  it('shrinks from full years to short ones to every other one as columns tighten', () => {
    expect(yearLabelPlan(60)).toEqual({ style: 'full', step: 1 })
    expect(yearLabelPlan(30)).toEqual({ style: 'short', step: 1 })
    expect(yearLabelPlan(20)).toEqual({ style: 'short', step: 2 })
    expect(yearLabelPlan(8)).toEqual({ style: 'short', step: 4 })
  })

  it('formats full and short years', () => {
    expect(yearLabel(2019, 'full')).toBe('2019')
    expect(yearLabel(2019, 'short')).toBe('’19')
    expect(yearLabel(2008, 'short')).toBe('’08')
  })
})

describe('barPath', () => {
  it('draws a rounded-top bar with a flat base', () => {
    expect(barPath(10, 20, 30, 40, 6)).toBe('M10 60V26a6 6 0 0 1 6 -6H34a6 6 0 0 1 6 6V60Z')
  })

  it('never rounds more than the bar allows', () => {
    expect(barPath(0, 0, 4, 3, 6)).toContain('a2 2 0 0 1 2 -2')
    expect(barPath(0, 10, 20, 3, 6)).toContain('a3 3')
  })

  it('is empty without a visible bar', () => {
    expect(barPath(0, 0, 10, 0)).toBe('')
    expect(barPath(0, 0, 0, 10)).toBe('')
  })
})

describe('peakOf', () => {
  it('finds the biggest year and prefers the latest on a tie', () => {
    expect(peakOf(years([5, 9, 3, 9]))).toEqual({ year: 2015, total: 9 })
    expect(peakOf([])).toBeNull()
  })
})

describe('chartLayout', () => {
  it('puts one bar in each column, inside the plot, oldest on the left', () => {
    const l = layout([10, 40, 20, 80, 60])
    expect(l.bars.map((b) => b.year)).toEqual([2012, 2013, 2014, 2015, 2016])
    for (const bar of l.bars) {
      expect(bar.x).toBeGreaterThanOrEqual(l.plot.left)
      expect(bar.x + bar.width).toBeLessThanOrEqual(l.plot.right)
      expect(bar.y + bar.height).toBeCloseTo(l.baseline, 1)
      expect(bar.y).toBeGreaterThanOrEqual(l.plot.top)
    }
    expect(l.bars.map((b) => b.x)).toEqual([...l.bars.map((b) => b.x)].sort((a, b) => a - b))
  })

  it('scales heights to the axis and keeps a sliver for tiny years', () => {
    const l = layout([0, 1, 400, 1_000])
    expect(l.axisMax).toBe(1_000)
    const [zero, one, mid, top] = l.bars
    expect(zero?.height).toBe(0)
    expect(one?.height).toBe(3)
    expect(top?.height).toBeCloseTo(l.baseline - l.plot.top, 1)
    expect((mid?.height ?? 0) / (top?.height ?? 1)).toBeCloseTo(0.4, 2)
  })

  it('places gridlines from the baseline up to the top of the plot', () => {
    const l = layout([100, 2_000])
    expect(l.ticks[0]).toMatchObject({ value: 0, y: l.baseline })
    expect(l.ticks.at(-1)?.y).toBeCloseTo(l.plot.top, 1)
    expect(l.ticks.map((t) => t.label)).toEqual(['0', '500', '1k', '1.5k', '2k'])
  })

  it('marks the selected, peak, and in-progress years', () => {
    const l = layout([10, 90, 30, 50], 900, 2012, 2015)
    expect(l.bars.map((b) => b.isSelected)).toEqual([true, false, false, false])
    expect(l.bars.map((b) => b.isPeak)).toEqual([false, true, false, false])
    expect(l.bars.map((b) => b.isInProgress)).toEqual([false, false, false, true])
    expect(l.bars.map((b) => b.showValue)).toEqual([true, true, false, false])
  })

  it('drops the peak value when it would collide with the selected one', () => {
    const l = layout(Array.from({ length: 15 }, (_, i) => (i === 7 ? 500 : 100)), 300, 2018)
    const selected = l.bars.find((b) => b.isSelected)
    const peak = l.bars.find((b) => b.isPeak)
    expect(selected?.showValue).toBe(true)
    expect(peak?.showValue).toBe(false)
  })

  it('labels every year when wide and thins the labels, newest first, when narrow', () => {
    const wide = layout(Array.from({ length: 15 }, () => 5), 1100)
    expect(wide.bars.every((b) => b.label !== null)).toBe(true)
    expect(wide.bars[0]?.label).toBe('2012')

    const narrow = layout(Array.from({ length: 15 }, () => 5), 330)
    const labelled = narrow.bars.filter((b) => b.label !== null)
    expect(labelled.length).toBeLessThan(15)
    expect(narrow.bars.at(-1)?.label).toBe('’26')
    const gaps = labelled.slice(1).map((b, i) => b.index - (labelled[i]?.index ?? 0))
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(2)
  })

  it('keeps the selected year labelled when there is room for it', () => {
    const l = layout(Array.from({ length: 6 }, () => 5), 330, 2014)
    expect(l.bars.find((b) => b.year === 2014)?.label).not.toBeNull()
  })

  it('survives a single year, a flat zero history, and a tiny container', () => {
    expect(layout([42]).bars).toHaveLength(1)
    expect(layout([0, 0]).bars.every((b) => b.height === 0)).toBe(true)
    const tiny = chartLayout({ entries: years([1, 2, 3]), width: 10, height: 10, selectedYear: null, inProgressYear: null })
    expect(tiny.width).toBeGreaterThanOrEqual(240)
    expect(tiny.bars.every((b) => Number.isFinite(b.x) && Number.isFinite(b.y))).toBe(true)
  })
})
