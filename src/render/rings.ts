/** Radial charts: donut, progress ring, 24h clock, and the hour histogram. */
import { withAlpha } from './color.ts'
import { type DrawEnv, withState } from './env.ts'
import type { Rect } from './layout.ts'
import { clamp, easeOutCubic, lerp, spreadProgress } from './motion.ts'
import { fillRoundRect, trackColor } from './shapes.ts'
import { drawText } from './text.ts'

const TAU = Math.PI * 2
const TOP = -Math.PI / 2

export interface DonutSegment {
  value: number
  color: string
  label?: string
}

export interface DonutOptions {
  /** Ring thickness px (default radius * 0.22). */
  thickness?: number
  /** 0..1 clockwise sweep reveal (default 1). */
  progress?: number
  /** Visible gap between segments px measured along the ring (default thickness * 0.25). */
  gap?: number
  /** Round segment ends (default true). */
  roundCaps?: boolean
  /** Draw the faint full ring behind the segments (default true). */
  track?: boolean
}

/** Angle span (radians) per segment, starting at 12 o'clock and going clockwise. Pure; tested. */
export function donutSpans(values: readonly number[]): { start: number; end: number }[] {
  const total = values.reduce((s, v) => s + Math.max(0, v), 0)
  let a = TOP
  return values.map((v) => {
    const span = total > 0 ? (Math.max(0, v) / total) * TAU : 0
    const out = { start: a, end: a + span }
    a += span
    return out
  })
}

/**
 * Donut chart centred at `(cx, cy)`; `radius` is the OUTER radius. Segments start at 12 o'clock and run clockwise,
 * revealed by a single sweep as `progress` goes 0..1.
 */
export function drawDonut(env: DrawEnv, segments: readonly DonutSegment[], cx: number, cy: number, radius: number, opts: DonutOptions = {}): void {
  if (radius <= 0) return
  const { ctx } = env
  const thickness = Math.min(opts.thickness ?? radius * 0.22, radius)
  const r = radius - thickness / 2
  const p = clamp(opts.progress ?? 1)
  const round = opts.roundCaps !== false
  const gapPx = opts.gap ?? thickness * 0.25
  const capInset = round ? thickness / 2 : 0
  const inset = (capInset + gapPx / 2) / r
  withState(ctx, () => {
    if (opts.track !== false) {
      ctx.beginPath()
      ctx.arc(cx, cy, r, 0, TAU)
      ctx.lineWidth = thickness
      ctx.strokeStyle = trackColor(env)
      ctx.stroke()
    }
    const sweepEnd = TOP + TAU * easeOutCubic(p)
    ctx.lineWidth = thickness
    ctx.lineCap = round ? 'round' : 'butt'
    const spans = donutSpans(segments.map((s) => s.value))
    spans.forEach((span, i) => {
      const seg = segments[i]
      if (!seg) return
      const a0 = span.start + inset
      const a1 = Math.min(span.end - inset, sweepEnd - inset)
      if (a1 <= a0) {
        if (span.end - span.start > 0 && sweepEnd > span.start + 0.001 && span.end - span.start <= inset * 2) {
          // sliver too small for a capped arc: draw a dot so the share is still visible
          ctx.beginPath()
          ctx.arc(cx + Math.cos((span.start + span.end) / 2) * r, cy + Math.sin((span.start + span.end) / 2) * r, thickness * 0.3, 0, TAU)
          ctx.fillStyle = seg.color
          ctx.fill()
        }
        return
      }
      ctx.beginPath()
      ctx.arc(cx, cy, r, a0, a1)
      ctx.strokeStyle = seg.color
      ctx.stroke()
    })
  })
}

export interface ProgressRingOptions {
  thickness?: number
  /** Animation progress 0..1 (default 1). */
  progress?: number
  /** Arc colour (default accent gradient). */
  color?: string
  /** Soft glow under the arc (default true on dark themes). */
  glow?: boolean
}

/**
 * Ring that fills clockwise from 12 o'clock to `value` (0..1) * `progress`. `radius` is the OUTER radius. Returns
 * the end-cap position so callers can attach a label or particle to it.
 */
export function drawProgressRing(env: DrawEnv, value: number, cx: number, cy: number, radius: number, opts: ProgressRingOptions = {}): { x: number; y: number; angle: number } {
  const { ctx, theme } = env
  const thickness = Math.min(opts.thickness ?? radius * 0.16, radius)
  const r = radius - thickness / 2
  const sweep = TAU * clamp(value) * easeOutCubic(clamp(opts.progress ?? 1))
  const end = TOP + sweep
  withState(ctx, () => {
    ctx.lineWidth = thickness
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, TAU)
    ctx.strokeStyle = trackColor(env)
    ctx.stroke()
    if (sweep <= 0.001) return
    let stroke: string | CanvasGradient = opts.color ?? theme.accent
    if (!opts.color && typeof ctx.createConicGradient === 'function') {
      const g = ctx.createConicGradient(TOP, cx, cy)
      g.addColorStop(0, theme.accentSoft)
      g.addColorStop(Math.max(0.02, Math.min(0.999, sweep / TAU)), theme.accent)
      g.addColorStop(1, theme.accent)
      stroke = g
    }
    if (opts.glow ?? theme.dark) {
      ctx.save()
      ctx.shadowColor = withAlpha(opts.color ?? theme.accent, 0.55)
      ctx.shadowBlur = thickness * 0.9
      ctx.beginPath()
      ctx.arc(cx, cy, r, TOP, end)
      ctx.lineCap = 'round'
      ctx.strokeStyle = stroke
      ctx.stroke()
      ctx.restore()
    }
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.arc(cx, cy, r, TOP, end)
    ctx.strokeStyle = stroke
    ctx.stroke()
  })
  return { x: cx + Math.cos(end) * r, y: cy + Math.sin(end) * r, angle: end }
}

export interface HourClockOptions {
  /** 0..1 reveal; bars rise in a sweep clockwise from midnight. */
  progress?: number
  /** Inner radius as a fraction of `radius` (default 0.42). */
  inner?: number
  /** Highlight the busiest hour in the accent colour (default true). */
  highlightPeak?: boolean
  /** Draw 12a / 6a / 12p / 6p labels outside the ring (default true). */
  labels?: boolean
  /** Bar thickness as a fraction of the angular slot (default 0.55). */
  barWidth?: number
}

/** Index of the largest value (first on ties); -1 for empty input. */
export function peakIndex(values: readonly number[]): number {
  let best = -1
  let max = -Infinity
  values.forEach((v, i) => {
    if (v > max) {
      max = v
      best = i
    }
  })
  return best
}

/**
 * 24-hour radial bar chart: midnight at 12 o'clock, hours run clockwise, bar length = activity. `radius` is the outer
 * radius of the tallest bar; the 12a/6a/12p/6p labels sit just OUTSIDE it (~radius * 1.18 + half a label), so leave
 * that margin in the rect or pass `labels: false`. Returns the peak hour index.
 */
export function drawHourClock(env: DrawEnv, hourly: readonly number[], cx: number, cy: number, radius: number, opts: HourClockOptions = {}): number {
  const { ctx, theme } = env
  const n = hourly.length || 24
  const peak = peakIndex(hourly)
  const max = Math.max(1e-9, ...hourly)
  const inner = radius * (opts.inner ?? 0.42)
  const slot = TAU / n
  const lineW = Math.max(2, (inner * TAU) / n * (opts.barWidth ?? 0.55))
  const p = clamp(opts.progress ?? 1)
  withState(ctx, () => {
    ctx.lineCap = 'round'
    ctx.lineWidth = Math.max(1, lineW * 0.35)
    ctx.beginPath()
    ctx.arc(cx, cy, inner * 0.82, 0, TAU)
    ctx.strokeStyle = trackColor(env)
    ctx.stroke()
    ctx.lineWidth = lineW
    hourly.forEach((v, i) => {
      const a = TOP + slot * (i + 0.5)
      const ip = easeOutCubic(spreadProgress(i, n, p, 0.6))
      const len = lerp(lineW * 0.2, radius - inner, Math.sqrt(clamp(v / max))) * ip
      const x0 = cx + Math.cos(a) * inner
      const y0 = cy + Math.sin(a) * inner
      const x1 = cx + Math.cos(a) * (inner + Math.max(0, len))
      const y1 = cy + Math.sin(a) * (inner + Math.max(0, len))
      ctx.beginPath()
      ctx.moveTo(x0, y0)
      ctx.lineTo(x1, y1)
      const isPeak = i === peak && opts.highlightPeak !== false
      ctx.strokeStyle = isPeak ? theme.accent : withAlpha(theme.accentSoft, lerp(0.22, 0.85, Math.sqrt(clamp(v / max))))
      ctx.stroke()
    })
    if (opts.labels !== false) {
      const size = Math.max(9, radius * 0.085)
      const marks: [number, string][] = [[0, '12a'], [6, '6a'], [12, '12p'], [18, '6p']]
      for (const [h, text] of marks) {
        const a = TOP + (TAU * h) / 24
        const d = radius + size * 1.25
        drawText(env, text, cx + Math.cos(a) * d, cy + Math.sin(a) * d, { size, weight: 600, color: theme.textMuted, align: 'center', baseline: 'middle', alpha: p })
      }
    }
  })
  return peak
}

export interface HourHistogramOptions {
  progress?: number
  highlightPeak?: boolean
  labels?: boolean
  /** Bar width as a fraction of the slot (default 0.68). */
  barWidth?: number
}

/**
 * 24-column histogram filling `rect` (midnight at the left). Bars grow upward in a left-to-right stagger; the peak
 * hour uses the accent, the rest a soft accent tint. Returns the peak hour index.
 */
export function drawHourHistogram(env: DrawEnv, hourly: readonly number[], rect: Rect, opts: HourHistogramOptions = {}): number {
  const { ctx, theme } = env
  const n = hourly.length || 24
  const peak = peakIndex(hourly)
  const max = Math.max(1e-9, ...hourly)
  const p = clamp(opts.progress ?? 1)
  const slot = rect.w / n
  const barW = slot * (opts.barWidth ?? 0.68)
  const labelSize = Math.max(9, Math.min(slot * 0.6, 28))
  const labelH = opts.labels === false ? 0 : labelSize * 2
  const plotH = Math.max(0, rect.h - labelH)
  withState(ctx, () => {
    hourly.forEach((v, i) => {
      const x = rect.x + i * slot + (slot - barW) / 2
      const ip = easeOutCubic(spreadProgress(i, n, p, 0.6))
      const full = Math.max(barW * 0.5, plotH * clamp(v / max))
      const h = full * ip
      fillRoundRect(ctx, { x, y: rect.y, w: barW, h: plotH }, barW / 2, trackColor(env))
      if (h > 0.5) {
        const isPeak = i === peak && opts.highlightPeak !== false
        fillRoundRect(ctx, { x, y: rect.y + plotH - h, w: barW, h }, Math.min(barW / 2, h / 2), isPeak ? theme.accent : withAlpha(theme.accentSoft, lerp(0.3, 0.85, clamp(v / max))))
      }
    })
    if (opts.labels !== false) {
      const marks: [number, string][] = [[0, '12a'], [6, '6a'], [12, '12p'], [18, '6p'], [23, '11p']]
      for (const [h, text] of marks) {
        const x = rect.x + h * slot + slot / 2
        drawText(env, text, x, rect.y + rect.h - labelSize * 0.35, { size: labelSize, weight: 500, color: theme.textMuted, align: 'center', alpha: p }, { maxWidth: slot * 3.2, minSize: 7 })
      }
    }
  })
  return peak
}
