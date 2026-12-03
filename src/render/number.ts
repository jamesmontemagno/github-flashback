/** Big hero numbers: count-up, tabular digits, unit + label, accent gradient. */
import { type DrawEnv, withState } from './env.ts'
import type { Rect } from './layout.ts'
import { MONO, SANS, font } from './fonts.ts'
import { type Easing, clamp, countUp, easeOutCubic } from './motion.ts'
import { sanitizeText } from './text-layout.ts'

const nf = new Map<number, Intl.NumberFormat>()

/** `12,345` / `1,234.5` (en-US grouping, fixed number of decimals). Non-finite input renders as `0`. */
export function formatNumber(n: number, decimals = 0): string {
  const v = Number.isFinite(n) ? n : 0
  let f = nf.get(decimals)
  if (!f) {
    f = new Intl.NumberFormat('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
    nf.set(decimals, f)
  }
  return f.format(v)
}

/** `842`, `1.2K`, `12K`, `3.4M`: at most 3 significant digits plus a suffix. */
export function formatCompact(n: number): string {
  const v = Number.isFinite(n) ? n : 0
  const abs = Math.abs(v)
  const units: [number, string][] = [
    [1e9, 'B'],
    [1e6, 'M'],
    [1e3, 'K'],
  ]
  for (const [size, suffix] of units) {
    if (abs >= size) {
      const x = v / size
      const s = Math.abs(x) >= 10 ? x.toFixed(0) : x.toFixed(1)
      return `${s.replace(/\.0$/, '')}${suffix}`
    }
  }
  return String(Math.round(v))
}

export interface BigNumberOptions {
  /** Font size px of the number. */
  size: number
  /** Default 800. */
  weight?: number
  /** Which side of `x` the whole group (number + unit) hangs from. Default 'left'. The label follows it. */
  align?: 'left' | 'center' | 'right'
  /** 'alphabetic': `y` is the digit baseline (default). 'middle': `y` is the vertical centre of the digits. */
  baseline?: 'alphabetic' | 'middle'
  /** Solid colour, default `theme.text`. */
  color?: string
  /** Fill with the theme accent gradient (accentSoft -> accent) instead of a flat colour. */
  gradient?: boolean
  /** Small text after the number, baseline-aligned (e.g. "commits", "%", "day streak"). */
  unit?: string
  /** Unit size relative to `size` (default 0.34). */
  unitScale?: number
  /** Muted caption below the number. */
  label?: string
  /** Caption size relative to `size` (default 0.2). */
  labelScale?: number
  /** Count-up progress 0..1 (default 1 = final value). */
  progress?: number
  ease?: Easing
  /** Digits after the decimal point (default 0). */
  decimals?: number
  /** Custom formatter. Overrides `decimals`. */
  format?: (n: number) => string
  /**
   * Fixed-width digit cells (default true) so a counting number does not jitter. Set false for a static hero
   * number to get the font's natural proportional spacing.
   */
  tabular?: boolean
  /** Shrinks the whole group so it never exceeds this width px. */
  maxWidth?: number
  /** Use Mona Sans Mono. */
  mono?: boolean
  alpha?: number
}

export interface BigNumberResult {
  /** Bounding box of the digits + unit (excludes label). */
  rect: Rect
  /** Alphabetic baseline y of the digits. */
  baseline: number
  /** Font size actually used after `maxWidth` fitting. */
  size: number
  /** The text that was drawn. */
  text: string
  /** Bottom y of the label (or of the digits when there is no label). */
  bottom: number
}

/**
 * Draws a huge number at `(x, y)`. The group is positioned by the FINAL value's width, so as `progress` counts up
 * the digits grow from the right edge of that box (odometer style) and nothing else moves. Returns metrics so
 * callers can stack content under it.
 */
export function drawBigNumber(env: DrawEnv, value: number, x: number, y: number, opts: BigNumberOptions): BigNumberResult {
  const { ctx, theme } = env
  const p = clamp(opts.progress ?? 1)
  const decimals = opts.decimals ?? 0
  const fmt = opts.format ?? ((n: number) => formatNumber(n, decimals))
  const finalText = sanitizeText(fmt(value), { singleLine: true })
  const text = p >= 1 ? finalText : sanitizeText(fmt(countUp(value, p, opts.ease ?? easeOutCubic)), { singleLine: true })
  const family = opts.mono ? MONO : SANS
  const tabular = opts.tabular !== false
  const weight = opts.weight ?? 800
  const unitText = opts.unit ? sanitizeText(opts.unit, { singleLine: true }) : ''

  return withState(ctx, () => {
    ctx.textBaseline = 'alphabetic'
    ctx.textAlign = 'left'
    ctx.fontKerning = 'normal'
    ctx.letterSpacing = '0px'

    const measureGroup = (size: number) => {
      ctx.font = font(weight, size, family)
      let cell = 0
      for (let d = 0; d <= 9; d++) cell = Math.max(cell, ctx.measureText(String(d)).width)
      const widthOf = (s: string): number => {
        if (!tabular) return ctx.measureText(s).width
        let w = 0
        for (const ch of s) w += ch >= '0' && ch <= '9' ? cell : ctx.measureText(ch).width
        return w
      }
      const numFinal = widthOf(finalText)
      const unitSize = size * (opts.unitScale ?? 0.34)
      let unitW = 0
      if (unitText) {
        ctx.font = font(Math.min(weight, 600), unitSize, family)
        unitW = ctx.measureText(unitText).width
        ctx.font = font(weight, size, family)
      }
      const gap = unitText ? size * 0.14 : 0
      return { cell, widthOf, numFinal, unitSize, unitW, gap, total: numFinal + gap + unitW }
    }

    let size = opts.size
    let m = measureGroup(size)
    if (opts.maxWidth !== undefined && m.total > opts.maxWidth && m.total > 0) {
      size = Math.max(1, size * (Math.max(0, opts.maxWidth) / m.total))
      m = measureGroup(size)
    }

    ctx.font = font(weight, size, family)
    const digitH = ctx.measureText('0').actualBoundingBoxAscent || size * 0.72
    const baseline = opts.baseline === 'middle' ? y + digitH / 2 : y
    const left = opts.align === 'center' ? x - m.total / 2 : opts.align === 'right' ? x - m.total : x
    ctx.globalAlpha *= opts.alpha ?? 1

    let fill: string | CanvasGradient = opts.color ?? theme.text
    if (opts.gradient) {
      const g = ctx.createLinearGradient(left, baseline - digitH, left + m.numFinal, baseline)
      g.addColorStop(0, theme.accentSoft)
      g.addColorStop(1, theme.accent)
      fill = g
    }
    ctx.fillStyle = fill
    ctx.font = font(weight, size, family)
    let cx = left + m.numFinal - m.widthOf(text)
    if (tabular) {
      for (const ch of text) {
        const isDigit = ch >= '0' && ch <= '9'
        const w = ctx.measureText(ch).width
        if (isDigit) {
          ctx.fillText(ch, cx + (m.cell - w) / 2, baseline)
          cx += m.cell
        } else {
          ctx.fillText(ch, cx, baseline)
          cx += w
        }
      }
    } else {
      ctx.fillText(text, cx, baseline)
    }

    if (unitText) {
      ctx.font = font(Math.min(weight, 600), m.unitSize, family)
      ctx.fillStyle = theme.textMuted
      ctx.fillText(unitText, left + m.numFinal + m.gap, baseline)
    }

    let bottom = baseline
    if (opts.label) {
      const labelSize = size * (opts.labelScale ?? 0.2)
      ctx.font = font(500, labelSize, SANS)
      ctx.fillStyle = theme.textMuted
      ctx.textAlign = opts.align === 'center' ? 'center' : opts.align === 'right' ? 'right' : 'left'
      const labelX = opts.align === 'center' ? left + m.total / 2 : opts.align === 'right' ? left + m.total : left
      const labelY = baseline + labelSize * 1.8
      ctx.fillText(sanitizeText(opts.label, { singleLine: true }), labelX, labelY)
      bottom = labelY + labelSize * 0.25
    }
    return { rect: { x: left, y: baseline - digitH, w: m.total, h: digitH }, baseline, size, text, bottom }
  })
}
