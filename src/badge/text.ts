/**
 * Text safety and measurement for the README badge. Everything dynamic that reaches the SVG goes through
 * `cleanText` (drop characters XML 1.0 forbids, bidi controls, and lone surrogates) and `escapeXml`.
 */

const ELLIPSIS = '…'

function isAllowedCodePoint(cp: number): boolean {
  if (cp === 0x9 || cp === 0xa || cp === 0xd) return true
  if (cp < 0x20) return false
  if (cp >= 0x7f && cp <= 0x9f) return false
  // A lone surrogate is the only way a `for...of` step lands in this range.
  if (cp >= 0xd800 && cp <= 0xdfff) return false
  if (cp === 0xfffe || cp === 0xffff) return false
  // Zero-width and bidi override characters can spoof or reorder text. ZWJ/ZWNJ stay so emoji sequences survive.
  if (cp === 0x200b || cp === 0x200e || cp === 0x200f) return false
  if (cp >= 0x202a && cp <= 0x202e) return false
  if (cp >= 0x2060 && cp <= 0x2064) return false
  if (cp >= 0x2066 && cp <= 0x2069) return false
  if (cp === 0xfeff) return false
  return cp <= 0x10ffff
}

/** Strips unsafe characters, collapses whitespace, and clamps to `maxChars` code points (ellipsis when cut). */
export function cleanText(input: unknown, maxChars = 80): string {
  const raw = typeof input === 'string' ? input : input == null ? '' : String(input)
  let out = ''
  for (const ch of raw) {
    const cp = ch.codePointAt(0) ?? 0
    if (!isAllowedCodePoint(cp)) continue
    out += cp === 0x9 || cp === 0xa || cp === 0xd ? ' ' : ch
  }
  const collapsed = out.replace(/\s+/g, ' ').trim()
  const chars = Array.from(collapsed)
  if (chars.length <= maxChars) return collapsed
  return `${chars
    .slice(0, Math.max(1, maxChars - 1))
    .join('')
    .trimEnd()}${ELLIPSIS}`
}

export function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/** Escapes for a Markdown link text / image alt: backslash and brackets. */
export function escapeMarkdownText(text: string): string {
  return text.replace(/([\\[\]])/g, '\\$1').replace(/\r?\n/g, ' ')
}

const NARROW = new Set(Array.from("iljtfI.,:;'|!·"))
const WIDE_LOWER = new Set(Array.from('mw'))

function charEm(ch: string): number {
  const cp = ch.codePointAt(0) ?? 0
  if (cp === 0x20) return 0.28
  if (cp >= 0x2e80) return cp >= 0x1f000 ? 1.15 : 1
  if (NARROW.has(ch)) return 0.3
  if (ch >= '0' && ch <= '9') return 0.57
  if (ch === 'M' || ch === 'W') return 0.88
  if (ch >= 'A' && ch <= 'Z') return 0.69
  if (WIDE_LOWER.has(ch)) return 0.82
  if (ch >= 'a' && ch <= 'z') return 0.54
  if (ch === '≈') return 0.58
  return 0.6
}

/**
 * Conservative width estimate (px) for the system font stack. Real fonts differ per OS, so layouts pin the
 * left edge, right-align trailing items, and leave slack instead of trusting this to the pixel.
 */
export function estimateWidth(text: string, fontSize: number, bold = false): number {
  let em = 0
  for (const ch of text) em += charEm(ch)
  return em * fontSize * (bold ? 1.07 : 1) * 1.03
}

/** Truncates `text` with an ellipsis so its estimated width fits `maxWidth`. */
export function fitText(text: string, fontSize: number, maxWidth: number, bold = false): string {
  if (estimateWidth(text, fontSize, bold) <= maxWidth) return text
  const chars = Array.from(text)
  while (chars.length > 1) {
    chars.pop()
    const candidate = `${chars.join('').trimEnd()}${ELLIPSIS}`
    if (estimateWidth(candidate, fontSize, bold) <= maxWidth) return candidate
  }
  return ELLIPSIS
}

/** Rounds to one decimal for compact, stable SVG coordinates. */
export function r1(n: number): string {
  const rounded = Math.round(n * 10) / 10
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}
