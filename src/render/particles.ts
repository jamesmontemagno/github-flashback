/**
 * Deterministic particles. `particlesAt(t, seed, opts)` is a PURE closed-form function of time: the same
 * (t, seed, opts) always returns the same particles, and any frame can be rendered without simulating the earlier
 * ones. That is what makes scrubbing, preview, and frame-by-frame video export agree.
 */
import { hashSeed, mulberry32 } from '../util/rng.ts'
import { type DrawEnv, withState } from './env.ts'
import type { Rect } from './layout.ts'
import { clamp } from './motion.ts'
import { roundRect, spectrumStops } from './shapes.ts'

export type ParticleKind = 'burst' | 'fall' | 'rise' | 'twinkle'
export type ParticleShape = 'square' | 'circle' | 'bar' | 'spark'

export interface ParticleOptions {
  /**
   * burst: explodes from `origin` with drag + gravity (one shot unless `loop`).
   * fall / rise: drifts down / up across `area` and loops.
   * twinkle: fixed positions inside `area` that pulse in and out and loop.
   */
  kind?: ParticleKind
  count?: number
  /** Centre of a burst (px). */
  origin?: { x: number; y: number }
  /** Region for fall / rise / twinkle (px). */
  area?: Rect
  colors?: readonly string[]
  shapes?: readonly ParticleShape[]
  /** Seconds each particle lives (default 2.4; each particle varies +-25%). */
  duration?: number
  /** Time (s) at which emission begins (default 0). */
  start?: number
  /** Burst: launch speed px/s (default 700). Fall/rise: horizontal sway px (default 40). */
  spread?: number
  /** Downward acceleration px/s^2 for bursts (default 900). */
  gravity?: number
  /** Air drag 1/s for bursts (default 2.2). */
  drag?: number
  /** Particle size range px (default [8, 18]). */
  size?: readonly [number, number]
  loop?: boolean
  /** Burst direction: centre angle in radians (0 = right, -PI/2 = up) and half-width. Default full circle. */
  arc?: { center: number; half: number }
}

export interface Particle {
  x: number
  y: number
  /** Edge length / diameter px. */
  size: number
  /** Radians. */
  rotation: number
  color: string
  /** 0..1 */
  alpha: number
  shape: ParticleShape
  /** 0.3..1 paper-flip squash applied along the local y axis. */
  squash: number
}

const TAU = Math.PI * 2
const DEFAULT_SHAPES: readonly ParticleShape[] = ['square', 'square', 'circle', 'bar', 'spark']

/** Positive modulo. */
function mod(a: number, n: number): number {
  return ((a % n) + n) % n
}

/**
 * Every live particle at time `t` seconds. Particles that have not been emitted yet (or have expired, when not
 * looping) are omitted. Each particle's random draws come from its own seeded stream in a fixed order, so changing
 * `count` never changes the particles that already existed.
 */
export function particlesAt(t: number, seed: number | string, opts: ParticleOptions = {}): Particle[] {
  const kind = opts.kind ?? 'burst'
  const count = Math.max(0, Math.floor(opts.count ?? 80))
  const duration = Math.max(0.05, opts.duration ?? 2.4)
  const loop = opts.loop ?? kind !== 'burst'
  const start = opts.start ?? 0
  const colors = opts.colors && opts.colors.length > 0 ? opts.colors : spectrumStops
  const shapes = opts.shapes && opts.shapes.length > 0 ? opts.shapes : DEFAULT_SHAPES
  const [sizeMin, sizeMax] = opts.size ?? [8, 18]
  const origin = opts.origin ?? { x: 0, y: 0 }
  const area = opts.area ?? { x: 0, y: 0, w: 0, h: 0 }
  const spread = opts.spread ?? (kind === 'burst' ? 700 : 40)
  const gravity = opts.gravity ?? 900
  const k = Math.max(1e-3, opts.drag ?? 2.2)
  const arc = opts.arc ?? { center: 0, half: Math.PI }
  const out: Particle[] = []

  for (let i = 0; i < count; i++) {
    const rng = mulberry32(hashSeed(`${seed}:${i}`))
    const rDelay = rng()
    const rAngle = rng()
    const rSpeed = rng()
    const rSize = rng()
    const rColor = rng()
    const rShape = rng()
    const rRot = rng()
    const rSpin = rng()
    const rX = rng()
    const rY = rng()
    const rLife = rng()
    const rPhase = rng()

    const life = duration * (0.75 + 0.5 * rLife)
    const delay = rDelay * (kind === 'burst' ? duration * 0.12 : life)
    const local = t - start - delay
    if (local < 0) continue
    if (!loop && local > life) continue
    const tau = loop ? mod(local, life) : local
    const u = tau / life
    const size = sizeMin + (sizeMax - sizeMin) * rSize
    const color = colors[Math.floor(rColor * colors.length) % colors.length] ?? colors[0] ?? '#0FBF67'
    const shape = shapes[Math.floor(rShape * shapes.length) % shapes.length] ?? 'square'
    let x = 0
    let y = 0
    let alpha = 1
    let scale = 1
    const rotation = rRot * TAU + (rSpin - 0.5) * 9 * tau

    if (kind === 'burst') {
      const angle = arc.center + (rAngle * 2 - 1) * arc.half
      const speed = spread * (0.3 + 0.7 * rSpeed)
      const e = (1 - Math.exp(-k * tau)) / k
      x = origin.x + Math.cos(angle) * speed * e
      y = origin.y + Math.sin(angle) * speed * e + (gravity / k) * (tau - e)
      alpha = Math.min(1, tau / 0.06) * (1 - clamp((u - 0.65) / 0.35) ** 1.5)
    } else if (kind === 'fall' || kind === 'rise') {
      const margin = sizeMax * 2
      const travel = area.h + margin * 2
      const along = kind === 'fall' ? -margin + travel * u : area.h + margin - travel * u
      x = area.x + rX * area.w + Math.sin(u * TAU * (1 + rPhase) + rY * TAU) * spread
      y = area.y + along
      alpha = Math.min(1, u / 0.08) * Math.min(1, (1 - u) / 0.12)
    } else {
      x = area.x + rX * area.w
      y = area.y + rY * area.h
      const pulse = Math.sin(Math.PI * u)
      alpha = pulse * pulse
      scale = 0.4 + 0.6 * pulse
    }
    out.push({
      x,
      y,
      size: size * scale,
      rotation: kind === 'twinkle' ? 0 : rotation,
      color,
      alpha: clamp(alpha),
      shape,
      squash: 0.3 + 0.7 * Math.abs(Math.cos(tau * (3 + rSpin * 5) + rPhase * TAU)),
    })
  }
  return out
}

export interface DrawParticlesOptions {
  /** Soft glow behind each particle (default false: costs one radial gradient per particle). */
  glow?: boolean
}

/** Draws particles from `particlesAt`. Squares use the contribution-cell look (rounded, 22% radius). */
export function drawParticles(env: DrawEnv, particles: readonly Particle[], opts: DrawParticlesOptions = {}): void {
  const { ctx } = env
  withState(ctx, () => {
    for (const p of particles) {
      if (p.alpha <= 0.003 || p.size <= 0) continue
      ctx.globalAlpha = p.alpha
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(p.rotation)
      ctx.fillStyle = p.color
      const s = p.size
      if (opts.glow) {
        ctx.shadowColor = p.color
        ctx.shadowBlur = s * 1.2
      }
      switch (p.shape) {
        case 'circle':
          ctx.beginPath()
          ctx.arc(0, 0, s / 2, 0, TAU)
          ctx.fill()
          break
        case 'bar':
          ctx.scale(1, p.squash)
          ctx.beginPath()
          roundRect(ctx, -s * 0.9, -s * 0.28, s * 1.8, s * 0.56, s * 0.2)
          ctx.fill()
          break
        case 'spark': {
          const r = s * 0.7
          ctx.beginPath()
          ctx.moveTo(0, -r)
          ctx.quadraticCurveTo(0, 0, r, 0)
          ctx.quadraticCurveTo(0, 0, 0, r)
          ctx.quadraticCurveTo(0, 0, -r, 0)
          ctx.quadraticCurveTo(0, 0, 0, -r)
          ctx.fill()
          break
        }
        default:
          ctx.scale(1, p.squash)
          ctx.beginPath()
          roundRect(ctx, -s / 2, -s / 2, s, s, s * 0.22)
          ctx.fill()
      }
      ctx.restore()
    }
  })
}

/** `drawParticles(env, particlesAt(t, seed, opts))` with the theme chart colours when none are given. */
export function drawConfetti(env: DrawEnv, t: number, seed: number | string, opts: ParticleOptions & DrawParticlesOptions = {}): void {
  const colors = opts.colors ?? env.theme.chart
  drawParticles(env, particlesAt(t, seed, { ...opts, colors }), opts)
}
