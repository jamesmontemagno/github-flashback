import { describe, expect, it } from 'vitest'
import {
  clamp,
  countUp,
  easeInOutCubic,
  easeInOutQuart,
  easeLinear,
  easeOutBack,
  easeOutCubic,
  easeOutElastic,
  easeOutExpo,
  invLerp,
  lerp,
  progress,
  remap,
  spreadProgress,
  spring,
  stagger,
} from './motion.ts'

const monotone = [easeLinear, easeOutCubic, easeInOutCubic, easeInOutQuart, easeOutExpo]
const overshooting = [easeOutBack, easeOutElastic]

describe('motion helpers', () => {
  it('clamps, lerps, and inverts', () => {
    expect(clamp(-3)).toBe(0)
    expect(clamp(7)).toBe(1)
    expect(clamp(5, 2, 4)).toBe(4)
    expect(lerp(10, 20, 0.25)).toBe(12.5)
    expect(invLerp(10, 20, 15)).toBe(0.5)
    expect(invLerp(3, 3, 9)).toBe(0)
    expect(remap(15, 10, 20, 0, 100)).toBe(50)
    expect(remap(99, 10, 20, 0, 100)).toBe(100)
  })

  it('progress windows clamp and handle degenerate windows', () => {
    expect(progress(0.5, 1, 2)).toBe(0)
    expect(progress(1.5, 1, 2)).toBe(0.5)
    expect(progress(5, 1, 2)).toBe(1)
    expect(progress(1.9, 2, 2)).toBe(0)
    expect(progress(2, 2, 2)).toBe(1)
  })

  it.each(monotone.map((fn) => [fn.name || 'ease', fn] as const))('%s is monotone, bounded, and hits 0 and 1', (_name, fn) => {
    expect(fn(0)).toBeCloseTo(0, 10)
    expect(fn(1)).toBeCloseTo(1, 10)
    expect(fn(-4)).toBeCloseTo(0, 10)
    expect(fn(9)).toBeCloseTo(1, 10)
    let prev = -Infinity
    for (let i = 0; i <= 100; i++) {
      const v = fn(i / 100)
      expect(v).toBeGreaterThanOrEqual(prev - 1e-12)
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThanOrEqual(1 + 1e-12)
      prev = v
    }
  })

  it.each(overshooting.map((fn) => [fn.name || 'ease', fn] as const))('%s starts at 0, ends at exactly 1, and overshoots', (_name, fn) => {
    expect(fn(0)).toBe(0)
    expect(fn(1)).toBeCloseTo(1, 10)
    const peak = Math.max(...Array.from({ length: 101 }, (_, i) => fn(i / 100)))
    expect(peak).toBeGreaterThan(1)
    expect(peak).toBeLessThan(1.5)
  })

  it('spring settles to 1 for under, critically, and over damped configs', () => {
    for (const damping of [8, 2 * Math.sqrt(170), 60]) {
      expect(spring(0, { damping })).toBe(0)
      expect(spring(-1, { damping })).toBe(0)
      expect(spring(6, { damping })).toBeCloseTo(1, 3)
    }
    const peak = Math.max(...Array.from({ length: 200 }, (_, i) => spring(i / 100, { damping: 8 })))
    expect(peak).toBeGreaterThan(1)
    expect(Number.isFinite(spring(0.37))).toBe(true)
  })

  it('stagger offsets each item and spreadProgress covers all items by p=1', () => {
    expect(stagger(0, 0.1, 0.2, 0.5)).toBeCloseTo(0.2)
    expect(stagger(2, 0.3, 0.2, 0.5)).toBe(0)
    expect(stagger(2, 0.9, 0.2, 0.5)).toBe(1)
    for (let n = 1; n <= 9; n++) {
      for (let i = 0; i < n; i++) {
        expect(spreadProgress(i, n, 0, 0.6)).toBe(0)
        expect(spreadProgress(i, n, 1, 0.6)).toBeCloseTo(1, 10)
      }
    }
    expect(spreadProgress(0, 5, 0.3, 0.6)).toBeGreaterThan(spreadProgress(4, 5, 0.3, 0.6))
  })

  it('countUp keeps integers integral and lands exactly on the target', () => {
    expect(countUp(1234, 0)).toBe(0)
    expect(countUp(1234, 1)).toBe(1234)
    expect(Number.isInteger(countUp(1234, 0.37))).toBe(true)
    expect(countUp(12.5, 1)).toBeCloseTo(12.5)
    expect(countUp(100, 5)).toBe(100)
    expect(countUp(100, -1)).toBe(0)
  })
})
