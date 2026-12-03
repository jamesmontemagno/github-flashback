/** Official Invertocat + Lockup drawing (white / black / GitHub Green only, never distorted, no effects). */
import { green } from '../brand/colors.ts'
import { type DrawEnv, withState } from './env.ts'
import type { Rect } from './layout.ts'
import { INVERTOCAT_H, INVERTOCAT_PATH, INVERTOCAT_W, LOCKUP_H, LOCKUP_PATHS, LOCKUP_W } from './logo-paths.ts'
import type { Theme } from './themes.ts'

export type LogoColor = 'white' | 'black' | 'green'

/** Brand clear space around the mark: the height of the cat's ear, 1/6 of the Invertocat height. */
export const CLEAR_SPACE_RATIO = 16 / 96

const COLORS: Record<LogoColor, string> = { white: '#FFFFFF', black: '#000000', green: green[4] }

/** The fill colour for a theme's logo variant (`theme.logo`). */
export function logoColor(theme: Theme): string {
  return COLORS[theme.logo]
}

/** Clear-space distance (px) to keep empty around a mark of the given height. */
export function logoClearSpace(height: number): number {
  return height * CLEAR_SPACE_RATIO
}

/** Width of the Invertocat at a given height (artwork is 98:96). */
export function invertocatWidth(height: number): number {
  return (height * INVERTOCAT_W) / INVERTOCAT_H
}

/** Width of the Lockup (cat + "GitHub") at a given height (artwork is 416:95). */
export function lockupWidth(height: number): number {
  return (height * LOCKUP_W) / LOCKUP_H
}

export interface LogoOptions {
  /** Which point of the mark sits at `(x, y)`, as fractions of its box: {0,0} top-left (default), {0.5,0.5} centre. */
  anchor?: { x: number; y: number }
  /** Force a variant instead of `theme.logo` (still white/black/green only). */
  color?: LogoColor
  /** Opacity multiplier, for fade-ins only. */
  alpha?: number
}

export interface LogoPlacement {
  /** The mark itself. */
  rect: Rect
  /** The mark expanded by the brand clear space: keep other content out of this rect. */
  clear: Rect
}

let catPath: Path2D | undefined
let lockupPaths: Path2D[] | undefined

/**
 * Warms the logo vector data. The marks are embedded vector paths so nothing is fetched, but call (and await) this
 * in a scene's `preload()` so the implementation can change without touching callers.
 */
export function loadLogo(_theme?: Theme): Promise<void> {
  catPath ??= new Path2D(INVERTOCAT_PATH)
  lockupPaths ??= LOCKUP_PATHS.map((d) => new Path2D(d))
  return Promise.resolve()
}

function place(x: number, y: number, w: number, h: number, opts: LogoOptions): LogoPlacement {
  const ax = opts.anchor?.x ?? 0
  const ay = opts.anchor?.y ?? 0
  const rect: Rect = { x: x - w * ax, y: y - h * ay, w, h }
  const cs = logoClearSpace(h)
  return { rect, clear: { x: rect.x - cs, y: rect.y - cs, w: w + cs * 2, h: h + cs * 2 } }
}

function fillMark(env: DrawEnv, paths: Path2D[], rect: Rect, artW: number, artH: number, opts: LogoOptions): void {
  const { ctx, theme } = env
  withState(ctx, () => {
    ctx.globalAlpha *= opts.alpha ?? 1
    ctx.fillStyle = opts.color ? COLORS[opts.color] : logoColor(theme)
    ctx.translate(rect.x, rect.y)
    ctx.scale(rect.w / artW, rect.h / artH)
    for (const p of paths) ctx.fill(p)
  })
}

/**
 * Draws the official Invertocat `height` px tall (width follows the 98:96 artwork). `(x, y)` is the top-left of
 * the mark unless `opts.anchor` says otherwise. Colour follows `theme.logo`. Returns the mark rect and the
 * clear-space rect.
 */
export function drawLogo(env: DrawEnv, x: number, y: number, height: number, opts: LogoOptions = {}): LogoPlacement {
  void loadLogo()
  const placement = place(x, y, invertocatWidth(height), height, opts)
  if (catPath && height > 0) fillMark(env, [catPath], placement.rect, INVERTOCAT_W, INVERTOCAT_H, opts)
  return placement
}

/** Draws the official Lockup (Invertocat + "GitHub" wordmark) `height` px tall; same conventions as `drawLogo`. */
export function drawLockup(env: DrawEnv, x: number, y: number, height: number, opts: LogoOptions = {}): LogoPlacement {
  void loadLogo()
  const placement = place(x, y, lockupWidth(height), height, opts)
  if (lockupPaths && height > 0) fillMark(env, lockupPaths, placement.rect, LOCKUP_W, LOCKUP_H, opts)
  return placement
}
