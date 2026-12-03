/** Sparkline and area charts with monotone cubic smoothing (never overshoots the data). */
import { withAlpha } from './color.ts'
import { type DrawEnv, withState } from './env.ts'
import type { Rect } from './layout.ts'
import { clamp, easeInOutCubic } from './motion.ts'
import { drawGlow } from './shapes.ts'

export interface Point {
  x: number
  y: number
}

/**
 * Fritsch-Carlson monotone tangents (slopes dy/dx) for points with strictly increasing x. Guarantees the cubic
 * Hermite curve never overshoots between samples, so a flat month stays flat.
 */
export function monotoneTangents(pts: readonly Point[]): number[] {
  const n = pts.length
  const m: number[] = new Array<number>(n).fill(0)
  if (n < 2) return m
  const d: number[] = []
  for (let i = 0; i < n - 1; i++) {
    const a = pts[i]
    const b = pts[i + 1]
    d.push(a && b && b.x !== a.x ? (b.y - a.y) / (b.x - a.x) : 0)
  }
  m[0] = d[0] ?? 0
  m[n - 1] = d[n - 2] ?? 0
  for (let i = 1; i < n - 1; i++) {
    const d0 = d[i - 1] ?? 0
    const d1 = d[i] ?? 0
    m[i] = d0 * d1 <= 0 ? 0 : (d0 + d1) / 2
  }
  for (let i = 0; i < n - 1; i++) {
    const d0 = d[i] ?? 0
    if (d0 === 0) {
      m[i] = 0
      m[i + 1] = 0
      continue
    }
    const a = (m[i] ?? 0) / d0
    const b = (m[i + 1] ?? 0) / d0
    const s = a * a + b * b
    if (s > 9) {
      const k = 3 / Math.sqrt(s)
      m[i] = k * a * d0
      m[i + 1] = k * b * d0
    }
  }
  return m
}

/** Adds the smooth curve through `pts` to the current path (starting with `lineTo` from the current point). */
function curveTo(ctx: DrawEnv['ctx'], pts: readonly Point[], smooth: boolean): void {
  const tan = smooth ? monotoneTangents(pts) : []
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]
    const b = pts[i]
    if (!a || !b) continue
    if (!smooth) {
      ctx.lineTo(b.x, b.y)
      continue
    }
    const h = (b.x - a.x) / 3
    ctx.bezierCurveTo(a.x + h, a.y + h * (tan[i - 1] ?? 0), b.x - h, b.y - h * (tan[i] ?? 0), b.x, b.y)
  }
}

export interface LineOptions {
  /** 0..1 left-to-right draw-on (default 1). */
  progress?: number
  color?: string
  lineWidth?: number
  /** Fill under the curve with a fading gradient (default false for sparkline, true for `drawArea`). */
  area?: boolean
  /** Smooth with monotone cubic (default true). */
  smooth?: boolean
  /** 'last' = dot at the line front, 'peak' = dot on the maximum, 'none'. Default 'last'. */
  dots?: 'last' | 'peak' | 'none'
  /** 'zero' puts the baseline at 0 (default); 'min' stretches the data between its min and max. */
  baseline?: 'zero' | 'min'
  /** Fixed y-domain max (default the data max). */
  max?: number
  /** Padding inside rect (px) so strokes and dots are not clipped (default lineWidth * 2). */
  pad?: number
}

/** Maps values to canvas points: evenly spaced in x across `rect`, y inside `rect` per the baseline mode. */
export function linePoints(values: readonly number[], rect: Rect, opts: Pick<LineOptions, 'baseline' | 'max' | 'pad'> = {}): Point[] {
  const pad = opts.pad ?? 0
  const n = values.length
  if (n === 0) return []
  const hi = opts.max ?? Math.max(...values)
  const lo = opts.baseline === 'min' ? Math.min(...values) : Math.min(0, ...values)
  const span = hi - lo || 1
  const w = Math.max(0, rect.w - pad * 2)
  const h = Math.max(0, rect.h - pad * 2)
  return values.map((v, i) => ({
    x: rect.x + pad + (n === 1 ? w / 2 : (i / (n - 1)) * w),
    y: rect.y + pad + h - clamp((v - lo) / span) * h,
  }))
}

/**
 * Draws a smooth line (optionally with a soft area fill) of `values` inside `rect`. Returns the canvas points of the
 * samples so callers can place labels (e.g. month names) under them.
 */
export function drawSparkline(env: DrawEnv, values: readonly number[], rect: Rect, opts: LineOptions = {}): Point[] {
  const { ctx, theme } = env
  const lineWidth = opts.lineWidth ?? Math.max(2, rect.h * 0.03)
  const pad = opts.pad ?? lineWidth * 2
  const pts = linePoints(values, rect, { ...opts, pad })
  if (pts.length < 2) return pts
  const p = clamp(opts.progress ?? 1)
  if (p <= 0) return pts
  const color = opts.color ?? theme.accent
  const smooth = opts.smooth !== false
  const first = pts[0]
  const last = pts[pts.length - 1]
  if (!first || !last) return pts
  const baseY = rect.y + rect.h - pad
  const frontX = first.x + (last.x - first.x) * easeInOutCubic(p)

  withState(ctx, () => {
    ctx.beginPath()
    ctx.rect(rect.x - lineWidth * 4, rect.y - lineWidth * 4, frontX - rect.x + lineWidth * 4, rect.h + lineWidth * 8)
    ctx.clip()
    if (opts.area) {
      ctx.beginPath()
      ctx.moveTo(first.x, baseY)
      ctx.lineTo(first.x, first.y)
      curveTo(ctx, pts, smooth)
      ctx.lineTo(last.x, baseY)
      ctx.closePath()
      const g = ctx.createLinearGradient(0, rect.y, 0, baseY)
      g.addColorStop(0, withAlpha(color, 0.42))
      g.addColorStop(1, withAlpha(color, 0))
      ctx.fillStyle = g
      ctx.fill()
    }
    ctx.beginPath()
    ctx.moveTo(first.x, first.y)
    curveTo(ctx, pts, smooth)
    ctx.lineWidth = lineWidth
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.strokeStyle = color
    ctx.stroke()
  })

  const dots = opts.dots ?? 'last'
  if (dots !== 'none') {
    let dot: Point | undefined
    if (dots === 'peak') {
      const idx = values.indexOf(Math.max(...values))
      const target = pts[idx]
      if (target && target.x <= frontX + 0.5) dot = target
    } else {
      dot = yAt(pts, frontX, smooth)
    }
    if (dot) {
      drawGlow(env, dot.x, dot.y, lineWidth * 7, color, 0.55)
      withState(ctx, () => {
        ctx.beginPath()
        ctx.arc(dot.x, dot.y, lineWidth * 1.7, 0, Math.PI * 2)
        ctx.fillStyle = theme.dark ? '#FFFFFF' : color
        ctx.fill()
        ctx.lineWidth = lineWidth * 0.9
        ctx.strokeStyle = color
        ctx.stroke()
      })
    }
  }
  return pts
}

/** Same as `drawSparkline` with the area fill enabled. */
export function drawArea(env: DrawEnv, values: readonly number[], rect: Rect, opts: LineOptions = {}): Point[] {
  return drawSparkline(env, values, rect, { ...opts, area: opts.area ?? true })
}

/** Approximate point on the (smoothed) polyline at screen x, by linear interpolation of the samples around it. */
function yAt(pts: readonly Point[], x: number, smooth: boolean): Point {
  const tan = smooth ? monotoneTangents(pts) : []
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]
    const b = pts[i]
    if (!a || !b) continue
    if (x <= b.x || i === pts.length - 1) {
      const span = b.x - a.x || 1
      const u = clamp((x - a.x) / span)
      if (!smooth) return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u }
      const h = span
      const t2 = u * u
      const t3 = t2 * u
      const y = (2 * t3 - 3 * t2 + 1) * a.y + (t3 - 2 * t2 + u) * h * (tan[i - 1] ?? 0) + (-2 * t3 + 3 * t2) * b.y + (t3 - t2) * h * (tan[i] ?? 0)
      return { x: a.x + span * u, y }
    }
  }
  return pts[pts.length - 1] ?? { x, y: 0 }
}
