/** Backgrounds: theme gradient/flat fill, soft glows, optional dither grain, dot grid, and vignette. */
import { type DrawEnv, withState } from './env.ts'
import { createSurface } from './surface.ts'
import { drawGlow } from './shapes.ts'
import { drawSunsetPrint } from './sunset.ts'
import { isSunsetPrint } from './themes.ts'
import { unitOf } from './layout.ts'
import { withAlpha } from './color.ts'
import { mulberry32 } from '../util/rng.ts'
import type { RenderEnv } from './types.ts'

export interface BackgroundOptions {
  /** Multiplier on the theme's glow strength (default 1). 0 = flat colour. */
  glow?: number
  /** Time in seconds: glows drift very slowly on a closed orbit (default 0 = static). */
  t?: number
  /**
   * Seeded film-grain / dither strength 0..0.1 (default 0.03). It hides gradient banding on dark surfaces.
   * Pass 0 for video frames if you want the cheapest H.264 encode.
   */
  grain?: number
  /** Dot-grid texture opacity 0..1 (default 0 = off). Fades out away from `dotFocus`. */
  dots?: number
  /** Where the dot grid is strongest, as fractions of the canvas (default top-right). */
  dotFocus?: { x: number; y: number }
  /** Edge darkening 0..1 on dark themes (default 0). */
  vignette?: number
  /** Grain pattern seed (default 1). */
  seed?: number
}

const GRAIN_TILE = 192
const grainSources = new Map<number, ReturnType<typeof createSurface>>()

function grainSource(seed: number): ReturnType<typeof createSurface> {
  const hit = grainSources.get(seed)
  if (hit) return hit
  const s = createSurface(GRAIN_TILE, GRAIN_TILE, { dpr: 1 })
  const img = s.ctx.createImageData(GRAIN_TILE, GRAIN_TILE)
  const rng = mulberry32(seed * 7919 + 17)
  for (let i = 0; i < img.data.length; i += 4) {
    const v = rng() < 0.5 ? 0 : 255
    img.data[i] = v
    img.data[i + 1] = v
    img.data[i + 2] = v
    img.data[i + 3] = Math.round(rng() * 255)
  }
  s.ctx.putImageData(img, 0, 0)
  if (grainSources.size > 4) grainSources.clear()
  grainSources.set(seed, s)
  return s
}

function drawGrain(env: DrawEnv, w: number, h: number, strength: number, seed: number): void {
  if (strength <= 0) return
  const { ctx } = env
  const src = grainSource(seed)
  withState(ctx, () => {
    ctx.globalAlpha = Math.min(1, strength * 1.8)
    const pattern = ctx.createPattern(src.canvas, 'repeat')
    if (!pattern) return
    ctx.fillStyle = pattern
    ctx.fillRect(0, 0, w, h)
  })
}

/** CSS-style gradient line (0deg = to top, 90deg = to right) spanning the rect, as canvas endpoints. */
export function gradientLine(w: number, h: number, angleDeg: number): { x0: number; y0: number; x1: number; y1: number } {
  const a = (angleDeg * Math.PI) / 180
  const dx = Math.sin(a)
  const dy = -Math.cos(a)
  const len = Math.abs(w * dx) + Math.abs(h * dy)
  const cx = w / 2
  const cy = h / 2
  return { x0: cx - (dx * len) / 2, y0: cy - (dy * len) / 2, x1: cx + (dx * len) / 2, y1: cy + (dy * len) / 2 }
}

/**
 * Paints the full canvas background for `env.theme`: gradient (or flat `bg`), the theme's radial glows scaled by
 * `opts.glow`, then optional dot grid, vignette, and grain. Pure function of `(env, opts)`; call it first each frame.
 */
export function drawBackground(env: RenderEnv, opts: BackgroundOptions = {}): void {
  const { ctx, theme, size } = env
  const { width: w, height: h } = size
  const short = Math.min(w, h)
  const t = opts.t ?? 0
  withState(ctx, () => {
    if (isSunsetPrint(theme)) return drawSunsetPrint(env)
    if (theme.gradient) {
      const { x0, y0, x1, y1 } = gradientLine(w, h, theme.gradient.angleDeg)
      const g = ctx.createLinearGradient(x0, y0, x1, y1)
      for (const [stop, color] of theme.gradient.stops) g.addColorStop(stop, color)
      ctx.fillStyle = g
    } else {
      ctx.fillStyle = theme.bg
    }
    ctx.fillRect(0, 0, w, h)
  })
  const glowK = opts.glow ?? 1
  if (glowK > 0) {
    theme.glows.forEach((g, i) => {
      const phase = i * 2.1
      const dx = Math.sin(t * 0.21 + phase) * 0.03
      const dy = Math.cos(t * 0.17 + phase) * 0.03
      drawGlow(env, (g.x + dx) * w, (g.y + dy) * h, g.r * short, g.color, Math.min(1, g.alpha * glowK), 'cosine')
    })
  }
  if ((opts.dots ?? 0) > 0) drawDotGrid(env, size.width, size.height, opts.dots ?? 0, opts.dotFocus)
  if ((opts.vignette ?? 0) > 0 && theme.dark) {
    withState(ctx, () => {
      const r = Math.hypot(w, h) / 2
      const g = ctx.createRadialGradient(w / 2, h / 2, r * 0.45, w / 2, h / 2, r)
      g.addColorStop(0, 'rgba(0,0,0,0)')
      g.addColorStop(1, `rgba(0,0,0,${Math.min(1, opts.vignette ?? 0)})`)
      ctx.fillStyle = g
      ctx.fillRect(0, 0, w, h)
    })
  }
  drawGrain(env, w, h, opts.grain ?? 0.03, opts.seed ?? 1)
}

/** Dot-grid texture (like graph paper) over a `w x h` area; spacing scales with the canvas. */
function drawDotGrid(env: DrawEnv, w: number, h: number, alpha: number, focus = { x: 0.85, y: 0.1 }): void {
  const { ctx, theme } = env
  const u = unitOf({ width: w, height: h })
  const step = 36 * u
  const radius = Math.max(0.8, 1.6 * u)
  const fx = focus.x * w
  const fy = focus.y * h
  const maxD = Math.hypot(Math.max(fx, w - fx), Math.max(fy, h - fy))
  const buckets = 5
  const paths: Path2D[] = Array.from({ length: buckets }, () => new Path2D())
  for (let y = step / 2; y < h; y += step) {
    for (let x = step / 2; x < w; x += step) {
      const k = Math.max(0, 1 - Math.hypot(x - fx, y - fy) / maxD) ** 1.4
      const b = Math.min(buckets - 1, Math.floor(k * buckets))
      const p = paths[b]
      if (p) {
        p.moveTo(x + radius, y)
        p.arc(x, y, radius, 0, Math.PI * 2)
      }
    }
  }
  withState(ctx, () => {
    const base = theme.dark ? '#FFFFFF' : '#101411'
    paths.forEach((p, i) => {
      ctx.fillStyle = withAlpha(base, alpha * ((i + 1) / buckets) * 0.6)
      ctx.fill(p)
    })
  })
}
