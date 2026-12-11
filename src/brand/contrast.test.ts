import { describe, expect, it } from 'vitest'
import { accents, flashback, gray, green, kindColorways } from './colors.ts'
import { seriesColors, themeForAccent, themes, type Theme } from '../render/themes.ts'
import type { AccentKey } from '../stats/types.ts'

type Rgb = [number, number, number]
type Rgba = [number, number, number, number]

function parse(color: string): Rgba {
  const c = color.trim()
  const hex = /^#([0-9a-f]{6})$/i.exec(c)
  if (hex) {
    const n = parseInt(hex[1] as string, 16)
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1]
  }
  const m = /^rgba?\(([^)]+)\)$/.exec(c)
  if (m) {
    const p = (m[1] as string).split(',').map((s) => Number(s.trim()))
    return [p[0] as number, p[1] as number, p[2] as number, p[3] ?? 1]
  }
  throw new Error(`Unparseable colour ${color}`)
}

const over = (fg: Rgba, bg: Rgb): Rgb => [0, 1, 2].map((i) => (fg[i] as number) * fg[3] + (bg[i] as number) * (1 - fg[3])) as Rgb

function luminance([r, g, b]: Rgb): number {
  const lin = (v: number): number => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

export function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

const rgb = (c: string): Rgb => over(parse(c), [0, 0, 0])

/** Backgrounds text can sit on: the flat bg, the bg under the strongest point of each glow, and the card surface. */
function surfaces(theme: Theme): { name: string; color: Rgb }[] {
  const bg = rgb(theme.bg)
  const out = [{ name: 'bg', color: bg }]
  for (const [i, g] of theme.glows.entries()) {
    const glow = parse(g.color)
    out.push({ name: `glow${i}`, color: over([glow[0], glow[1], glow[2], g.alpha], bg) })
  }
  out.push({ name: 'card', color: over(parse(theme.card), bg) })
  return out
}

const allThemes: [string, Theme][] = [
  ...Object.entries(themes),
  ...(Object.keys(accents) as AccentKey[]).map((k): [string, Theme] => [`accent-${k}`, themeForAccent(k)]),
]

describe('card + video theme contrast (WCAG)', () => {
  it.each(allThemes)('%s: text and muted text >= 4.5:1 on every surface', (id, theme) => {
    const failures: string[] = []
    for (const s of surfaces(theme)) {
      for (const [role, color] of [['text', theme.text], ['textMuted', theme.textMuted]] as const) {
        const ratio = contrast(rgb(color), s.color)
        if (ratio < 4.5) failures.push(`${id} ${role} on ${s.name}: ${ratio.toFixed(2)}`)
      }
    }
    expect(failures).toEqual([])
  })

  it.each(allThemes)('%s: accent numerals (large text) >= 3:1 and chart colours >= 3:1 on bg and card', (id, theme) => {
    const failures: string[] = []
    for (const s of surfaces(theme).filter((x) => x.name === 'bg' || x.name === 'card')) {
      for (const [role, color] of [['accent', theme.accent], ['accentSoft', theme.accentSoft]] as const) {
        const ratio = contrast(rgb(color), s.color)
        if (ratio < 3) failures.push(`${id} ${role} on ${s.name}: ${ratio.toFixed(2)}`)
      }
      theme.chart.forEach((color, i) => {
        const ratio = contrast(rgb(color), s.color)
        if (ratio < 3) failures.push(`${id} chart[${i}] ${color} on ${s.name}: ${ratio.toFixed(2)}`)
      })
    }
    expect(failures).toEqual([])
  })

  it.each(allThemes)('%s: series colours are all different and >= 3:1 on bg and card', (id, theme) => {
    const series = seriesColors(theme)
    expect(new Set(series.map((c) => c.toLowerCase())).size).toBe(series.length)
    const failures: string[] = []
    for (const s of surfaces(theme).filter((x) => x.name === 'bg' || x.name === 'card')) {
      series.forEach((color, i) => {
        const ratio = contrast(rgb(color), s.color)
        if (ratio < 3) failures.push(`${id} series[${i}] ${color} on ${s.name}: ${ratio.toFixed(2)}`)
      })
    }
    expect(failures).toEqual([])
  })
})

describe('page chrome tokens (src/index.css)', () => {
  const surfaceTokens = { page: flashback.base, raised: '#1b1b26', overlay: '#20202d', sunken: '#07070c' }
  const textTokens = { strong: '#fff9eb', default: '#f8f6f2', muted: '#c1bfcd', subtle: '#a19faf', accent: flashback.mint, danger: '#ff8d8a', focus: flashback.cyan }

  it('text tokens meet 4.5:1 on every surface', () => {
    const failures: string[] = []
    for (const [sn, sc] of Object.entries(surfaceTokens)) {
      for (const [tn, tc] of Object.entries(textTokens)) {
        if (tn === 'focus') continue
        const ratio = contrast(rgb(tc), rgb(sc))
        if (ratio < 4.5) failures.push(`${tn} on ${sn}: ${ratio.toFixed(2)}`)
      }
    }
    expect(failures).toEqual([])
  })

  it('focus ring and accent UI meet 3:1', () => {
    for (const sc of Object.values(surfaceTokens)) {
      expect(contrast(rgb(textTokens.focus), rgb(sc))).toBeGreaterThanOrEqual(3)
      expect(contrast(rgb(green[4]), rgb(sc))).toBeGreaterThanOrEqual(3)
    }
  })

  it('button label on the Flashback emerald is legible (dark text on green)', () => {
    expect(contrast(rgb(gray[6]), rgb(green[4]))).toBeGreaterThanOrEqual(4.5)
    // white on the emerald is the known failing pairing: guard that nothing relies on it
    expect(contrast(rgb('#ffffff'), rgb(green[4]))).toBeLessThan(4.5)
  })
})

describe('Flashback palette (src/brand/colors.ts)', () => {
  const night = rgb(flashback.night)
  const neon = { emerald: green[4], magenta: flashback.magenta, cyan: flashback.cyan, orange: flashback.orange, yellow: flashback.yellow, sepia: flashback.sepia }

  it.each(Object.entries(neon))('%s reads as text (>= 4.5:1) on the Flashback night background', (_name, color) => {
    expect(contrast(rgb(color), night)).toBeGreaterThanOrEqual(4.5)
  })

  it('each tape ink is legible as link text and behind the dark action label', () => {
    for (const { from, to } of Object.values(kindColorways)) {
      for (const ink of [from, to]) {
        expect(contrast(rgb(ink), rgb(flashback.base))).toBeGreaterThanOrEqual(4.5)
        expect(contrast(rgb(ink), rgb('#07070c'))).toBeGreaterThanOrEqual(4.5)
      }
    }
  })

  it('the Polaroid cream paper carries ink text and the deep accents at 4.5:1', () => {
    const cream = rgb(flashback.cream)
    for (const color of [flashback.ink, flashback.inkMuted, flashback.deepGreen, flashback.deepMagenta, flashback.deepCyan, flashback.deepOrange, flashback.deepYellow]) {
      expect(contrast(rgb(color), cream)).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('the neon accents are NOT used as text on cream (they would fail)', () => {
    const cream = rgb(flashback.cream)
    for (const color of [flashback.magenta, flashback.cyan, flashback.orange, flashback.yellow]) {
      expect(contrast(rgb(color), cream)).toBeLessThan(4.5)
    }
  })
})
