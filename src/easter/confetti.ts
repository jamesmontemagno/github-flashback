/**
 * Tiny confetti engine: a pure, seedable particle model (`createBurst`, `stepParticles`) and a canvas runner.
 * Only brand-palette colours; slow flutter so nothing flickers faster than 3 Hz; cleans up after itself.
 * Loaded on demand by the easter eggs so it stays out of the main bundle.
 */
import { green, spectrum } from '../brand/colors.ts'
import { mulberry32, pick, range } from '../util/rng.ts'
import type { Rng } from '../util/rng.ts'

export type ConfettiPreset = 'celebrate' | 'gentle'
export type ParticleShape = 'rect' | 'ribbon' | 'dot'

export interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  /** Long edge in CSS px. */
  size: number
  rotation: number
  spin: number
  /** Tilt phase; the flat side shows as |cos(phase)|. */
  phase: number
  flutter: number
  age: number
  ttl: number
  color: string
  shape: ParticleShape
}

export interface Bounds {
  width: number
  height: number
}

export interface Physics {
  /** px/s² */
  gravity: number
  /** Velocity decay per second. */
  drag: number
}

export const DEFAULT_PHYSICS: Physics = { gravity: 560, drag: 2.1 }

/** |cos| of the tilt phase crosses zero twice per cycle, so 1.4 Hz of phase is 2.8 flickers a second: under 3. */
export const MAX_FLUTTER_RAD_PER_S = 2 * Math.PI * 1.4

/** Green leads, then the spectrum; every entry comes straight from `src/brand/colors.ts`. */
export const CONFETTI_PALETTE: readonly string[] = [
  green[4],
  green[4],
  green[3],
  green[2],
  spectrum.blue[1],
  spectrum.blue[2],
  spectrum.indigo[1],
  spectrum.purple[1],
  spectrum.purple[2],
  spectrum.pink[1],
  spectrum.pink[2],
  spectrum.red[0],
  spectrum.orange[0],
  spectrum.yellow[0],
]

const MAX_DT = 0.05
const MAX_RUN_SECONDS = 8
const FADE_SHARE = 0.3
const MIN_FLAT = 0.2

interface Cannon {
  x: number
  y: number
  /** Degrees; -90 is straight up. */
  angle: number
  spread: number
  count: number
  speed: readonly [number, number]
}

interface PresetSpec {
  cannons: readonly Cannon[]
  rain: number
  ttl: readonly [number, number]
}

const PRESETS: Record<ConfettiPreset, PresetSpec> = {
  celebrate: {
    cannons: [
      { x: 0.05, y: 1.02, angle: -64, spread: 22, count: 70, speed: [900, 1500] },
      { x: 0.95, y: 1.02, angle: -116, spread: 22, count: 70, speed: [900, 1500] },
    ],
    rain: 50,
    ttl: [2.8, 4.4],
  },
  gentle: {
    cannons: [{ x: 0.5, y: 1.02, angle: -90, spread: 36, count: 56, speed: [700, 1100] }],
    rain: 24,
    ttl: [2.4, 3.6],
  },
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

function makeParticle(rng: Rng, x: number, y: number, vx: number, vy: number, ttl: readonly [number, number], scale: number): Particle {
  return {
    x,
    y,
    vx,
    vy,
    size: range(rng, 7, 13) * scale,
    rotation: range(rng, 0, Math.PI * 2),
    spin: range(rng, -5, 5),
    phase: range(rng, 0, Math.PI * 2),
    flutter: range(rng, 2.5, MAX_FLUTTER_RAD_PER_S),
    age: 0,
    ttl: range(rng, ttl[0], ttl[1]),
    color: pick(rng, CONFETTI_PALETTE),
    shape: pick(rng, ['rect', 'rect', 'ribbon', 'dot'] as const),
  }
}

/** Everything the burst needs is drawn from `rng` in a fixed order, so a seed always gives the same confetti. */
export function createBurst(rng: Rng, bounds: Bounds, preset: ConfettiPreset = 'celebrate'): Particle[] {
  const spec = PRESETS[preset]
  const crowd = clamp((bounds.width * bounds.height) / (1440 * 900), 0.5, 1)
  const reach = clamp(bounds.height / 900, 0.7, 1.15)
  const scale = bounds.width < 600 ? 0.85 : 1
  const particles: Particle[] = []

  for (const cannon of spec.cannons) {
    const count = Math.round(cannon.count * crowd)
    for (let i = 0; i < count; i++) {
      const angle = ((cannon.angle + range(rng, -cannon.spread, cannon.spread)) * Math.PI) / 180
      const speed = range(rng, cannon.speed[0], cannon.speed[1]) * reach
      particles.push(
        makeParticle(rng, cannon.x * bounds.width, cannon.y * bounds.height, Math.cos(angle) * speed, Math.sin(angle) * speed, spec.ttl, scale),
      )
    }
  }

  const rain = Math.round(spec.rain * crowd)
  for (let i = 0; i < rain; i++) {
    particles.push(
      makeParticle(rng, range(rng, 0, bounds.width), -range(rng, 12, bounds.height * 0.5), range(rng, -30, 30), range(rng, 40, 160), spec.ttl, scale),
    )
  }
  return particles
}

/** One pure physics step: gravity plus exponential drag. Returns a new particle. */
export function stepParticle(particle: Particle, dt: number, physics: Physics = DEFAULT_PHYSICS): Particle {
  const damp = Math.exp(-physics.drag * dt)
  const vx = particle.vx * damp
  const vy = particle.vy * damp + physics.gravity * dt
  return {
    ...particle,
    x: particle.x + vx * dt,
    y: particle.y + vy * dt,
    vx,
    vy,
    rotation: particle.rotation + particle.spin * dt,
    phase: particle.phase + particle.flutter * dt,
    age: particle.age + dt,
  }
}

export function isAlive(particle: Particle, bounds: Bounds): boolean {
  return particle.age < particle.ttl && !(particle.y > bounds.height + 40 && particle.vy > 0)
}

/** Steps every particle and drops the ones that expired or fell off the bottom. */
export function stepParticles(particles: readonly Particle[], dt: number, bounds: Bounds, physics: Physics = DEFAULT_PHYSICS): Particle[] {
  const next: Particle[] = []
  for (const particle of particles) {
    const stepped = stepParticle(particle, dt, physics)
    if (isAlive(stepped, bounds)) next.push(stepped)
  }
  return next
}

/** 1 for most of a particle's life, easing to 0 over the last 30%. */
export function particleAlpha(particle: Particle): number {
  return clamp((particle.ttl - particle.age) / (particle.ttl * FADE_SHARE), 0, 1)
}

export function drawParticles(ctx: CanvasRenderingContext2D, particles: readonly Particle[], dpr: number): void {
  for (const p of particles) {
    const alpha = particleAlpha(p)
    if (alpha <= 0) continue
    const cos = Math.cos(p.rotation) * dpr
    const sin = Math.sin(p.rotation) * dpr
    ctx.setTransform(cos, sin, -sin, cos, p.x * dpr, p.y * dpr)
    ctx.globalAlpha = alpha
    ctx.fillStyle = p.color
    const flat = Math.max(MIN_FLAT, Math.abs(Math.cos(p.phase)))
    if (p.shape === 'dot') {
      ctx.beginPath()
      ctx.ellipse(0, 0, p.size * 0.4, p.size * 0.4 * flat, 0, 0, Math.PI * 2)
      ctx.fill()
    } else {
      const w = p.shape === 'ribbon' ? p.size * 1.6 : p.size
      const h = (p.shape === 'ribbon' ? p.size * 0.28 : p.size * 0.55) * flat
      ctx.fillRect(-w / 2, -h / 2, w, h)
    }
  }
  ctx.globalAlpha = 1
  ctx.setTransform(1, 0, 0, 1, 0, 0)
}

export interface ConfettiOptions {
  preset?: ConfettiPreset
  /** Seed for a reproducible burst; defaults to the clock. */
  seed?: number
  container?: HTMLElement
  onDone?: () => void
}

export interface ConfettiHandle {
  /** Ends the burst now and removes the canvas. Safe to call more than once. */
  stop(): void
  /** Resolves once the canvas is gone, whether it ran out or was stopped. */
  done: Promise<void>
}

/** Paints one burst on a fixed, click-through, aria-hidden canvas and removes it when the last piece has faded. */
export function runConfetti(options: ConfettiOptions = {}): ConfettiHandle {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) return { stop() {}, done: Promise.resolve() }

  canvas.setAttribute('aria-hidden', 'true')
  canvas.className = 'wr-egg-confetti'
  Object.assign(canvas.style, {
    position: 'fixed',
    inset: '0',
    width: '100%',
    height: '100%',
    pointerEvents: 'none',
    zIndex: '1090',
  })
  ;(options.container ?? document.body).appendChild(canvas)

  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  let bounds: Bounds = { width: 0, height: 0 }
  const measure = () => {
    bounds = {
      width: canvas.clientWidth || window.innerWidth,
      height: canvas.clientHeight || window.innerHeight,
    }
    canvas.width = Math.max(1, Math.round(bounds.width * dpr))
    canvas.height = Math.max(1, Math.round(bounds.height * dpr))
  }
  measure()

  const rng = mulberry32(options.seed ?? Date.now())
  let particles = createBurst(rng, bounds, options.preset ?? 'celebrate')
  let raf = 0
  let last: number | null = null
  let elapsed = 0
  let finished = false
  let resolveDone: () => void = () => {}
  const done = new Promise<void>((resolve) => {
    resolveDone = resolve
  })

  const finish = () => {
    if (finished) return
    finished = true
    cancelAnimationFrame(raf)
    window.removeEventListener('resize', measure)
    canvas.remove()
    options.onDone?.()
    resolveDone()
  }

  const frame = (now: number) => {
    if (finished) return
    const dt = last === null ? 0 : Math.min((now - last) / 1000, MAX_DT)
    last = now
    elapsed += dt
    particles = stepParticles(particles, dt, bounds)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    drawParticles(ctx, particles, dpr)
    if (particles.length === 0 || elapsed > MAX_RUN_SECONDS) finish()
    else raf = requestAnimationFrame(frame)
  }

  window.addEventListener('resize', measure)
  raf = requestAnimationFrame(frame)
  return { stop: finish, done }
}
