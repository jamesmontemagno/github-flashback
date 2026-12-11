/**
 * Pure text layout helpers driven by an injected `MeasureFn`, so they are unit-testable without a canvas.
 * Handles emoji / ZWJ sequences / combining marks / CJK by working on grapheme clusters, never UTF-16 units.
 */

/** Width in px of `text` at the currently configured font. */
export type MeasureFn = (text: string) => number

let segmenter: Intl.Segmenter | null | undefined

/** Splits into user-perceived characters (emoji sequences stay whole). Falls back to code points. */
export function graphemes(text: string): string[] {
  if (segmenter === undefined) {
    segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null
  }
  if (!segmenter) return Array.from(text)
  return Array.from(segmenter.segment(text), (s) => s.segment)
}

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g

/**
 * Makes arbitrary user text safe to draw: drops control / bidi-override characters, replaces lone surrogates
 * with U+FFFD, normalises newlines, and (optionally) collapses all whitespace to single spaces.
 */
export function sanitizeText(text: string, opts: { singleLine?: boolean } = {}): string {
  let out = String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(CONTROL, '')
    .replace(LONE_SURROGATE, '\uFFFD')
  out = opts.singleLine ? out.replace(/\s+/g, ' ').trim() : out.replace(/[ \t\f\v]+/g, ' ')
  return out
}

function safeWidth(measure: MeasureFn, text: string): number {
  const w = measure(text)
  return Number.isFinite(w) && w >= 0 ? w : 0
}

/**
 * Shortens `text` with a trailing `ellipsis` so it fits `maxWidth`. Returns text unchanged when it already fits,
 * and the bare ellipsis (or '') if even that does not fit. Cuts on grapheme boundaries.
 */
export function ellipsize(text: string, maxWidth: number, measure: MeasureFn, ellipsis = '…'): string {
  if (safeWidth(measure, text) <= maxWidth) return text
  const parts = graphemes(text)
  let lo = 0
  let hi = parts.length
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    const candidate = parts.slice(0, mid).join('').trimEnd() + ellipsis
    if (safeWidth(measure, candidate) <= maxWidth) lo = mid
    else hi = mid - 1
  }
  if (lo === 0) return safeWidth(measure, ellipsis) <= maxWidth ? ellipsis : ''
  return parts.slice(0, lo).join('').trimEnd() + ellipsis
}

export interface FitResult {
  /** Chosen font size in px. */
  size: number
  /** Text to draw (ellipsized only when it does not fit even at `minSize`). */
  text: string
  width: number
  truncated: boolean
}

/**
 * Shrinks a single line to fit `maxWidth`: scales the font down towards `minSize`, then ellipsizes at `minSize`.
 * `widthAt(size, text)` must return the width of `text` at that font size.
 */
export function fitSingleLine(
  text: string,
  maxWidth: number,
  startSize: number,
  minSize: number,
  widthAt: (size: number, text: string) => number,
  ellipsis = '…',
): FitResult {
  const w = (size: number, t: string): number => {
    const v = widthAt(size, t)
    return Number.isFinite(v) && v >= 0 ? v : 0
  }
  const floor = Math.min(startSize, Math.max(1, minSize))
  let size = startSize
  let width = w(size, text)
  if (width <= maxWidth) return { size, text, width, truncated: false }
  size = Math.max(floor, Math.floor((startSize * maxWidth) / width))
  for (let i = 0; i < 8; i++) {
    width = w(size, text)
    if (width <= maxWidth || size <= floor) break
    size = Math.max(floor, size - Math.max(1, Math.ceil(size * 0.03)))
  }
  if (width <= maxWidth) return { size, text, width, truncated: false }
  const cut = ellipsize(text, maxWidth, (t) => w(size, t), ellipsis)
  return { size, text: cut, width: w(size, cut), truncated: true }
}

export interface WrapOptions {
  /** Hard cap on lines; the last visible line is ellipsized when text is cut. */
  maxLines?: number
  ellipsis?: string
}

/** Breaks one over-long word into pieces that each fit `maxWidth` (by grapheme). */
function breakWord(word: string, maxWidth: number, measure: MeasureFn): string[] {
  const out: string[] = []
  let line = ''
  for (const g of graphemes(word)) {
    if (line && safeWidth(measure, line + g) > maxWidth) {
      out.push(line)
      line = g
    } else {
      line += g
    }
  }
  if (line) out.push(line)
  return out
}

/**
 * Greedy word-wrap. Respects explicit `\n`, splits words longer than a line by grapheme, and optionally caps the
 * number of lines with an ellipsis on the last one. Always returns at least one line for non-empty input.
 */
export function wrapLines(text: string, maxWidth: number, measure: MeasureFn, opts: WrapOptions = {}): string[] {
  const clean = sanitizeText(text)
  const lines: string[] = []
  for (const paragraph of clean.split('\n')) {
    const words = paragraph.split(' ').filter(Boolean)
    if (words.length === 0) {
      lines.push('')
      continue
    }
    let line = ''
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word
      if (safeWidth(measure, candidate) <= maxWidth) {
        line = candidate
        continue
      }
      if (line) lines.push(line)
      line = ''
      if (safeWidth(measure, word) > maxWidth) {
        const pieces = breakWord(word, maxWidth, measure)
        line = pieces.pop() ?? ''
        lines.push(...pieces)
      } else {
        line = word
      }
    }
    if (line) lines.push(line)
  }
  const cap = opts.maxLines
  if (cap !== undefined && cap > 0 && lines.length > cap) {
    const rest = lines.slice(cap - 1).join(' ')
    return [...lines.slice(0, cap - 1), ellipsize(rest, maxWidth, measure, opts.ellipsis ?? '…')]
  }
  return lines
}
