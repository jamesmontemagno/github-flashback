import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { MARK_PATH } from '../brand/flashbackMark.ts'
import { type SampleVariant, sampleStats } from '../stats/sample.ts'
import type { WrappedStats } from '../stats/types.ts'
import { BADGE_PALETTES, BADGE_SIZES, type BadgeLayout, type BadgeTheme, renderBadge, renderBadgeSvg } from './svg.ts'

const VARIANTS: SampleVariant[] = ['heavy', 'light', 'no-copilot', 'boost']
const LAYOUTS: BadgeLayout[] = ['card', 'wide', 'pill']
const THEMES: BadgeTheme[] = ['dark', 'light', 'sunset', 'vhs', 'polaroid']

function parse(svg: string): Document {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
  expect(doc.getElementsByTagName('parsererror').length, svg.slice(0, 300)).toBe(0)
  return doc
}

function textOf(svg: string): string {
  return Array.from(parse(svg).getElementsByTagName('text'))
    .map((t) => t.textContent ?? '')
    .join(' | ')
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

function withStats(patch: Partial<WrappedStats>): WrappedStats {
  return { ...sampleStats('heavy', 2025), ...patch }
}

describe('badge svg', () => {
  describe.each(VARIANTS)('variant %s', (variant) => {
    const stats = sampleStats(variant, 2025)

    it.each(LAYOUTS.flatMap((layout) => THEMES.map((theme) => [layout, theme] as const)))(
      '%s/%s is well-formed, accessible, and self-contained',
      (layout, theme) => {
        const { svg, width, height } = renderBadge(stats, { layout, theme })
        const doc = parse(svg)
        const root = doc.documentElement

        expect(root.tagName).toBe('svg')
        expect(root.getAttribute('xmlns')).toBe('http://www.w3.org/2000/svg')
        expect(root.getAttribute('role')).toBe('img')
        expect(root.getAttribute('width')).toBe(String(width))
        expect(root.getAttribute('height')).toBe(String(height))
        expect(root.getAttribute('viewBox')).toBe(`0 0 ${width} ${height}`)
        expect(height).toBe(BADGE_SIZES[layout].height)
        if (layout !== 'pill') expect(width).toBe(BADGE_SIZES[layout].width)

        const labelledBy = (root.getAttribute('aria-labelledby') ?? '').split(' ')
        for (const id of labelledBy) expect(doc.getElementById(id), id).not.toBeNull()
        expect(doc.getElementsByTagName('title')[0]?.textContent).toContain('@octocat')
        expect(doc.getElementsByTagName('desc')[0]?.textContent?.length).toBeGreaterThan(20)

        // Only the namespace may look like a URL; nothing can be fetched when the SVG is loaded as an <img>.
        expect(svg.replace('xmlns="http://www.w3.org/2000/svg"', '')).not.toMatch(/https?:|\/\//)
        expect(svg).not.toMatch(/<image|<script|foreignObject|@import|@font-face|\shref=|xlink:|<a[\s>]|on\w+=/i)
        expect(svg).not.toMatch(/url\((?!#)/)
        expect(svg).toContain('-apple-system')
      },
    )

    it.each(LAYOUTS)('%s uses the Flashback mark path, only brand colours, and no fake zeros', (layout) => {
      const svg = renderBadgeSvg(stats, { layout, theme: 'dark' })
      expect(svg).toContain(MARK_PATH)
      expect(svg).not.toMatch(/(^|[^\d.,])0 (commits|pull requests|contributions)/)
      const printed = textOf(svg)
      expect(printed).toContain('GitHubFlashback.com')
      expect(printed).toContain('2025')
      expect(printed).not.toMatch(/\bNaN\b|undefined|null|Infinity/)
    })

    it('card shows the Copilot line only when Copilot data exists', () => {
      const card = renderBadgeSvg(stats, { layout: 'card', theme: 'dark' })
      const hasCopilot = stats.copilot.detected
      expect(/Copilot|Co-authored/.test(textOf(card))).toBe(hasCopilot)
      if (variant === 'no-copilot') expect(card.toLowerCase()).not.toContain('copilot')
    })
  })

  it.each(LAYOUTS)('%s keeps the same profile facts across distinct artwork and palettes', (layout) => {
    const stats = sampleStats('heavy', 2026)
    const images = THEMES.map((theme) => renderBadgeSvg(stats, { layout, theme }))
    const classic = textOf(images[0]).split(' | ').sort()
    expect(classic.join(' ')).toContain('GitHubFlashback.com')
    expect(new Set(images).size).toBe(THEMES.length)
    for (const svg of images.slice(1)) expect(textOf(svg).split(' | ').sort()).toEqual(classic)
  })

  it('shows the Copilot line for heavy users and can be switched off', () => {
    const stats = sampleStats('heavy', 2025)
    expect(textOf(renderBadgeSvg(stats, { layout: 'card', theme: 'dark' }))).toContain('Copilot')
    expect(renderBadgeSvg(stats, { layout: 'card', theme: 'dark', copilot: false }).toLowerCase()).not.toContain(
      'copilot',
    )
  })

  it('is deterministic', () => {
    const stats = sampleStats('heavy', 2025)
    for (const layout of LAYOUTS) {
      for (const theme of THEMES) {
        const options = { layout, theme, animate: true }
        expect(renderBadgeSvg(stats, options)).toBe(renderBadgeSvg(sampleStats('heavy', 2025), options))
      }
    }
  })

  it('inlines exactly the Flashback mark from the brand asset', () => {
    const file = fs.readFileSync(path.resolve(process.cwd(), 'public/brand/flashback-mark.svg'), 'utf8')
    const d = /<path[^>]*\sd="([^"]+)"/.exec(file)?.[1]
    expect(d).toBe(MARK_PATH)
    expect(d).toBe('M30 4V44L6 24ZM58 4V44L34 24Z')
  })

  describe('animation', () => {
    it('is static by default', () => {
      const stats = sampleStats('heavy', 2025)
      for (const layout of ['card', 'wide', 'pill'] as const) {
        const svg = renderBadgeSvg(stats, { layout, theme: 'dark' })
        expect(svg).not.toContain('animation')
        expect(svg).not.toContain('<style')
      }
    })

    it.each(['card', 'wide'] as const)('%s shimmers on quiet days, but not on empty dates', (layout) => {
      const stats = sampleStats('light', 2026)
      const options = { layout, theme: 'dark', animate: true } as const
      stats.calendar.days = [
        { date: '2026-01-01', count: 1, level: 1 },
        { date: '2026-01-02', count: 0, level: 0 },
        { date: '2026-01-03', count: 3, level: 2 },
      ]
      const animated = renderBadgeSvg(stats, options)
      const doc = parse(animated)
      const glints = [...doc.querySelectorAll('path.gw-shimmer')]
      expect(new Set(glints.map((el) => el.getAttribute('style'))).size).toBe(2)
      expect(glints.map((el) => el.getAttribute('d')).join('').match(/M/g)).toHaveLength(2)
      expect(doc.querySelector('linearGradient')).toBeNull()
      expect(animated).not.toMatch(/url\((?!#)|\shref=|<script|foreignObject/i)
      expect(textOf(animated)).toBe(textOf(renderBadgeSvg(stats, { ...options, animate: false })))

      stats.calendar.days = stats.calendar.days.filter((day) => !day.count)
      expect(renderBadgeSvg(stats, options)).toBe(renderBadgeSvg(stats, { ...options, animate: false }))
    })

    it('opt-in shimmer is guarded by prefers-reduced-motion', () => {
      const stats = sampleStats('heavy', 2025)
      const animated = renderBadgeSvg(stats, { layout: 'card', theme: 'dark', animate: true })
      expect(animated).toContain('@media (prefers-reduced-motion:no-preference)')
      const css = parse(animated).getElementsByTagName('style')[0]?.textContent ?? ''
      expect(css.slice(0, css.indexOf('@media'))).not.toContain('animation:')
      expect(renderBadgeSvg(stats, { layout: 'wide', theme: 'light', animate: true })).toContain('animation:')
      expect(renderBadgeSvg(stats, { layout: 'pill', theme: 'dark', animate: true })).not.toContain('animation')
    })
  })

  describe('contrast', () => {
    it.each(THEMES)('%s palette keeps small text at 4.5:1 or better', (theme) => {
      const p = BADGE_PALETTES[theme]
      expect(contrast(p.text, p.bg)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(p.muted, p.bg)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(p.pillLeftText, p.pillLeft)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(p.pillRightText, p.pillRight)).toBeGreaterThanOrEqual(4.5)
      // The accent colour is reserved for large text, which only needs 3:1.
      expect(contrast(p.accent, p.bg)).toBeGreaterThanOrEqual(3)
    })

    it.each(LAYOUTS.flatMap((layout) => THEMES.map((theme) => [layout, theme] as const)))(
      '%s/%s only uses the accent for large text',
      (layout, theme) => {
        const p = BADGE_PALETTES[theme]
        const doc = parse(renderBadgeSvg(sampleStats('heavy', 2025), { layout, theme }))
        for (const el of Array.from(doc.getElementsByTagName('text'))) {
          const fill = el.getAttribute('fill')
          const size = Number(el.getAttribute('font-size'))
          if (fill === p.accent) expect(size).toBeGreaterThanOrEqual(24)
          else expect([p.text, p.muted, p.pillLeftText, p.pillRightText]).toContain(fill)
        }
      },
    )
  })

  describe('hostile input', () => {
    const hostile = `<script>alert(1)</script> & "quoted" 'single' ]]> <![CDATA[ 😀 \u0000\u0007 \u202e rtl`

    it('escapes and sanitises login and language names in every layout', () => {
      const base = sampleStats('heavy', 2025)
      const stats = withStats({
        username: hostile,
        languages: [{ ...base.languages[0]!, name: hostile, color: 'red;" onload="x' }, ...base.languages.slice(1)],
      })
      for (const layout of LAYOUTS) {
        for (const theme of THEMES) {
          const svg = renderBadgeSvg(stats, { layout, theme })
          const doc = parse(svg)
          expect(doc.getElementsByTagName('script').length).toBe(0)
          expect(svg).not.toContain('<script')
          expect(svg).not.toContain('alert(1)</script>')
          const forbidden = Array.from(svg).filter((ch) => {
            const cp = ch.codePointAt(0)!
            return (cp < 0x20 && cp !== 0x9 && cp !== 0xa && cp !== 0xd) || cp === 0x202e
          })
          expect(forbidden).toEqual([])
          expect(svg).not.toContain('onload')
          expect(svg).not.toMatch(/url\((?!#)/)
        }
      }
    })

    it('keeps emoji intact and clamps very long names', () => {
      const long = 'x'.repeat(500)
      const stats = withStats({ username: `${long} 😀` })
      for (const layout of LAYOUTS) {
        const svg = renderBadgeSvg(stats, { layout, theme: 'light' })
        parse(svg)
        expect(svg).not.toContain('x'.repeat(60))
        expect(svg.length).toBeLessThan(60_000)
      }
      expect(renderBadgeSvg(withStats({ username: 'ada😀' }), { layout: 'card', theme: 'dark' })).toContain('ada😀')
    })

    it('survives a missing language list and odd years', () => {
      const stats = withStats({ languages: [], year: 2024.9 })
      for (const layout of LAYOUTS) parse(renderBadgeSvg(stats, { layout, theme: 'dark' }))
    })
  })

  describe('provenance', () => {
    const exact = sampleStats('heavy', 2025)

    it('prefixes sampled counts with ≈ and omits unavailable ones instead of showing zero', () => {
      const stats = withStats({
        totals: {
          ...exact.totals,
          commits: { value: 1234, provenance: 'sampled' },
          pullRequests: { value: 0, provenance: 'unavailable' },
        },
      })
      const card = textOf(renderBadgeSvg(stats, { layout: 'card', theme: 'dark' }))
      expect(card).toContain('≈1,234')
      expect(card).not.toContain('Pull requests')
    })

    it('marks lower-bound counts with a "+" and reads them as "at least"', () => {
      const stats = withStats({ totals: { ...exact.totals, commits: { value: 6651, provenance: 'exact', atLeast: true } } })
      const svg = renderBadgeSvg(stats, { layout: 'card', theme: 'dark' })
      expect(textOf(svg)).toContain('6,651+')
      expect(parse(svg).getElementsByTagName('desc')[0]?.textContent).toContain('at least 6,651')
    })

    it('never shows non-exact zeros', () => {
      const stats = withStats({
        totals: { ...exact.totals, commits: { value: 0, provenance: 'estimated' } },
      })
      expect(textOf(renderBadgeSvg(stats, { layout: 'card', theme: 'dark' }))).not.toContain('Commits')
    })

    it('drops calendar-derived facts when the contribution total is not exact', () => {
      const stats = withStats({ totals: { ...exact.totals, contributions: { value: 900, provenance: 'sampled' } } })
      const text = textOf(renderBadgeSvg(stats, { layout: 'card', theme: 'dark' }))
      expect(text).toContain('≈900')
      expect(text).not.toMatch(/Longest streak|Busiest day|Active days/)
    })

    it('says "so far" for an unfinished year', () => {
      const stats = withStats({ isPartialYear: true })
      expect(textOf(renderBadgeSvg(stats, { layout: 'card', theme: 'dark' }))).toContain('so far')
    })

    it('renders a pill even when nothing is available', () => {
      const stats = withStats({
        totals: {
          ...exact.totals,
          contributions: { value: 0, provenance: 'unavailable' },
          commits: { value: 0, provenance: 'unavailable' },
          pullRequests: { value: 0, provenance: 'unavailable' },
        },
      })
      for (const layout of LAYOUTS) parse(renderBadgeSvg(stats, { layout, theme: 'dark' }))
    })
  })
})
