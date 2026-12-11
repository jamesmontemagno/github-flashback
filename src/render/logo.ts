/** Flashback mark + wordmark drawing for cards and video frames (flat, never distorted). */
import { brandConfig } from '../brand/brand.config.ts'
import { green } from '../brand/colors.ts'
import { MARK_H, MARK_PATH, MARK_STROKE, MARK_W, markWidth } from '../brand/flashbackMark.ts'
import { type DrawEnv, withState } from './env.ts'
import { font, SANS } from './fonts.ts'
import type { Rect } from './layout.ts'
import type { Theme } from './themes.ts'

export type LogoColor = 'white' | 'black' | 'green'

const COLORS: Record<LogoColor, string> = { white: '#FFFFFF', black: '#000000', green: green[4] }

/** The fill colour for a theme's mark (`theme.logo`). */
export function logoColor(theme: Theme): string {
  return COLORS[theme.logo]
}

/** Space to keep empty around the mark: a quarter of its height. */
export const CLEAR_SPACE_RATIO = 0.25

/** Clear-space distance (px) to keep empty around a mark of the given height. */
export function logoClearSpace(height: number): number {
  return height * CLEAR_SPACE_RATIO
}

/** Width of the mark at a given height (artwork is 4:3). */
export function logoWidth(height: number): number {
  return markWidth(height)
}

/** Gap between the mark and the wordmark, as a fraction of the mark height. */
const WORDMARK_GAP = 0.34
/** Wordmark size as a fraction of the mark height. */
const WORDMARK_SIZE = 0.86
/** Rough width of "Flashback" in em at weight 700, used only where a layout needs the width before drawing. */
const WORDMARK_EM = 4.6

/** Estimated width of the lockup (mark + wordmark) at a given height; `drawLockup` returns the measured rect. */
export function lockupWidth(height: number): number {
  return markWidth(height) + height * WORDMARK_GAP + height * WORDMARK_SIZE * WORDMARK_EM
}

export interface LogoOptions {
  /** Which point of the mark sits at `(x, y)`, as fractions of its box: {0,0} top-left (default), {0.5,0.5} centre. */
  anchor?: { x: number; y: number }
  /** Force a variant instead of `theme.logo`. */
  color?: LogoColor
  /** Opacity multiplier, for fade-ins only. */
  alpha?: number
}

export interface LogoPlacement {
  /** The mark itself. */
  rect: Rect
  /** The mark expanded by the clear space: keep other content out of this rect. */
  clear: Rect
}

let markPath: Path2D | undefined

/**
 * Warms the mark's vector data. The mark is an embedded path so nothing is fetched, but call (and await) this in a
 * scene's `preload()` so the implementation can change without touching callers.
 */
export function loadLogo(_theme?: Theme): Promise<void> {
  markPath ??= new Path2D(MARK_PATH)
  return Promise.resolve()
}

function place(x: number, y: number, w: number, h: number, opts: LogoOptions): LogoPlacement {
  const ax = opts.anchor?.x ?? 0
  const ay = opts.anchor?.y ?? 0
  const rect: Rect = { x: x - w * ax, y: y - h * ay, w, h }
  const cs = logoClearSpace(h)
  return { rect, clear: { x: rect.x - cs, y: rect.y - cs, w: w + cs * 2, h: h + cs * 2 } }
}

function fillMark(env: DrawEnv, rect: Rect, opts: LogoOptions): void {
  const { ctx, theme } = env
  if (!markPath) return
  withState(ctx, () => {
    ctx.globalAlpha *= opts.alpha ?? 1
    const color = opts.color ? COLORS[opts.color] : logoColor(theme)
    ctx.fillStyle = color
    ctx.strokeStyle = color
    ctx.lineJoin = 'round'
    ctx.lineWidth = MARK_STROKE
    ctx.translate(rect.x, rect.y)
    ctx.scale(rect.w / MARK_W, rect.h / MARK_H)
    ctx.fill(markPath as Path2D)
    ctx.stroke(markPath as Path2D)
  })
}

/**
 * Draws the Flashback mark `height` px tall (width follows the 4:3 artwork). `(x, y)` is the top-left of the mark
 * unless `opts.anchor` says otherwise. Colour follows `theme.logo`. Returns the mark rect and the clear-space rect.
 */
export function drawLogo(env: DrawEnv, x: number, y: number, height: number, opts: LogoOptions = {}): LogoPlacement {
  void loadLogo()
  const placement = place(x, y, logoWidth(height), height, opts)
  if (height > 0) fillMark(env, placement.rect, opts)
  return placement
}

/**
 * Draws the lockup: the mark with the "Flashback" wordmark in the brand sans. `height` is the mark height and the
 * returned rect spans both, measured with the canvas so the wordmark is never clipped.
 */
export function drawLockup(env: DrawEnv, x: number, y: number, height: number, opts: LogoOptions = {}): LogoPlacement {
  void loadLogo()
  const { ctx, theme } = env
  const markW = logoWidth(height)
  const gap = height * WORDMARK_GAP
  const size = height * WORDMARK_SIZE
  let textW = size * WORDMARK_EM
  withState(ctx, () => {
    ctx.font = font(700, size, SANS)
    textW = ctx.measureText(brandConfig.shortName).width
  })
  const w = markW + gap + textW
  const placement = place(x, y, w, height, opts)
  if (height > 0) {
    fillMark(env, { x: placement.rect.x, y: placement.rect.y, w: markW, h: height }, opts)
    withState(ctx, () => {
      ctx.globalAlpha *= opts.alpha ?? 1
      ctx.font = font(700, size, SANS)
      ctx.textAlign = 'left'
      ctx.textBaseline = 'alphabetic'
      ctx.fillStyle = opts.color ? COLORS[opts.color] : logoColor(theme)
      // Geist's cap height is ~0.71 em: centre the capitals on the mark.
      ctx.fillText(brandConfig.shortName, placement.rect.x + markW + gap, placement.rect.y + height / 2 + size * 0.355)
    })
  }
  return placement
}
