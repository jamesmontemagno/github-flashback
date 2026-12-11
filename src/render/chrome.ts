/** Shared brand chrome for cards and video frames: header (lockup + label), footer, eyebrow label. */
import { brandConfig } from '../brand/brand.config.ts'
import { type DrawEnv, withState } from './env.ts'
import type { Layout, Rect } from './layout.ts'
import { drawLockup } from './logo.ts'
import { drawTapeStripe } from './sunset.ts'
import { isSunsetPrint } from './themes.ts'
import { drawChip, roundRect } from './shapes.ts'
import { drawText, measureText } from './text.ts'

/** Match the chapter stripes on the sleeve, leaving space for the year and any partial-year label. */
export function drawCardLockup(env: DrawEnv, safe: Rect, height: number, partial: boolean) {
  const { clear } = drawLockup(env, safe.x, safe.y, height)
  const x = clear.x + clear.w + height * 0.62
  if (isSunsetPrint(env.theme) && x + height * 3 < safe.x + safe.w * (partial ? 0.4 : 0.53)) {
    drawTapeStripe(env.ctx, { x, y: safe.y + height * 0.16, w: height * 2.7, h: height * 0.68 }, env.theme.chart.slice(0, 5))
  }
}

export interface HeaderOptions {
  /** Right-aligned chip text, e.g. "Year in review 2025". Defaults to "Year in review". */
  label?: string
  /** Lockup height in design units (1080-based, default 34). */
  logoUnits?: number
  /** Opacity multiplier for reveals. */
  alpha?: number
}

/**
 * Brand header on the top edge of `layout.safe`: the Flashback lockup (mark + wordmark) at the left, a label chip at
 * the right. Respects the social-UI safe band on tall formats. Returns the header rect.
 */
export function drawBrandHeader(env: DrawEnv, layout: Layout, opts: HeaderOptions = {}): Rect {
  const { safe, s } = layout
  const logoH = s(opts.logoUnits ?? 34)
  const lockup = drawLockup(env, safe.x, safe.y, logoH, { alpha: opts.alpha })
  const label = opts.label ?? 'Year in review'
  const size = s(20)
  const padY = size * 0.55
  const chipH = size + padY * 2
  const chip = drawChip(env, label, safe.x + safe.w, safe.y + (logoH - chipH) / 2, { size, align: 'right', weight: 600, padY, alpha: opts.alpha, maxWidth: safe.w - lockup.rect.w - s(24) })
  return { x: safe.x, y: safe.y, w: safe.w, h: Math.max(logoH, chip.h) }
}

export interface FooterOptions {
  /** Left text (e.g. `@octocat`). */
  left?: string
  /** Right text (default the public site address). */
  right?: string
  /** Override the layout's safe area for cards with an avatar or a separate illustration column. */
  bounds?: Rect
  /** Font size in pixels (default 22 design units). */
  size?: number
  alpha?: number
}

/**
 * One-line footer whose baseline sits on the bottom edge of `layout.safe`. Left and right texts never overlap; the
 * left one shrinks first. Returns the footer rect.
 */
export function drawBrandFooter(env: DrawEnv, layout: Layout, opts: FooterOptions = {}): Rect {
  const { theme } = env
  const safe = opts.bounds ?? layout.safe
  const size = opts.size ?? layout.s(22)
  const y = safe.y + safe.h
  const right = drawText(env, opts.right ?? brandConfig.siteLabel, safe.x + safe.w, y,
    { size, weight: 700, color: theme.text, align: 'right', alpha: opts.alpha },
    { maxWidth: safe.w * (opts.left ? 0.55 : 1), minSize: size * 0.65 })
  if (opts.left) {
    drawText(env, opts.left, safe.x, y, { size, weight: 650, color: theme.text, alpha: (opts.alpha ?? 1) * 0.9 },
      { maxWidth: Math.max(0, safe.w - right.width - size), minSize: size * 0.7 })
  }
  return { x: safe.x, y: y - size, w: safe.w, h: size * 1.25 }
}

export interface EyebrowOptions {
  size?: number
  align?: 'left' | 'center' | 'right'
  color?: string
  /** Leading accent square (default true). */
  marker?: boolean
  maxWidth?: number
  alpha?: number
}

/**
 * Small uppercase mono label with an accent marker, used above headlines ("YOUR YEAR IN CODE"). `y` is the vertical
 * centre of the label. Returns its bounding rect.
 */
export function drawEyebrow(env: DrawEnv, text: string, x: number, y: number, opts: EyebrowOptions = {}): Rect {
  const { ctx, theme } = env
  const size = opts.size ?? 24
  const label = text.toUpperCase()
  const marker = opts.marker !== false ? size * 0.62 : 0
  const gap = marker ? size * 0.55 : 0
  const w = measureText(env, label, { size, weight: 600, family: 'mono' })
  const maxW = opts.maxWidth ?? Infinity
  const total = Math.min(w + marker + gap, maxW)
  const left = opts.align === 'center' ? x - total / 2 : opts.align === 'right' ? x - total : x
  if (marker) {
    withState(ctx, () => {
      ctx.globalAlpha *= opts.alpha ?? 1
      ctx.beginPath()
      roundRect(ctx, left, y - marker / 2, marker, marker, marker * 0.22)
      ctx.fillStyle = theme.accent
      ctx.fill()
    })
  }
  const t = drawText(env, label, left + marker + gap, y, { size, weight: 600, family: 'mono', color: opts.color ?? theme.accent, baseline: 'middle', alpha: opts.alpha }, { maxWidth: Math.max(0, total - marker - gap), minSize: size * 0.7 })
  return { x: left, y: y - size / 2, w: marker + gap + t.width, h: size }
}
