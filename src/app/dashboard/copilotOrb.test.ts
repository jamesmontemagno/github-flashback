import { describe, expect, it } from 'vitest'
import { MAX_DPR, clampDpr, orbFrame, orbGeometry } from './copilotOrb.ts'

describe('clampDpr', () => {
  it('caps the pixel ratio at 2 and floors it at 1', () => {
    expect(clampDpr(3)).toBe(MAX_DPR)
    expect(clampDpr(1.5)).toBe(1.5)
    expect(clampDpr(0.5)).toBe(1)
    expect(clampDpr(undefined)).toBe(1)
    expect(clampDpr(Number.NaN)).toBe(1)
  })
})

describe('orbGeometry', () => {
  it('sizes the backing store from the capped ratio', () => {
    expect(orbGeometry(300, 3).pixels).toBe(600)
    expect(orbGeometry(300, 1).pixels).toBe(300)
  })

  it('keeps the whole 2x-radius halo inside the canvas', () => {
    const g = orbGeometry(173, 1.25)
    expect(g.center + g.radius * 2).toBeLessThanOrEqual(g.pixels)
    expect(g.center - g.radius * 2).toBeGreaterThanOrEqual(0)
  })

  it('never returns an empty canvas', () => {
    expect(orbGeometry(0, 2).pixels).toBe(1)
  })
})

describe('orbFrame', () => {
  it('is a pure function of time', () => {
    expect(orbFrame(4, false)).toEqual(orbFrame(4, false))
  })

  it('is calmer in the zero state', () => {
    const busy = orbFrame(10, false)
    const calm = orbFrame(10, true)
    expect(calm.glow).toBeLessThan(busy.glow)
    expect(calm.t).toBeLessThan(busy.t)
    expect(Math.abs(calm.breath - 1)).toBeLessThanOrEqual(Math.abs(busy.breath - 1))
  })
})
