import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as palette from '../brand/colors.ts'
import { mulberry32 } from '../util/rng.ts'
import {
  CONFETTI_PALETTE,
  DEFAULT_PHYSICS,
  MAX_FLUTTER_RAD_PER_S,
  REWIND_PALETTE,
  createBurst,
  isAlive,
  particleAlpha,
  runConfetti,
  stepParticle,
  stepParticles,
} from './confetti.ts'
import { stubAnimationFrames, stubCanvas } from './testUtils.ts'

const desktop = { width: 1440, height: 900 }
const phone = { width: 390, height: 844 }

describe('createBurst', () => {
  it('is deterministic for a seed and differs between seeds', () => {
    const a = createBurst(mulberry32(7), desktop)
    expect(createBurst(mulberry32(7), desktop)).toEqual(a)
    expect(createBurst(mulberry32(8), desktop)).not.toEqual(a)
  })

  it('makes a gentler, smaller burst for the new-year preset, and fewer pieces on a phone', () => {
    const celebrate = createBurst(mulberry32(1), desktop, 'celebrate')
    expect(createBurst(mulberry32(1), desktop, 'gentle').length).toBeLessThan(celebrate.length)
    expect(createBurst(mulberry32(1), phone, 'celebrate').length).toBeLessThan(celebrate.length)
  })

  it('only uses brand palette colours', () => {
    const brand = new Set<string>([...Object.values(palette.green), ...Object.values(palette.spectrum).flat()])
    expect(CONFETTI_PALETTE.every((color) => brand.has(color))).toBe(true)
    const used = new Set(createBurst(mulberry32(3), desktop).map((p) => p.color))
    expect(used.size).toBeGreaterThan(5)
    expect([...used].every((color) => brand.has(color))).toBe(true)
    expect(used.has(palette.brandGreen)).toBe(true)
  })

  it('the rewind preset throws instant photos and film frames in Flashback colours, deterministically', () => {
    const brand = new Set<string>([...Object.values(palette.flashback), palette.brandGreen])
    const burst = createBurst(mulberry32(11), desktop, 'rewind')
    expect(createBurst(mulberry32(11), desktop, 'rewind')).toEqual(burst)
    expect(REWIND_PALETTE.every((color) => brand.has(color))).toBe(true)
    expect(burst.every((p) => p.shape === 'polaroid' || p.shape === 'film')).toBe(true)
    expect(new Set(burst.map((p) => p.shape)).size).toBe(2)
    expect(burst.every((p) => REWIND_PALETTE.includes(p.color))).toBe(true)
    expect(burst.length).toBeLessThan(createBurst(mulberry32(11), desktop, 'celebrate').length)
  })

  it('never flutters fast enough to flicker above 3 Hz', () => {
    for (const p of createBurst(mulberry32(5), desktop)) {
      expect(p.flutter).toBeGreaterThan(0)
      expect((p.flutter / (2 * Math.PI)) * 2).toBeLessThanOrEqual(3)
      expect(p.flutter).toBeLessThanOrEqual(MAX_FLUTTER_RAD_PER_S)
    }
  })

  it('starts on screen or just beyond its edges, with finite physics', () => {
    for (const p of createBurst(mulberry32(9), desktop)) {
      expect(p.x).toBeGreaterThanOrEqual(0)
      expect(p.x).toBeLessThanOrEqual(desktop.width)
      expect(p.y).toBeLessThanOrEqual(desktop.height * 1.05)
      expect(Number.isFinite(p.vx) && Number.isFinite(p.vy)).toBe(true)
      expect(p.size).toBeGreaterThan(4)
      expect(p.ttl).toBeGreaterThan(2)
    }
  })
})

describe('stepParticle', () => {
  const [sample] = createBurst(mulberry32(2), desktop)
  const particle = sample!

  it('is pure and deterministic', () => {
    const before = structuredClone(particle)
    expect(stepParticle(particle, 0.016)).toEqual(stepParticle(particle, 0.016))
    expect(particle).toEqual(before)
  })

  it('falls under gravity and loses speed to drag', () => {
    const still = { ...particle, vx: 0, vy: 0 }
    expect(stepParticle(still, 0.1).vy).toBeCloseTo(DEFAULT_PHYSICS.gravity * 0.1, 5)
    const fast = { ...particle, vx: 1000, vy: 0 }
    expect(Math.abs(stepParticle(fast, 0.1).vx)).toBeLessThan(1000)
  })

  it('reaches a terminal fall speed instead of accelerating forever', () => {
    let p = { ...particle, vx: 0, vy: 0 }
    for (let i = 0; i < 600; i++) p = stepParticle(p, 0.016)
    const terminal = DEFAULT_PHYSICS.gravity / DEFAULT_PHYSICS.drag
    expect(p.vy).toBeGreaterThan(terminal * 0.97)
    expect(p.vy).toBeLessThan(terminal * 1.05)
    expect(stepParticle(p, 0.016).vy).toBeCloseTo(p.vy, 3)
  })

  it('advances age, rotation, and tilt', () => {
    const next = stepParticle(particle, 0.5)
    expect(next.age).toBeCloseTo(particle.age + 0.5)
    expect(next.rotation).not.toBe(particle.rotation)
    expect(next.phase).not.toBe(particle.phase)
  })
})

describe('stepParticles', () => {
  it('drops expired pieces and pieces that fell off the bottom, keeps the rest', () => {
    const [base] = createBurst(mulberry32(4), desktop)
    const live = { ...base!, x: 100, y: 100, vx: 0, vy: 0, age: 0, ttl: 3 }
    const old = { ...live, age: 2.99, ttl: 3 }
    const fallen = { ...live, y: desktop.height + 100, vy: 200 }
    const next = stepParticles([live, old, fallen], 0.05, desktop)
    expect(next).toHaveLength(1)
    expect(next[0]!.age).toBeCloseTo(0.05)
    expect(isAlive(live, desktop)).toBe(true)
    expect(isAlive(fallen, desktop)).toBe(false)
  })

  it('empties out within the longest lifetime', () => {
    let particles = createBurst(mulberry32(6), desktop)
    for (let i = 0; i < 6 / 0.05; i++) particles = stepParticles(particles, 0.05, desktop)
    expect(particles).toHaveLength(0)
  })

  it('fades out smoothly instead of popping', () => {
    const [base] = createBurst(mulberry32(4), desktop)
    const p = { ...base!, ttl: 4 }
    expect(particleAlpha({ ...p, age: 0 })).toBe(1)
    expect(particleAlpha({ ...p, age: 2.7 })).toBe(1)
    const fading = particleAlpha({ ...p, age: 3.7 })
    expect(fading).toBeGreaterThan(0)
    expect(fading).toBeLessThan(1)
    expect(particleAlpha({ ...p, age: 4 })).toBe(0)
  })
})

describe('runConfetti', () => {
  beforeEach(() => {
    stubCanvas()
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    document.body.innerHTML = ''
  })

  it('mounts a click-through, hidden canvas and removes it once the pieces are gone', async () => {
    const frames = stubAnimationFrames()
    const onDone = vi.fn()
    const handle = runConfetti({ seed: 1, onDone })
    const canvas = document.querySelector('canvas')
    expect(canvas).not.toBeNull()
    expect(canvas!.style.pointerEvents).toBe('none')
    expect(canvas!.style.position).toBe('fixed')
    expect(canvas!.getAttribute('aria-hidden')).toBe('true')

    frames.flush(400, 50)
    await handle.done
    expect(document.querySelector('canvas')).toBeNull()
    expect(frames.pending()).toBe(0)
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it('stop() cleans up immediately, cancels the frame loop, and is idempotent', async () => {
    const frames = stubAnimationFrames()
    const remove = vi.spyOn(window, 'removeEventListener')
    const onDone = vi.fn()
    const handle = runConfetti({ seed: 1, onDone })
    frames.flush(3)
    handle.stop()
    handle.stop()
    await handle.done
    expect(document.querySelector('canvas')).toBeNull()
    expect(frames.pending()).toBe(0)
    expect(remove).toHaveBeenCalledWith('resize', expect.any(Function))
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it('leaves nothing behind when no 2D context is available', async () => {
    vi.restoreAllMocks()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    stubAnimationFrames()
    const handle = runConfetti()
    await handle.done
    expect(document.querySelector('canvas')).toBeNull()
  })
})
