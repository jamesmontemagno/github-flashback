/**
 * Canvas text primitives: measure, fit, draw, wrap, and block layout. Robust to emoji, CJK, RTL, control characters,
 * and lone surrogates (text is sanitised and cut on grapheme boundaries); never draws wider/taller than asked.
 *
 * Alignment convention: `align` says which side of `x` the text hangs from; `baseline` defaults to 'alphabetic'
 * (y = baseline). Use baseline 'middle' to centre on y, 'top' to hang from y.
 */
import { MONO, SANS, font } from './fonts.ts'
import { type DrawEnv, withState } from './env.ts'
import type { Rect } from './layout.ts'
import { type FitResult, ellipsize, fitSingleLine, sanitizeText, wrapLines } from './text-layout.ts'
import type { Ctx2D } from './types.ts'

export interface TextStyle {
  /** Font size px. */
  size: number
  /** 200..900 (default 600). */
  weight?: number
  /** 'sans' (Geist, default), 'mono' (Geist Mono), or a full CSS family stack. */
  family?: string
  /** Tracking in logical pixels, applied to both measuring and drawing. */
  letterSpacing?: number
  /** Fill colour / gradient (default `theme.text`). */
  color?: string | CanvasGradient | CanvasPattern
  align?: 'left' | 'center' | 'right'
  baseline?: 'alphabetic' | 'top' | 'middle' | 'bottom'
  /** Opacity multiplier. */
  alpha?: number
}

export interface FitOptions {
  /** Maximum width px the text may occupy; text shrinks to `minSize`, then gets an ellipsis. */
  maxWidth?: number
  /** Smallest font size px allowed when shrinking (default 60% of `size`). */
  minSize?: number
  ellipsis?: string
}

export interface DrawTextOptions extends FitOptions {
  /** Measure + resolve fit but draw nothing. */
  dryRun?: boolean
}

export interface DrawTextResult extends FitResult {
  /** Bounding box of what was (or would be) drawn, honouring align/baseline. Height = chosen font size. */
  rect: Rect
}

function familyOf(style: Pick<TextStyle, 'family'>): string {
  if (style.family === undefined || style.family === 'sans') return SANS
  return style.family === 'mono' ? MONO : style.family
}

/** Applies font, alignment, tracking, and direction to the context. */
function applyStyle(ctx: Ctx2D, style: TextStyle, size: number): void {
  ctx.font = font(style.weight ?? 600, size, familyOf(style))
  ctx.textAlign = style.align ?? 'left'
  ctx.textBaseline = style.baseline ?? 'alphabetic'
  ctx.direction = 'ltr'
  ctx.fontKerning = 'normal'
  ctx.letterSpacing = `${style.letterSpacing ?? 0}px`
}

/** Width px of `text` in `style` at `style.size` (sanitised to a single line). */
export function measureText(env: DrawEnv, text: string, style: TextStyle): number {
  return withState(env.ctx, () => {
    applyStyle(env.ctx, style, style.size)
    return env.ctx.measureText(sanitizeText(text, { singleLine: true })).width
  })
}

/**
 * Resolves single-line shrink-to-fit without drawing: the font shrinks down to `minSize`, then the text is
 * ellipsized. With no `maxWidth` the text is returned as is.
 */
export function fitText(env: DrawEnv, text: string, style: TextStyle, opts: FitOptions = {}): FitResult {
  const clean = sanitizeText(text, { singleLine: true })
  const { ctx } = env
  return withState(ctx, () => {
    const widthAt = (size: number, t: string): number => {
      applyStyle(ctx, style, size)
      return ctx.measureText(t).width
    }
    if (opts.maxWidth === undefined || !Number.isFinite(opts.maxWidth)) {
      return { size: style.size, text: clean, width: widthAt(style.size, clean), truncated: false }
    }
    return fitSingleLine(clean, Math.max(0, opts.maxWidth), style.size, opts.minSize ?? style.size * 0.6, widthAt, opts.ellipsis)
  })
}

/**
 * Draws one line of text at `(x, y)`. With `maxWidth` it shrinks to fit then ellipsizes, so it never exceeds that
 * width. Returns the resolved size/text/width and bounding rect.
 */
export function drawText(env: DrawEnv, text: string, x: number, y: number, style: TextStyle, opts: DrawTextOptions = {}): DrawTextResult {
  const fit = fitText(env, text, style, opts)
  const align = style.align ?? 'left'
  const left = align === 'center' ? x - fit.width / 2 : align === 'right' ? x - fit.width : x
  const baseline = style.baseline ?? 'alphabetic'
  const top = baseline === 'alphabetic' ? y - fit.size * 0.8 : baseline === 'middle' ? y - fit.size / 2 : baseline === 'bottom' ? y - fit.size : y
  const rect: Rect = { x: left, y: top, w: fit.width, h: fit.size }
  if (!opts.dryRun && fit.text) {
    const { ctx, theme } = env
    withState(ctx, () => {
      applyStyle(ctx, style, fit.size)
      ctx.globalAlpha *= style.alpha ?? 1
      ctx.fillStyle = style.color ?? theme.text
      ctx.fillText(fit.text, x, y)
    })
  }
  return { ...fit, rect }
}

export interface WrapTextOptions {
  maxLines?: number
  ellipsis?: string
}

/** Word-wraps `text` to `maxWidth` px at `style` (explicit newlines respected, long words broken by grapheme). */
export function wrapText(env: DrawEnv, text: string, maxWidth: number, style: TextStyle, opts: WrapTextOptions = {}): string[] {
  return withState(env.ctx, () => {
    applyStyle(env.ctx, style, style.size)
    return wrapLines(text, Math.max(0, maxWidth), (t) => env.ctx.measureText(t).width, opts)
  })
}

export interface TextBlockOptions extends WrapTextOptions {
  /** Line height as a multiple of font size (default 1.2). */
  lineHeight?: number
  /** Smallest font size px when shrinking to fit the rect (default 55% of `size`). */
  minSize?: number
  /** Vertical placement inside the rect (default 'top'). */
  valign?: 'top' | 'middle' | 'bottom'
  /** Clip drawing to the rect as a hard guarantee (default true). */
  clip?: boolean
  dryRun?: boolean
}

export interface TextBlockResult {
  lines: string[]
  /** Font size actually used. */
  size: number
  lineHeight: number
  /** Bounding box of the drawn lines. */
  rect: Rect
  truncated: boolean
}

/**
 * Wraps and draws a paragraph inside `rect`. Shrinks the font (down to `minSize`) until it fits the width/height and
 * `maxLines`; at the floor the last line is ellipsized. Horizontal placement follows `style.align` within the rect.
 * Nothing is painted outside `rect`.
 */
export function drawTextBlock(env: DrawEnv, text: string, rect: Rect, style: TextStyle, opts: TextBlockOptions = {}): TextBlockResult {
  const { ctx, theme } = env
  const lhMul = opts.lineHeight ?? 1.2
  const floor = Math.min(style.size, Math.max(1, opts.minSize ?? style.size * 0.55))
  const clean = sanitizeText(text)
  const fits = (size: number): { lines: string[]; ok: boolean } => {
    applyStyle(ctx, style, size)
    const lines = wrapLines(clean, rect.w, (t) => ctx.measureText(t).width, { ellipsis: opts.ellipsis })
    const withinLines = opts.maxLines === undefined || lines.length <= opts.maxLines
    return { lines, ok: withinLines && lines.length * size * lhMul <= rect.h }
  }
  return withState(ctx, () => {
    let size = style.size
    let res = fits(size)
    while (!res.ok && size > floor) {
      size = Math.max(floor, size - Math.max(1, Math.ceil(size * 0.04)))
      res = fits(size)
    }
    let lines = res.lines
    let truncated = false
    if (!res.ok) {
      applyStyle(ctx, style, size)
      const rowsByHeight = Math.max(1, Math.floor(rect.h / (size * lhMul)))
      const cap = Math.min(rowsByHeight, opts.maxLines ?? Infinity)
      truncated = lines.length > cap
      if (truncated) {
        lines = wrapLines(clean, rect.w, (t) => ctx.measureText(t).width, { maxLines: cap, ellipsis: opts.ellipsis })
      }
    }
    const lh = size * lhMul
    const height = lines.length * lh
    const top = opts.valign === 'middle' ? rect.y + (rect.h - height) / 2 : opts.valign === 'bottom' ? rect.y + rect.h - height : rect.y
    const align = style.align ?? 'left'
    const x = align === 'center' ? rect.x + rect.w / 2 : align === 'right' ? rect.x + rect.w : rect.x
    if (!opts.dryRun) {
      if (opts.clip !== false) {
        ctx.beginPath()
        ctx.rect(rect.x, rect.y, rect.w, rect.h)
        ctx.clip()
      }
      applyStyle(ctx, { ...style, baseline: 'middle', align }, size)
      ctx.globalAlpha *= style.alpha ?? 1
      ctx.fillStyle = style.color ?? theme.text
      lines.forEach((line, i) => {
        if (line) ctx.fillText(ellipsize(line, rect.w, (t) => ctx.measureText(t).width), x, top + lh * (i + 0.5) + size * 0.04)
      })
    }
    return { lines, size, lineHeight: lh, rect: { x: rect.x, y: top, w: rect.w, h: height }, truncated }
  })
}
