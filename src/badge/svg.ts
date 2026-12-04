/**
 * README badge renderer: `WrappedStats` in, a self-contained SVG string out. Pure and deterministic.
 *
 * Built to survive `<img src="badge.svg">` inside a GitHub README, where SVGs run in a locked-down image context:
 * no external references of any kind (no hrefs, <image>, @import, web fonts, scripts or foreignObject), and the only
 * `url(...)` references point at in-file gradients and clip paths.
 *
 * Fonts: Mona Sans cannot be embedded (it would need a remote or base64 font file, which READMEs and size limits
 * make impractical), so the badge uses the system font stack and every layout leaves slack for font differences.
 *
 * Colours come only from src/brand/colors.ts (plus the one muted grey the image cards already use for light-mode
 * secondary text, which is what keeps small text above 4.5:1 contrast).
 */
import { gray, green } from '../brand/colors.ts'
import { INVERTOCAT_H, INVERTOCAT_PATH, INVERTOCAT_W } from '../render/logo-paths.ts'
import type { WrappedStats } from '../stats/types.ts'
import type { BadgeFact, BadgeFacts, BadgeHeat } from './summary.ts'
import { collectFacts } from './summary.ts'
import { escapeXml, estimateWidth, fitText, r1 } from './text.ts'

export type BadgeTheme = 'dark' | 'light'
export type BadgeLayout = 'card' | 'wide' | 'pill'

export interface BadgeOptions {
  theme: BadgeTheme
  layout: BadgeLayout
  /** Show the Copilot line when the user has real Copilot activity. Default true. */
  copilot?: boolean
  /**
   * Opt-in contribution-square shimmer. Default false: browsers do not reliably forward
   * `prefers-reduced-motion` into SVGs shown via `<img>`, so a README badge is static unless asked.
   * When on, the animation is still wrapped in an in-SVG `prefers-reduced-motion:no-preference` query.
   */
  animate?: boolean
}

export interface RenderedBadge {
  svg: string
  width: number
  height: number
}

/** Fixed sizes; the pill's width follows its content, so it is only an estimate here. */
export const BADGE_SIZES: Record<BadgeLayout, { width: number; height: number }> = {
  card: { width: 495, height: 195 },
  wide: { width: 840, height: 140 },
  pill: { width: 250, height: 40 },
}

export const BADGE_FONT_STACK = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif"

interface Palette {
  bg: string
  glow: string
  glowOpacity: number
  border: string
  borderOpacity: number
  text: string
  muted: string
  /** Only for large text (>= 24px, or 18.66px bold): green 5 is just under 4.5:1 on Gray 1. */
  accent: string
  logo: string
  heat: readonly [string, string, string, string, string]
  heatOpacity: readonly [number, number, number, number, number]
  pillLeft: string
  pillLeftText: string
  pillRight: string
  pillRightText: string
}

export const BADGE_PALETTES: Record<BadgeTheme, Palette> = {
  dark: {
    bg: gray[6],
    glow: green[4],
    glowOpacity: 0.24,
    border: gray[4],
    borderOpacity: 0.4,
    text: gray[1],
    muted: gray[3],
    accent: green[3],
    logo: '#FFFFFF',
    heat: [gray[5], green[5], green[4], green[3], green[2]],
    heatOpacity: [1, 0.5, 1, 1, 1],
    pillLeft: gray[5],
    pillLeftText: gray[1],
    pillRight: green[4],
    pillRightText: gray[6],
  },
  light: {
    bg: gray[1],
    glow: green[2],
    glowOpacity: 0.3,
    border: gray[3],
    borderOpacity: 0.9,
    text: gray[6],
    muted: '#5b625d',
    accent: green[5],
    logo: '#000000',
    heat: [gray[2], green[2], green[3], green[4], green[5]],
    heatOpacity: [1, 1, 1, 1, 1],
    pillLeft: '#FFFFFF',
    pillLeftText: gray[6],
    pillRight: green[4],
    pillRightText: gray[6],
  },
}

const esc = escapeXml

function text(
  x: number,
  y: number,
  content: string,
  size: number,
  fill: string,
  opts: { weight?: number; anchor?: 'end' | 'middle' } = {},
): string {
  const weight = opts.weight ? ` font-weight="${opts.weight}"` : ''
  const anchor = opts.anchor ? ` text-anchor="${opts.anchor}"` : ''
  return `<text x="${r1(x)}" y="${r1(y)}" font-size="${size}"${weight}${anchor} fill="${fill}">${esc(content)}</text>`
}

/** The official Invertocat, uniformly scaled to `height` (never distorted), drawn from the 98x96 artwork box. */
function logo(x: number, y: number, height: number, p: Palette): string {
  const scale = height / INVERTOCAT_H
  return `<path transform="translate(${r1(x)} ${r1(y)}) scale(${scale.toFixed(4)})" fill="${p.logo}" d="${INVERTOCAT_PATH}"/>`
}

function logoWidth(height: number): number {
  return (height * INVERTOCAT_W) / INVERTOCAT_H
}

function sparkle(cx: number, cy: number, r: number, fill: string): string {
  const k = r * 0.22
  const d = `M${r1(cx)} ${r1(cy - r)}C${r1(cx + k)} ${r1(cy - k)} ${r1(cx + k)} ${r1(cy - k)} ${r1(cx + r)} ${r1(cy)}C${r1(cx + k)} ${r1(cy + k)} ${r1(cx + k)} ${r1(cy + k)} ${r1(cx)} ${r1(cy + r)}C${r1(cx - k)} ${r1(cy + k)} ${r1(cx - k)} ${r1(cy + k)} ${r1(cx - r)} ${r1(cy)}C${r1(cx - k)} ${r1(cy - k)} ${r1(cx - k)} ${r1(cy - k)} ${r1(cx)} ${r1(cy - r)}Z`
  return `<path fill="${fill}" d="${d}"/>`
}

interface Heatmap {
  svg: string
  animated: boolean
}

/** Contribution squares as one rounded-square path per level (stroke + fill trick keeps the file small). */
function heatmap(heat: BadgeHeat, x: number, y: number, pitch: number, p: Palette, animate: boolean): Heatmap {
  const cell = pitch * 0.8
  const stroke = cell * 0.34
  const side = cell - stroke
  const buckets = new Map<string, string[]>()
  const add = (key: string, d: string): void => {
    const list = buckets.get(key)
    if (list) list.push(d)
    else buckets.set(key, [d])
  }
  for (const c of heat.cells) {
    const cx = x + c.col * pitch + stroke / 2
    const cy = y + c.row * pitch + stroke / 2
    const d = `M${r1(cx)} ${r1(cy)}h${r1(side)}v${r1(side)}h${r1(-side)}z`
    const shimmer = animate && c.level >= 3
    add(shimmer ? `${c.level}:${c.col % 3}` : `${c.level}`, d)
  }
  const out: string[] = []
  const phaseClass = ['gw-a', 'gw-a gw-b', 'gw-a gw-c'] as const
  let animated = false
  for (let level = 0; level <= 4; level++) {
    const color = p.heat[level] as string
    const opacity = p.heatOpacity[level] as number
    const wrap = (d: string, cls?: string): string => {
      const op = opacity < 1 ? ` opacity="${opacity}"` : ''
      const klass = cls ? ` class="${cls}"` : ''
      return `<g${klass}${op}><path fill="${color}" stroke="${color}" stroke-width="${r1(stroke)}" stroke-linejoin="round" d="${d}"/></g>`
    }
    const plain = buckets.get(`${level}`)
    if (plain) out.push(wrap(plain.join('')))
    for (let phase = 0; phase < 3; phase++) {
      const shimmered = buckets.get(`${level}:${phase}`)
      if (shimmered) {
        animated = true
        out.push(wrap(shimmered.join(''), phaseClass[phase]))
      }
    }
  }
  return { svg: out.join(''), animated }
}

const SHIMMER_CSS =
  '@keyframes gw-p{0%,100%{opacity:1}50%{opacity:.5}}' +
  '@media (prefers-reduced-motion:no-preference){.gw-a{animation:gw-p 5s ease-in-out infinite}.gw-b{animation-delay:-1.7s}.gw-c{animation-delay:-3.3s}}'

/** Language dot + name, either right-aligned to `x` or starting at `x`. */
function languageChip(
  f: BadgeFacts,
  x: number,
  baselineY: number,
  size: number,
  p: Palette,
  maxWidth: number,
  align: 'start' | 'end' = 'end',
): string {
  if (!f.language) return ''
  const name = fitText(f.language.name, size, maxWidth)
  const dotR = size * 0.36
  const cy = r1(baselineY - size * 0.36)
  if (align === 'start') {
    return (
      `<circle cx="${r1(x + dotR)}" cy="${cy}" r="${r1(dotR)}" fill="${f.language.color}"/>` +
      text(x + dotR * 2 + size * 0.45, baselineY, name, size, p.text)
    )
  }
  const dotX = x - estimateWidth(name, size) - size * 0.9
  return (
    `<circle cx="${r1(dotX)}" cy="${cy}" r="${r1(dotR)}" fill="${f.language.color}"/>` +
    text(x, baselineY, name, size, p.text, { anchor: 'end' })
  )
}

function backdrop(w: number, h: number, radius: number, p: Palette, glow: { cx: number; cy: number; r: number }): { defs: string; body: string } {
  const defs =
    `<radialGradient id="gw-glow" gradientUnits="userSpaceOnUse" cx="${glow.cx}" cy="${glow.cy}" r="${glow.r}">` +
    `<stop offset="0" stop-color="${p.glow}" stop-opacity="${p.glowOpacity}"/>` +
    `<stop offset="1" stop-color="${p.glow}" stop-opacity="0"/></radialGradient>`
  const body =
    `<rect width="${w}" height="${h}" rx="${radius}" fill="${p.bg}"/>` +
    `<rect width="${w}" height="${h}" rx="${radius}" fill="url(#gw-glow)"/>` +
    `<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="${radius - 0.5}" fill="none" stroke="${p.border}" stroke-opacity="${p.borderOpacity}"/>`
  return { defs, body }
}

function heroText(hero: BadgeFact, x: number, baseline: number, size: number, maxWidth: number, p: Palette): string {
  let s = size
  while (s > 24 && estimateWidth(hero.value, s, true) > maxWidth) s -= 2
  return text(x, baseline, hero.value, s, p.accent, { weight: 700 })
}

function renderCard(f: BadgeFacts, p: Palette, animate: boolean): { defs: string; body: string; animated: boolean } {
  const { width: W, height: H } = BADGE_SIZES.card
  const PAD = 24
  const bd = backdrop(W, H, 12, p, { cx: W - 20, cy: 0, r: 300 })
  const parts: string[] = [bd.body]

  const logoH = 30
  parts.push(logo(PAD, 15, logoH, p))
  const tx = PAD + logoWidth(logoH) + 11
  parts.push(text(tx, 29.5, `GitHub Wrapped ${f.year}`, 14, p.text, { weight: 700 }))
  parts.push(text(tx, 43.5, fitText(`@${f.login}`, 11.5, 170), 11.5, p.muted))
  const listX = 240
  parts.push(languageChip(f, listX, 34, 12, p, W - PAD - listX, 'start'))

  if (f.hero) {
    parts.push(heroText(f.hero, PAD, 89, 38, 188, p))
    parts.push(text(PAD, 107.5, f.hero.label, 12, p.muted))
  } else {
    parts.push(text(PAD, 89, 'Wrapped', 30, p.text, { weight: 700 }))
    parts.push(text(PAD, 107.5, 'Stats are still loading for this year', 12, p.muted))
  }

  const rows: { fact: BadgeFact; copilot?: boolean }[] = []
  for (const fact of [f.commits, f.pullRequests, f.streak]) if (fact) rows.push({ fact })
  if (f.copilot) rows.push({ fact: f.copilot, copilot: true })
  for (const fact of [f.busiestDay, f.activeDays]) if (fact && rows.length < 4) rows.push({ fact })
  const pitch = 17.5
  const startY = 62 + ((4 - Math.min(4, rows.length)) * pitch) / 2
  rows.slice(0, 4).forEach((row, i) => {
    const y = startY + i * pitch
    const labelX = row.copilot ? listX + 13 : listX
    if (row.copilot) parts.push(sparkle(listX + 4.5, y - 3.8, 4.5, p.accent))
    parts.push(text(labelX, y, row.fact.label, 12, p.muted))
    parts.push(text(W - PAD, y, row.fact.value, 13, p.text, { weight: 700, anchor: 'end' }))
    if (i < Math.min(4, rows.length) - 1) {
      parts.push(
        `<line x1="${listX}" x2="${W - PAD}" y1="${r1(y + 6.5)}" y2="${r1(y + 6.5)}" stroke="${p.muted}" stroke-opacity="0.18"/>`,
      )
    }
  })

  let animated = false
  if (f.heat) {
    const pitchX = Math.min((W - PAD * 2) / f.heat.cols, 8.4)
    const hm = heatmap(f.heat, PAD, 123, pitchX, p, animate)
    parts.push(hm.svg)
    animated = hm.animated
  } else {
    parts.push(text(PAD, 158, 'Contribution calendar unavailable right now', 11.5, p.muted))
  }
  return { defs: bd.defs, body: parts.join(''), animated }
}

function renderWide(f: BadgeFacts, p: Palette, animate: boolean): { defs: string; body: string; animated: boolean } {
  const { width: W, height: H } = BADGE_SIZES.wide
  const PAD = 28
  const radius = 14
  const bd = backdrop(W, H, radius, p, { cx: W - 40, cy: 0, r: 460 })
  const parts: string[] = [bd.body]

  const logoH = 44
  parts.push(logo(PAD, 24, logoH, p))
  const tx = PAD + logoWidth(logoH) + 16
  parts.push(text(tx, 44, `GitHub Wrapped ${f.year}`, 16, p.text, { weight: 700 }))
  parts.push(text(tx, 64, fitText(`@${f.login}`, 13, 170), 13, p.muted))
  parts.push(languageChip(f, tx, 112, 12.5, p, 150, 'start'))

  const heroX = 276
  if (f.hero) {
    parts.push(heroText(f.hero, heroX, 78, 46, 150, p))
    parts.push(text(heroX, 100, f.hero.label, 12.5, p.muted))
  }

  const zoneX = 450
  const zoneW = W - PAD - zoneX
  const stats: BadgeFact[] = []
  for (const fact of [f.commits, f.pullRequests, f.streak]) if (fact) stats.push(fact)
  for (const fact of [f.copilot, f.busiestDay, f.activeDays]) if (fact && stats.length < 4) stats.push(fact)

  let animated = false
  let statY = 99
  if (f.heat) {
    const pitch = Math.min(zoneW / f.heat.cols, 7)
    const hm = heatmap(f.heat, zoneX, 24, pitch, p, animate)
    parts.push(hm.svg)
    animated = hm.animated
  } else {
    statY = 70
  }
  const colW = zoneW / 4
  stats.slice(0, 4).forEach((fact, i) => {
    const x = zoneX + i * colW
    parts.push(text(x, statY, fitText(fact.value, 15, colW - 8, true), 15, p.text, { weight: 700 }))
    parts.push(text(x, statY + 15.5, fitText(fact.short ?? fact.label, 10.5, colW - 8), 10.5, p.muted))
  })
  return { defs: bd.defs, body: parts.join(''), animated }
}

function renderPill(f: BadgeFacts, p: Palette): { defs: string; body: string; width: number; height: number } {
  const H = BADGE_SIZES.pill.height
  const logoH = 22
  const leftLabel = `Wrapped ${f.year}`
  const textX = 14 + logoWidth(logoH) + 8
  const leftW = Math.ceil(textX + estimateWidth(leftLabel, 13, true) + 14)

  let rightW = 0
  let right = ''
  if (f.hero) {
    const unit = f.hero.label.replace(/ so far$/, '')
    const valueW = estimateWidth(f.hero.value, 14, true)
    const unitW = estimateWidth(unit, 11)
    rightW = Math.ceil(12 + valueW + 6 + unitW + 14)
    const rx = leftW + 12
    right =
      text(rx, 25, f.hero.value, 14, p.pillRightText, { weight: 700 }) +
      text(rx + valueW + 6, 25, unit, 11, p.pillRightText)
  }
  const W = leftW + rightW
  const defs = `<clipPath id="gw-clip"><rect width="${W}" height="${H}" rx="${H / 2}"/></clipPath>`
  const body =
    `<g clip-path="url(#gw-clip)">` +
    `<rect width="${leftW}" height="${H}" fill="${p.pillLeft}"/>` +
    (rightW > 0 ? `<rect x="${leftW}" width="${rightW}" height="${H}" fill="${p.pillRight}"/>` : '') +
    `</g>` +
    logo(14, (H - logoH) / 2, logoH, p) +
    text(textX, 25, leftLabel, 13, p.pillLeftText, { weight: 700 }) +
    right +
    `<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="${H / 2 - 0.5}" fill="none" stroke="${p.border}" stroke-opacity="${p.borderOpacity}"/>`
  return { defs, body, width: W, height: H }
}

/** Renders the badge and reports its pixel size (the pill's width depends on its content). */
export function renderBadge(stats: WrappedStats, options: BadgeOptions): RenderedBadge {
  const p = BADGE_PALETTES[options.theme === 'light' ? 'light' : 'dark']
  const f = collectFacts(stats, options.copilot !== false)
  const animate = options.animate === true

  let layout: { defs: string; body: string; width: number; height: number; animated: boolean }
  if (options.layout === 'pill') {
    layout = { ...renderPill(f, p), animated: false }
  } else {
    const size = BADGE_SIZES[options.layout === 'wide' ? 'wide' : 'card']
    layout = { ...(options.layout === 'wide' ? renderWide(f, p, animate) : renderCard(f, p, animate)), ...size }
  }
  const { defs, body, width, height, animated } = layout

  const title = `GitHub Wrapped ${f.year} for @${f.login}`
  const style = animated ? `<style>${SHIMMER_CSS}</style>` : ''
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" ` +
    `role="img" aria-labelledby="gw-title gw-desc" font-family="${BADGE_FONT_STACK}">` +
    `<!-- GitHub Wrapped badge: generated in the browser, no scripts or external references. System fonts only (Mona Sans cannot be embedded in an image). -->` +
    `<title id="gw-title">${esc(title)}</title>` +
    `<desc id="gw-desc">${esc(f.description)}</desc>` +
    `<defs>${defs}${style}</defs>` +
    body +
    `</svg>`
  return { svg, width, height }
}

export function renderBadgeSvg(stats: WrappedStats, options: BadgeOptions): string {
  return renderBadge(stats, options).svg
}
