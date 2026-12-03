import { describe, expect, it } from 'vitest'
import { sampleStats } from '../stats/sample.ts'
import { allocateHeights } from './draw/boost.ts'
import { boostModel, hasBoost, hasYears, yearsModel } from './mediaModel.ts'
import { yearLabelPlan } from './yearsChart.ts'

describe('yearsModel', () => {
  it('summarises the sample history', () => {
    const s = sampleStats('heavy')
    const m = yearsModel(s)!
    expect(m.count).toBe(s.yearHistory!.length)
    expect(m.firstYear).toBe(s.yearHistory![0]!.year)
    expect(m.entries.map((e) => e.year)).toEqual([...m.entries.map((e) => e.year)].sort((a, b) => a - b))
    expect(m.peak.total).toBe(Math.max(...m.entries.map((e) => e.total)))
    expect(m.lifetime).toBe(m.entries.reduce((a, e) => a + e.total, 0))
    expect(m.entries[m.selected]?.year).toBe(s.year)
  })

  it('needs two usable years and tolerates junk', () => {
    const s = sampleStats('heavy')
    expect(yearsModel({ ...s, yearHistory: null })).toBeNull()
    expect(yearsModel({ ...s, yearHistory: [{ year: 2024, total: 3 }] })).toBeNull()
    expect(yearsModel({ ...s, yearHistory: [{ year: 2024, total: 3 }, { year: 2024, total: 9 }] })).toBeNull()
    const m = yearsModel({ ...s, year: 2025, yearHistory: [{ year: 2025, total: -4 }, { year: 2023, total: 10 }, { year: 2024, total: Number.NaN }, { year: 2022, total: 50 }] })!
    expect(m.entries).toEqual([{ year: 2022, total: 50 }, { year: 2023, total: 10 }, { year: 2025, total: 0 }])
    expect(m.peak.year).toBe(2022)
    expect(m.delta).toEqual({ previousYear: 2023, pct: -1 })
    expect(hasYears({ ...s, yearHistory: undefined })).toBe(false)
  })

  it('computes the change against the previous entry', () => {
    const s = sampleStats('heavy')
    const m = yearsModel({ ...s, year: 2025, yearHistory: [{ year: 2024, total: 100 }, { year: 2025, total: 150 }] })!
    expect(m.delta).toEqual({ previousYear: 2024, pct: 0.5 })
    expect(yearsModel({ ...s, year: 2025, yearHistory: [{ year: 2024, total: 0 }, { year: 2025, total: 150 }] })!.delta).toBeNull()
  })
})

describe('boostModel', () => {
  it('is null outside Boost mode and keeps each field separate', () => {
    expect(boostModel(sampleStats('heavy'))).toBeNull()
    const b = sampleStats('boost')
    const m = boostModel(b)!
    expect(m.sections).toBe(6)
    expect(m.pr?.title).toBe('Move the build to a monorepo')
    expect(hasBoost(b)).toBe(true)
    expect(boostModel({ ...b, boost: { reactionsReceived: 9, discussions: { started: 0, answered: 0 } } })).toMatchObject({ reactions: 9, discussions: null, lines: null, sections: 1 })
    expect(hasBoost({ ...b, boost: {} })).toBe(false)
    expect(hasBoost({ ...b, boost: null })).toBe(false)
  })
})

describe('chart and layout helpers', () => {
  it('thins year labels from the newest year when they do not fit', () => {
    expect(yearLabelPlan(80, 40, 28, 8)).toEqual({ short: false, step: 1 })
    expect(yearLabelPlan(34, 60, 30, 10)).toEqual({ short: true, step: 2 })
    expect(yearLabelPlan(10, 60, 30, 10).step).toBeGreaterThan(2)
  })

  it('allocates row heights within the available space and the caps', () => {
    const specs = [{ min: 100, max: 200, weight: 1 }, { min: 100, max: 400, weight: 2 }, { min: 80, max: 120, weight: 1 }]
    const h = allocateHeights(600, specs)
    expect(h.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(600.5)
    h.forEach((v, i) => {
      expect(v).toBeGreaterThanOrEqual(specs[i]!.min - 0.01)
      expect(v).toBeLessThanOrEqual(specs[i]!.max + 0.01)
    })
    const tight = allocateHeights(140, specs)
    expect(tight.reduce((a, b) => a + b, 0)).toBeCloseTo(140)
  })
})
