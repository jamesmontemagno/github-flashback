/** Basic shapes: rounded rects, cards, chips, glows, spectrum ribbons. All take `(env, ...)`, see env.ts. */
import { gray, green, spectrum } from '../brand/colors.ts'
import { withAlpha } from './color.ts'
import { type DrawEnv, withState } from './env.ts'
import { type TextStyle, drawText } from './text.ts'
import type { Rect } from './layout.ts'
import type { Ctx2D } from './types.ts'

export type Radius = number | [number, number, number, number]

/**
 * Adds a rounded-rectangle sub-path (does not fill/stroke). `r` is a uniform radius or `[tl, tr, br, bl]`,
 * clamped so corners never overlap. Safe for zero/negative sizes (draws nothing).
 */
export function roundRect(ctx: Ctx2D, x: number, y: number, w: number, h: number, r: Radius = 0): void {
  if (!(w > 0) || !(h > 0)) return
  const max = Math.min(w, h) / 2
  const [tl, tr, br, bl] = (Array.isArray(r) ? r : [r, r, r, r]).map((v) => Math.min(max, Math.max(0, v))) as [number, number, number, number]
  ctx.moveTo(x + tl, y)
  ctx.lineTo(x + w - tr, y)
  if (tr) ctx.arcTo(x + w, y, x + w, y + tr, tr)
  ctx.lineTo(x + w, y + h - br)
  if (br) ctx.arcTo(x + w, y + h, x + w - br, y + h, br)
  ctx.lineTo(x + bl, y + h)
  if (bl) ctx.arcTo(x, y + h, x, y + h - bl, bl)
  ctx.lineTo(x, y + tl)
  if (tl) ctx.arcTo(x, y, x + tl, y, tl)
  ctx.closePath()
}

/** Fills a rounded rect with `fill` (any CSS colour / gradient). */
export function fillRoundRect(ctx: Ctx2D, rect: Rect, r: Radius, fill: string | CanvasGradient | CanvasPattern): void {
  ctx.beginPath()
  roundRect(ctx, rect.x, rect.y, rect.w, rect.h, r)
  ctx.fillStyle = fill
  ctx.fill()
}

/** Strokes a rounded rect; the stroke is drawn INSIDE the rect bounds (inset by half the line width). */
export function strokeRoundRect(ctx: Ctx2D, rect: Rect, r: Radius, color: string, lineWidth: number): void {
  const half = lineWidth / 2
  ctx.beginPath()
  const rr = Array.isArray(r) ? (r.map((v) => Math.max(0, v - half)) as [number, number, number, number]) : Math.max(0, r - half)
  roundRect(ctx, rect.x + half, rect.y + half, rect.w - lineWidth, rect.h - lineWidth, rr)
  ctx.strokeStyle = color
  ctx.lineWidth = lineWidth
  ctx.stroke()
}

export interface CardOptions {
  /** Corner radius px (default ~12% of the short side, clamped 10..40). */
  radius?: Radius
  /** Override `theme.card`; null = no fill. */
  fill?: string | null
  /** Override `theme.cardBorder`; null = no border. */
  border?: string | null
  /** Border width px (default 2). */
  borderWidth?: number
  /** Soft top-edge highlight that makes panels feel like glass on dark themes (default true). */
  sheen?: boolean
  /** Opacity multiplier for the whole card (use for reveals). */
  alpha?: number
}

/** Rounded panel with theme card fill + border + optional sheen. `rect` is the outer bounds. */
export function drawCard(env: DrawEnv, rect: Rect, opts: CardOptions = {}): void {
  const { ctx, theme } = env
  const radius = opts.radius ?? Math.min(40, Math.max(10, Math.min(rect.w, rect.h) * 0.12))
  const fill = opts.fill === undefined ? theme.card : opts.fill
  const border = opts.border === undefined ? theme.cardBorder : opts.border
  const bw = opts.borderWidth ?? 2
  withState(ctx, () => {
    ctx.globalAlpha *= opts.alpha ?? 1
    if (fill) fillRoundRect(ctx, rect, radius, fill)
    if (fill && theme.dark && opts.sheen !== false) {
      const g = ctx.createLinearGradient(0, rect.y, 0, rect.y + rect.h)
      g.addColorStop(0, 'rgba(255,255,255,0.07)')
      g.addColorStop(0.45, 'rgba(255,255,255,0)')
      fillRoundRect(ctx, rect, radius, g)
    }
    if (border && bw > 0) strokeRoundRect(ctx, rect, radius, border, bw)
  })
}

export interface ChipOptions {
  /** Font size px (default 28). */
  size?: number
  weight?: number
  /** Horizontal / vertical padding px (defaults 0.75em / 0.4em). */
  padX?: number
  padY?: number
  fill?: string | null
  color?: string
  border?: string | null
  /** Leading colour dot (e.g. a language colour). */
  dot?: string
  /** Which side of `x` the chip hangs from (default 'left'). */
  align?: 'left' | 'center' | 'right'
  mono?: boolean
  /** Hard cap on the chip width px; the label shrinks / ellipsizes to fit. */
  maxWidth?: number
  alpha?: number
}

/**
 * Pill-shaped label. `(x, y)` = top-left corner of the chip (or top-centre / top-right via `align`).
 * Returns the chip's bounding rect so callers can flow chips in a row.
 */
export function drawChip(env: DrawEnv, text: string, x: number, y: number, opts: ChipOptions = {}): Rect {
  const { ctx, theme } = env
  const size = opts.size ?? 28
  const padX = opts.padX ?? size * 0.75
  const padY = opts.padY ?? size * 0.4
  const h = size + padY * 2
  const dotSpace = opts.dot ? size * 0.5 + size * 0.4 : 0
  const labelMax = opts.maxWidth === undefined ? Infinity : Math.max(0, opts.maxWidth - padX * 2 - dotSpace)
  const textStyle: TextStyle = { size, weight: opts.weight ?? 600, color: opts.color ?? theme.text, baseline: 'middle', family: opts.mono ? 'mono' : 'sans' }
  const fitOpts = { maxWidth: labelMax, minSize: size * 0.7 }
  const probe = drawText(env, text, 0, 0, textStyle, { ...fitOpts, dryRun: true })
  const w = probe.width + padX * 2 + dotSpace
  const left = opts.align === 'center' ? x - w / 2 : opts.align === 'right' ? x - w : x
  const rect: Rect = { x: left, y, w, h }
  withState(ctx, () => {
    ctx.globalAlpha *= opts.alpha ?? 1
    const fill = opts.fill === undefined ? withAlpha(theme.text, 0.1) : opts.fill
    if (fill) fillRoundRect(ctx, rect, h / 2, fill)
    if (opts.border) strokeRoundRect(ctx, rect, h / 2, opts.border, Math.max(1.5, size * 0.06))
    let cursor = left + padX
    if (opts.dot) {
      ctx.beginPath()
      ctx.arc(cursor + size * 0.25, y + h / 2, size * 0.25, 0, Math.PI * 2)
      ctx.fillStyle = opts.dot
      ctx.fill()
      cursor += dotSpace
    }
    drawText(env, text, cursor, y + h / 2 + size * 0.04, { ...textStyle, align: 'left' }, fitOpts)
  })
  return rect
}

/** Alias for `drawChip` for call sites that read better as "pill". */
export const drawPill = drawChip

/**
 * Soft radial glow centred on `(x, y)` that fades to fully transparent at `radius` (never a hard edge).
 * `alpha` scales the peak opacity. Falloff 'gaussian' (default) is tight and bright; 'cosine' spreads the light
 * evenly across the whole radius (used for big ambient background glows).
 */
export function drawGlow(env: DrawEnv, x: number, y: number, radius: number, color: string, alpha = 1, falloff: 'gaussian' | 'cosine' = 'gaussian'): void {
  if (radius <= 0 || alpha <= 0) return
  const { ctx } = env
  withState(ctx, () => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, radius)
    const steps = 10
    for (let i = 0; i <= steps; i++) {
      const s = i / steps
      const k = falloff === 'cosine' ? 0.5 + 0.5 * Math.cos(Math.PI * s) : Math.exp(-3.4 * s * s) * (1 - s ** 6)
      g.addColorStop(s, withAlpha(color, alpha * k))
    }
    ctx.fillStyle = g
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
  })
}

/** The brand's wider-spectrum swatch order used by ribbons (GitHub Green first). */
export const spectrumStops: readonly string[] = [
  green[4],
  spectrum.blue[2],
  spectrum.indigo[2],
  spectrum.purple[2],
  spectrum.pink[1],
  spectrum.orange[0],
  spectrum.yellow[0],
]

export interface RibbonOptions {
  /** 'blocks' = crisp equal colour segments (brand-page look, default); 'gradient' = smooth blend. */
  style?: 'blocks' | 'gradient'
  colors?: readonly string[]
  radius?: number
  /** 0..1 left-to-right reveal (default 1). */
  progress?: number
  /** Gap between blocks px (blocks style, default 0). */
  gap?: number
}

/** Horizontal spectrum stripe filling `rect`, revealed left to right by `progress`. */
export function drawRibbon(env: DrawEnv, rect: Rect, opts: RibbonOptions = {}): void {
  const { ctx } = env
  const colors = opts.colors ?? spectrumStops
  const p = Math.min(1, Math.max(0, opts.progress ?? 1))
  if (p <= 0 || rect.w <= 0 || rect.h <= 0 || colors.length === 0) return
  const radius = opts.radius ?? rect.h / 2
  withState(ctx, () => {
    ctx.beginPath()
    ctx.rect(rect.x, rect.y - 2, rect.w * p, rect.h + 4)
    ctx.clip()
    ctx.beginPath()
    roundRect(ctx, rect.x, rect.y, rect.w, rect.h, radius)
    ctx.clip()
    if (opts.style === 'gradient') {
      const g = ctx.createLinearGradient(rect.x, 0, rect.x + rect.w, 0)
      colors.forEach((c, i) => g.addColorStop(colors.length === 1 ? 0 : i / (colors.length - 1), c))
      ctx.fillStyle = g
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h)
      return
    }
    const gap = opts.gap ?? 0
    const seg = (rect.w - gap * (colors.length - 1)) / colors.length
    colors.forEach((c, i) => {
      ctx.fillStyle = c
      ctx.fillRect(rect.x + i * (seg + gap), rect.y, seg + (i < colors.length - 1 ? 0.5 : 0), rect.h)
    })
  })
}

/** A subtle neutral for dividers/tracks that works on any theme. */
export function trackColor(env: DrawEnv): string {
  return withAlpha(env.theme.dark ? gray[1] : gray[6], env.theme.dark ? 0.1 : 0.08)
}
