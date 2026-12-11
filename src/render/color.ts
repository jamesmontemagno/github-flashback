/** Tiny CSS colour toolkit (hex / rgb() / rgba()) so primitives can fade, mix, and contrast-check theme colours. */

export interface RGBA {
  r: number
  g: number
  b: number
  /** 0..1 */
  a: number
}

const cache = new Map<string, RGBA>()
const NAMED: Record<string, RGBA> = {
  white: { r: 255, g: 255, b: 255, a: 1 },
  black: { r: 0, g: 0, b: 0, a: 1 },
  transparent: { r: 0, g: 0, b: 0, a: 0 },
}
const FALLBACK: RGBA = { r: 0, g: 0, b: 0, a: 1 }

const clamp255 = (v: number): number => Math.min(255, Math.max(0, v))
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v))

function parseUncached(input: string): RGBA {
  const s = input.trim().toLowerCase()
  const named = NAMED[s]
  if (named) return named
  if (s.startsWith('#')) {
    let hex = s.slice(1)
    if (hex.length === 3 || hex.length === 4) hex = [...hex].map((c) => c + c).join('')
    if (hex.length !== 6 && hex.length !== 8) return FALLBACK
    const n = Number.parseInt(hex, 16)
    if (Number.isNaN(n)) return FALLBACK
    if (hex.length === 6) return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 }
    return { r: (n >>> 24) & 255, g: (n >>> 16) & 255, b: (n >>> 8) & 255, a: (n & 255) / 255 }
  }
  const m = /^rgba?\(([^)]+)\)$/.exec(s)
  if (m?.[1]) {
    const parts = m[1].split(/[\s,/]+/).filter(Boolean).map(Number)
    const [r, g, b, a] = parts
    if (r === undefined || g === undefined || b === undefined || [r, g, b].some(Number.isNaN)) return FALLBACK
    return { r: clamp255(r), g: clamp255(g), b: clamp255(b), a: a === undefined || Number.isNaN(a) ? 1 : clamp01(a) }
  }
  return FALLBACK
}

/** Parses `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, `rgb()/rgba()`, and white/black/transparent. Unknown input -> opaque black (never throws). */
export function parseColor(input: string): RGBA {
  const hit = cache.get(input)
  if (hit) return hit
  const parsed = parseUncached(input)
  if (cache.size > 512) cache.clear()
  cache.set(input, parsed)
  return parsed
}

/** Serialises to a canvas-safe `rgba(r,g,b,a)` string. */
export function formatRgba(c: RGBA): string {
  const a = Math.round(clamp01(c.a) * 1000) / 1000
  return `rgba(${Math.round(clamp255(c.r))},${Math.round(clamp255(c.g))},${Math.round(clamp255(c.b))},${a})`
}

/** Multiplies the colour's own alpha by `alpha` (0..1). `withAlpha('rgba(255,255,255,0.5)', 0.5)` -> 0.25 alpha. */
export function withAlpha(color: string, alpha: number): string {
  const c = parseColor(color)
  return formatRgba({ ...c, a: c.a * clamp01(alpha) })
}

/** Linear sRGB-space mix of two colours; `t` 0 -> a, 1 -> b. Alpha is mixed too. */
export function mixColors(a: string, b: string, t: number): string {
  const x = parseColor(a)
  const y = parseColor(b)
  const k = clamp01(t)
  return formatRgba({
    r: x.r + (y.r - x.r) * k,
    g: x.g + (y.g - x.g) * k,
    b: x.b + (y.b - x.b) * k,
    a: x.a + (y.a - x.a) * k,
  })
}

/** WCAG relative luminance (alpha ignored). */
export function relativeLuminance(color: string): number {
  const { r, g, b } = parseColor(color)
  const lin = (v: number): number => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

/** WCAG contrast ratio (1..21) between two opaque colours. */
export function contrastRatio(fg: string, bg: string): number {
  const l1 = relativeLuminance(fg)
  const l2 = relativeLuminance(bg)
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}

export function contrastingInk(fill: string): string {
  return contrastRatio(fill, '#101411') >= contrastRatio(fill, '#FFFFFF') ? '#101411' : '#FFFFFF'
}
