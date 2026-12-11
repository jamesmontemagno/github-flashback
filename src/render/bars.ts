/** Bar charts (horizontal / vertical), the stacked language bar, and legends. */
import { withAlpha } from './color.ts'
import { type DrawEnv, withState } from './env.ts'
import type { Rect } from './layout.ts'
import { clamp, easeOutCubic, spreadProgress } from './motion.ts'
import { formatNumber } from './number.ts'
import { fillRoundRect, roundRect, trackColor } from './shapes.ts'
import { drawText, measureText } from './text.ts'

export interface BarItem {
  label: string
  value: number
  /** Bar colour; defaults to `theme.chart[i]` (cycled). */
  color?: string
  /** Override the printed value (default: `formatValue(value)`). */
  valueLabel?: string
}

export interface BarsOptions {
  orientation?: 'horizontal' | 'vertical'
  /** 0..1 reveal; bars grow in a stagger. */
  progress?: number
  /** Share of the reveal spent staggering the bars (0 = together, default 0.55). */
  stagger?: number
  /** Value that fills the full length (default: the largest value). */
  max?: number
  /** Gap between bars as a fraction of bar thickness (default 0.55). */
  gap?: number
  /** Corner radius as a fraction of bar thickness (default 0.5 = pill). */
  radius?: number
  /** Label font px (default derived from the bar thickness). */
  labelSize?: number
  showValues?: boolean
  formatValue?: (v: number) => string
  /** Dim every bar except this index. */
  highlight?: number
  /** Draw the faint full-length track behind each bar (default true). */
  track?: boolean
  colors?: readonly string[]
}

const defaultFormat = (v: number): string => formatNumber(v)

/** Lighter-to-solid gradient along the growth direction so flat bars still feel lit. */
function barFill(env: DrawEnv, color: string, from: number, to: number, vertical: boolean): CanvasGradient {
  const { ctx } = env
  const g = vertical ? ctx.createLinearGradient(0, from, 0, to) : ctx.createLinearGradient(from, 0, to, 0)
  g.addColorStop(0, color)
  g.addColorStop(1, withAlpha(color, 0.8))
  return g
}

/**
 * Draws a labelled bar chart inside `rect`. Horizontal: labels left, bars grow rightwards, values at the bar tips.
 * Vertical: bars grow upwards from the bottom, labels below, values above the tips. Returns the full-length bar
 * rects (what the bars reach at progress 1), in input order, so callers can add annotations.
 */
export function drawBars(env: DrawEnv, items: readonly BarItem[], rect: Rect, opts: BarsOptions = {}): Rect[] {
  const n = items.length
  if (n === 0 || rect.w <= 0 || rect.h <= 0) return []
  const { ctx, theme } = env
  const vertical = opts.orientation === 'vertical'
  const gapRatio = opts.gap ?? 0.55
  const max = Math.max(1e-9, opts.max ?? Math.max(...items.map((i) => i.value), 0))
  const p = clamp(opts.progress ?? 1)
  const fmt = opts.formatValue ?? defaultFormat
  const showValues = opts.showValues !== false
  const colors = opts.colors ?? theme.chart
  const colorOf = (i: number): string => items[i]?.color ?? colors[i % Math.max(1, colors.length)] ?? theme.accent
  const radiusRatio = opts.radius ?? 0.5
  const out: Rect[] = []

  const thickness = (vertical ? rect.w : rect.h) / (n + gapRatio * (n - 1))
  const gap = thickness * gapRatio
  const labelSize = opts.labelSize ?? Math.max(9, Math.min(thickness * (vertical ? 0.42 : 0.62), vertical ? 40 : 56))
  const labelStyle = { size: labelSize, weight: 500, color: theme.textMuted }
  const valueStyle = { size: labelSize, weight: 700, color: theme.text }
  const spread = opts.stagger ?? 0.55

  if (vertical) {
    const labelH = labelSize * 1.9
    const valueH = showValues ? labelSize * 1.7 : 0
    const barArea = Math.max(0, rect.h - labelH - valueH)
    const baseY = rect.y + rect.h - labelH
    items.forEach((item, i) => {
      const x = rect.x + i * (thickness + gap)
      const full = barArea * clamp(item.value / max)
      out.push({ x, y: baseY - full, w: thickness, h: full })
      const ip = easeOutCubic(spreadProgress(i, n, p, spread))
      const dim = opts.highlight !== undefined && opts.highlight !== i
      if (opts.track !== false) fillRoundRect(ctx, { x, y: baseY - barArea, w: thickness, h: barArea }, thickness * radiusRatio, trackColor(env))
      const h = full * ip
      if (h > 0.5) {
        withState(ctx, () => {
          ctx.globalAlpha *= dim ? 0.35 : 1
          fillRoundRect(ctx, { x, y: baseY - h, w: thickness, h }, Math.min(thickness * radiusRatio, h / 2), barFill(env, colorOf(i), baseY - h, baseY, true))
        })
      }
      const fitW = thickness + gap * 0.9
      drawText(env, item.label, x + thickness / 2, rect.y + rect.h - labelSize * 0.45, { ...labelStyle, align: 'center', alpha: dim ? 0.5 : 1 }, { maxWidth: fitW, minSize: 7 })
      if (showValues && ip > 0.02) {
        drawText(env, item.valueLabel ?? fmt(item.value * ip), x + thickness / 2, baseY - h - labelSize * 0.5, { ...valueStyle, align: 'center', alpha: ip * (dim ? 0.5 : 1) }, { maxWidth: fitW, minSize: 7 })
      }
    })
    return out
  }

  let labelW = 0
  let valueW = 0
  for (const item of items) {
    labelW = Math.max(labelW, measureText(env, item.label, labelStyle))
    if (showValues) valueW = Math.max(valueW, measureText(env, item.valueLabel ?? fmt(item.value), valueStyle))
  }
  labelW = Math.min(labelW, rect.w * 0.4)
  const pad = labelSize * 0.9
  const barX = rect.x + labelW + pad
  const barArea = Math.max(0, rect.w - labelW - pad - (showValues ? valueW + pad : 0))
  items.forEach((item, i) => {
    const y = rect.y + i * (thickness + gap)
    const full = barArea * clamp(item.value / max)
    out.push({ x: barX, y, w: full, h: thickness })
    const ip = easeOutCubic(spreadProgress(i, n, p, spread))
    const dim = opts.highlight !== undefined && opts.highlight !== i
    drawText(env, item.label, rect.x, y + thickness / 2, { ...labelStyle, baseline: 'middle', alpha: dim ? 0.5 : 1 }, { maxWidth: labelW, minSize: 8 })
    if (opts.track !== false) fillRoundRect(ctx, { x: barX, y, w: barArea, h: thickness }, thickness * radiusRatio, trackColor(env))
    const w = full * ip
    if (w > 0.5) {
      withState(ctx, () => {
        ctx.globalAlpha *= dim ? 0.35 : 1
        fillRoundRect(ctx, { x: barX, y, w, h: thickness }, Math.min(thickness * radiusRatio, w / 2), barFill(env, colorOf(i), barX, barX + w, false))
      })
    }
    if (showValues && ip > 0.02) {
      const tipX = barX + w + pad * 0.7
      drawText(env, item.valueLabel ?? fmt(item.value * ip), tipX, y + thickness / 2, { ...valueStyle, baseline: 'middle', alpha: ip * (dim ? 0.5 : 1) }, { maxWidth: rect.x + rect.w - tipX, minSize: 8 })
    }
  })
  return out
}

export interface StackSegment {
  label: string
  value: number
  color: string
}

export interface StackedBarOptions {
  /** 0..1 left-to-right reveal (default 1). */
  progress?: number
  /** Gap between segments px (default 3). */
  gap?: number
  /** Corner radius of the bar ends px (default half the height). */
  radius?: number
}

/**
 * Segmented proportional bar (e.g. languages) filling `rect`, revealed left to right. Returns each segment's rect.
 * The gap is taken out of the usable width first, so it never changes the proportions between segments.
 */
export function drawStackedBar(env: DrawEnv, segments: readonly StackSegment[], rect: Rect, opts: StackedBarOptions = {}): Rect[] {
  const total = segments.reduce((s, seg) => s + Math.max(0, seg.value), 0)
  if (total <= 0 || rect.w <= 0 || rect.h <= 0) return []
  const { ctx } = env
  const gap = opts.gap ?? 3
  const p = clamp(opts.progress ?? 1)
  const usable = Math.max(0, rect.w - gap * (segments.length - 1))
  const rects: Rect[] = []
  let x = rect.x
  for (const seg of segments) {
    const w = (Math.max(0, seg.value) / total) * usable
    rects.push({ x, y: rect.y, w, h: rect.h })
    x += w + gap
  }
  if (p <= 0) return rects
  const radius = Math.min(opts.radius ?? rect.h / 2, rect.h / 2)
  withState(ctx, () => {
    ctx.beginPath()
    ctx.rect(rect.x - 1, rect.y - 1, (rect.w + 2) * easeOutCubic(p), rect.h + 2)
    ctx.clip()
    segments.forEach((seg, i) => {
      const r = rects[i]
      if (!r || r.w < 0.5) return
      const first = i === 0
      const last = i === segments.length - 1
      const small = Math.min(radius, r.w / 2, 3)
      const radii: [number, number, number, number] = [first ? radius : small, last ? radius : small, last ? radius : small, first ? radius : small]
      ctx.beginPath()
      roundRect(ctx, r.x, r.y, r.w, r.h, radii)
      ctx.fillStyle = seg.color
      ctx.fill()
    })
  })
  return rects
}

export interface LegendItem {
  label: string
  color: string
  /** Muted trailing text, e.g. "42%". */
  value?: string
}

export interface LegendOptions {
  size?: number
  /** 'column' (default) stacks entries; 'row' flows left to right and wraps at `maxWidth`. */
  direction?: 'column' | 'row'
  maxWidth?: number
  /** Space between entries px (default size * 0.7). */
  gap?: number
  /** 0..1: entries fade in one after another. */
  progress?: number
}

/** Colour-dot legend. `(x, y)` is the top-left. Returns the bounding rect. */
export function drawLegend(env: DrawEnv, items: readonly LegendItem[], x: number, y: number, opts: LegendOptions = {}): Rect {
  const { ctx, theme } = env
  const size = opts.size ?? 18
  const gap = opts.gap ?? size * 0.7
  const dot = size * 0.5
  const rowH = size * 1.3
  const row = opts.direction === 'row'
  const p = clamp(opts.progress ?? 1)
  let cx = x
  let cy = y
  let maxX = x
  withState(ctx, () => {
    const baseAlpha = ctx.globalAlpha
    items.forEach((item, i) => {
      const ip = easeOutCubic(spreadProgress(i, items.length, p, 0.6))
      const labelW = measureText(env, item.label, { size, weight: 600 })
      const valueW = item.value ? measureText(env, item.value, { size, weight: 500 }) + size * 0.5 : 0
      const w = dot + size * 0.45 + labelW + valueW
      if (row && opts.maxWidth !== undefined && cx > x && cx + w > x + opts.maxWidth) {
        cx = x
        cy += rowH + gap * 0.35
      }
      if (ip > 0) {
        ctx.globalAlpha = baseAlpha * ip
        ctx.beginPath()
        ctx.arc(cx + dot / 2, cy + rowH / 2, dot / 2, 0, Math.PI * 2)
        ctx.fillStyle = item.color
        ctx.fill()
        const tx = cx + dot + size * 0.45
        drawText(env, item.label, tx, cy + rowH / 2, { size, weight: 600, baseline: 'middle', color: theme.text })
        if (item.value) drawText(env, item.value, tx + labelW + size * 0.5, cy + rowH / 2, { size, weight: 500, baseline: 'middle', color: theme.textMuted })
      }
      maxX = Math.max(maxX, cx + w)
      if (row) cx += w + gap
      else cy += rowH + gap * 0.35
    })
  })
  return { x, y, w: maxX - x, h: row ? cy + rowH - y : Math.max(0, cy - y - gap * 0.35) }
}
