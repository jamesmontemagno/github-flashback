/**
 * The Flashback mark: two left-pointing triangles, the "rewind" symbol. It is original artwork (not derived from any
 * GitHub logo), kept as path data so the DOM, the canvas renderers, and the README badge draw exactly the same shape.
 * The shapes are filled and stroked with round joins in one colour; see `public/brand/flashback-mark.svg`.
 */

/** Artwork box: 64 x 48. */
export const MARK_W = 64
export const MARK_H = 48

/** Stroke width in artwork units. It rounds the corners and is included in the 64 x 48 box. */
export const MARK_STROKE = 4

export const MARK_PATH = 'M30 4V44L6 24ZM58 4V44L34 24Z'

/** Width of the mark at a given height. */
export function markWidth(height: number): number {
  return (height * MARK_W) / MARK_H
}
