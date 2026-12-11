/**
 * Layout maths. One drawing routine adapts to every format by working in the universal unit `u = min(w, h) / 1080`
 * (so a 1080x1920 story, a 1920x1080 video, and a 1200x630 OG card all share one design grid). Origin is the
 * top-left corner, y grows downwards, everything is in canvas (logical) pixels.
 */
import type { Size } from './types.ts'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface Insets {
  top: number
  right: number
  bottom: number
  left: number
}

export type Orientation = 'landscape' | 'portrait' | 'square'

/** Share of the height that social UIs (profile chrome, caption, buttons) cover on vertical stories/reels. */
export const SAFE_TOP_RATIO = 0.13
export const SAFE_BOTTOM_RATIO = 0.18

/** Classifies a format: width/height > 1.2 landscape, < 0.83 portrait, otherwise square-ish. */
export function orientation(size: Size): Orientation {
  const ratio = size.width / size.height
  if (ratio > 1.2) return 'landscape'
  if (ratio < 0.83) return 'portrait'
  return 'square'
}

/** True for story/reel-style formats (height/width >= 1.6) where top/bottom bands are covered by app UI. */
export function isTall(size: Size): boolean {
  return size.height / size.width >= 1.6
}

/** Universal scale unit: 1u = 1/1080 of the short side. Design values (font sizes, gaps) are written in u. */
export function unitOf(size: Size): number {
  return Math.min(size.width, size.height) / 1080
}

export const rectRight = (r: Rect): number => r.x + r.w
export const rectBottom = (r: Rect): number => r.y + r.h
export const rectCenter = (r: Rect): { x: number; y: number } => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })

/** Shrinks a rect by `by` on every side (a number) or per side. Never returns negative sizes. */
export function insetRect(r: Rect, by: number | Partial<Insets>): Rect {
  const i = typeof by === 'number' ? { top: by, right: by, bottom: by, left: by } : { top: 0, right: 0, bottom: 0, left: 0, ...by }
  return { x: r.x + i.left, y: r.y + i.top, w: Math.max(0, r.w - i.left - i.right), h: Math.max(0, r.h - i.top - i.bottom) }
}

/** A horizontal band of a frame; top and height are fractions of the containing rect. */
export function band(r: Rect, top: number, height: number): Rect {
  return { ...r, y: r.y + r.h * top, h: r.h * height }
}

/** A w x h rect centred in `r` (clamped to r's size). */
export function centerRect(r: Rect, w: number, h: number): Rect {
  const cw = Math.min(w, r.w)
  const ch = Math.min(h, r.h)
  return { x: r.x + (r.w - cw) / 2, y: r.y + (r.h - ch) / 2, w: cw, h: ch }
}

/** Splits `r` along an axis into pieces sized by `weights` (relative), separated by `gap` px. */
export function splitRect(r: Rect, weights: readonly number[], gap: number, axis: 'x' | 'y'): Rect[] {
  const n = weights.length
  if (n === 0) return []
  const total = axis === 'x' ? r.w : r.h
  const free = Math.max(0, total - gap * (n - 1))
  const sum = weights.reduce((a, b) => a + Math.max(0, b), 0) || 1
  const out: Rect[] = []
  let cursor = axis === 'x' ? r.x : r.y
  for (const wt of weights) {
    const len = (free * Math.max(0, wt)) / sum
    out.push(axis === 'x' ? { x: cursor, y: r.y, w: len, h: r.h } : { x: r.x, y: cursor, w: r.w, h: len })
    cursor += len + gap
  }
  return out
}

/** `cols x rows` equal cells (row-major) inside `r` separated by `gap` px. */
export function gridRects(r: Rect, cols: number, rows: number, gap: number): Rect[] {
  const rowRects = splitRect(r, new Array<number>(Math.max(0, rows)).fill(1), gap, 'y')
  return rowRects.flatMap((row) => splitRect(row, new Array<number>(Math.max(0, cols)).fill(1), gap, 'x'))
}

export interface Layout {
  size: Size
  orientation: Orientation
  /** True for story/reel formats where `safe` excludes the social-UI bands. */
  tall: boolean
  /** Universal scale unit (see `unitOf`). */
  u: number
  /** Outer margin in px (~6.5% of the short side). */
  margin: number
  /** The whole canvas. */
  full: Rect
  /** Per-side insets from the canvas edge to `safe` (margin + social-UI bands on tall formats). */
  insets: Insets
  /** Content rect: put every key element inside it. */
  safe: Rect
  /** Scales a design value written in 1080-based units to px (`s(40)` = 40u). */
  s: (units: number) => number
  /** `n` equal columns inside `within` (default `safe`), `gap` in px. */
  cols: (n: number, gap?: number, within?: Rect) => Rect[]
  /** `n` equal rows inside `within` (default `safe`), `gap` in px. */
  rows: (n: number, gap?: number, within?: Rect) => Rect[]
  /** Row-major `cols x rows` cells inside `within` (default `safe`). */
  grid: (cols: number, rows: number, gap?: number, within?: Rect) => Rect[]
}

export interface LayoutOptions {
  /** Override the outer margin (px). */
  margin?: number
  /** Disable the social-UI bands (use when you want the full canvas on tall formats). */
  ignoreSocialSafeAreas?: boolean
}

/**
 * Builds the layout for a canvas size. On tall formats (1080x1920) `safe` leaves the top 13% and bottom 18%
 * free for platform UI; elsewhere only the margin is applied.
 */
export function makeLayout(size: Size, opts: LayoutOptions = {}): Layout {
  const u = unitOf(size)
  const tall = isTall(size)
  const margin = opts.margin ?? Math.round(Math.min(size.width, size.height) * 0.065)
  const bands = tall && !opts.ignoreSocialSafeAreas
  const insets: Insets = {
    top: bands ? Math.max(margin, Math.round(size.height * SAFE_TOP_RATIO)) : margin,
    bottom: bands ? Math.max(margin, Math.round(size.height * SAFE_BOTTOM_RATIO)) : margin,
    left: margin,
    right: margin,
  }
  const full: Rect = { x: 0, y: 0, w: size.width, h: size.height }
  const safe = insetRect(full, insets)
  return {
    size,
    orientation: orientation(size),
    tall,
    u,
    margin,
    full,
    insets,
    safe,
    s: (units) => units * u,
    cols: (n, gap = 0, within = safe) => splitRect(within, new Array<number>(Math.max(0, n)).fill(1), gap, 'x'),
    rows: (n, gap = 0, within = safe) => splitRect(within, new Array<number>(Math.max(0, n)).fill(1), gap, 'y'),
    grid: (cols, rows, gap = 0, within = safe) => gridRects(within, cols, rows, gap),
  }
}
