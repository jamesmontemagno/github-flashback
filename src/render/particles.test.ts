import { describe, expect, it } from 'vitest'
import { particlesAt } from './particles.ts'

const area = { x: 0, y: 0, w: 1000, h: 800 }
const kinds = ['burst', 'fall', 'rise', 'twinkle'] as const

describe('particlesAt', () => {
  it.each(kinds)('%s: same seed and t give identical output', (kind) => {
    const opts = { kind, count: 60, origin: { x: 500, y: 400 }, area }
    expect(particlesAt(1.3, 'abc', opts)).toEqual(particlesAt(1.3, 'abc', opts))
    expect(particlesAt(1.3, 42, opts)).toEqual(particlesAt(1.3, 42, opts))
  })

  it('different seeds diverge, and t is sampled in any order', () => {
    const opts = { count: 40, origin: { x: 0, y: 0 } }
    expect(particlesAt(1, 'a', opts)).not.toEqual(particlesAt(1, 'b', opts))
    const forward = [0.5, 1.5, 2.5].map((t) => particlesAt(t, 's', opts))
    const backward = [2.5, 1.5, 0.5].map((t) => particlesAt(t, 's', opts)).reverse()
    expect(forward).toEqual(backward)
  })

  it.each(kinds)('%s: all values are finite and alpha stays in 0..1 over time', (kind) => {
    for (const t of [0, 0.05, 0.4, 1, 2.2, 7.9, 120]) {
      for (const p of particlesAt(t, 'seed', { kind, count: 50, origin: { x: 300, y: 300 }, area })) {
        expect([p.x, p.y, p.size, p.rotation, p.alpha, p.squash].every(Number.isFinite)).toBe(true)
        expect(p.alpha).toBeGreaterThanOrEqual(0)
        expect(p.alpha).toBeLessThanOrEqual(1)
        expect(p.size).toBeGreaterThanOrEqual(8 * 0.4 - 1e-9)
        expect(p.size).toBeLessThanOrEqual(18)
      }
    }
  })

  it('emits nothing before start, bursts expire, loops keep going', () => {
    expect(particlesAt(0.5, 's', { start: 1, count: 30 })).toEqual([])
    expect(particlesAt(-3, 's', { count: 30 })).toEqual([])
    expect(particlesAt(30, 's', { kind: 'burst', count: 30 })).toEqual([])
    expect(particlesAt(30, 's', { kind: 'fall', count: 30, area }).length).toBe(30)
    expect(particlesAt(1, 's', { count: 0 })).toEqual([])
  })

  it('bursts start at the origin and spread outwards', () => {
    const near = particlesAt(0.02, 's', { count: 50, origin: { x: 200, y: 200 } })
    expect(near.length).toBeGreaterThan(0)
    for (const p of near) expect(Math.hypot(p.x - 200, p.y - 200)).toBeLessThan(40)
    const far = particlesAt(0.8, 's', { count: 50, origin: { x: 200, y: 200 }, gravity: 0 })
    const meanR = far.reduce((s, p) => s + Math.hypot(p.x - 200, p.y - 200), 0) / far.length
    expect(meanR).toBeGreaterThan(100)
  })

  it('changing count never changes particles that already existed', () => {
    const small = particlesAt(0.6, 'x', { count: 20, origin: { x: 0, y: 0 } })
    const large = particlesAt(0.6, 'x', { count: 80, origin: { x: 0, y: 0 } })
    for (const p of small) expect(large).toContainEqual(p)
  })

  it('fall / rise particles stay inside the area horizontally (plus sway) and loop vertically', () => {
    for (const kind of ['fall', 'rise'] as const) {
      for (const p of particlesAt(3.3, 'f', { kind, count: 40, area, spread: 0 })) {
        expect(p.x).toBeGreaterThanOrEqual(area.x - 40)
        expect(p.x).toBeLessThanOrEqual(area.x + area.w + 40)
      }
    }
  })

  it('honours an arc and custom colours', () => {
    const ps = particlesAt(0.5, 's', { count: 40, origin: { x: 0, y: 0 }, gravity: 0, arc: { center: -Math.PI / 2, half: 0.2 }, colors: ['#ff0000'] })
    expect(ps.every((p) => p.color === '#ff0000')).toBe(true)
    expect(ps.every((p) => p.y < 0)).toBe(true)
  })
})
