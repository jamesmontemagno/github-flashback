/**
 * README badge renderer: `WrappedStats` in, a self-contained SVG string out. Pure and deterministic.
 *
 * Built to survive `<img src="badge.svg">` inside a GitHub README, where SVGs run in a locked-down image context:
 * no external references of any kind (no hrefs, <image>, @import, web fonts, scripts, or foreignObject), and the only
 * `url(...)` references point at in-file gradients and clip paths.
 *
 * Fonts: Geist cannot be embedded (it would need a remote or base64 font file, which READMEs and size limits
 * make impractical), so the badge uses the system font stack and every layout leaves slack for font differences.
 *
 * Colours come only from src/brand/colors.ts (plus the one muted grey the image cards already use for light-mode
 * secondary text, which is what keeps small text above 4.5:1 contrast).
 */
import { brandConfig } from '../brand/brand.config.ts'
import { drive, flashback, gray, green } from '../brand/colors.ts'
import { MARK_H, MARK_PATH, MARK_STROKE, markWidth } from '../brand/flashbackMark.ts'
import type { WrappedStats } from '../stats/types.ts'
import { hashSeed } from '../util/rng.ts'
import { badgeArt, type BadgeArt } from './artwork.ts'
import type { BadgeFact, BadgeFacts, BadgeHeat } from './summary.ts'
import { collectFacts } from './summary.ts'
import { escapeXml, estimateWidth, fitText, r1 } from './text.ts'

export type BadgeTheme = 'dark' | 'light' | BadgeArt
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
  border: string
  borderOpacity: number
  text: string
  muted: string
  /** Only for large text (>= 24px, or 18.66px bold): green 5 is just under 4.5:1 on Gray 1. */
  accent: string
  logo: string
  heat: readonly [string, string, string, string, string]
  heatOpacity: readonly [number, number, number, number, number]
  art?: BadgeArt
  pillLeft: string
  pillLeftText: string
  pillRight: string
  pillRightText: string
}

export const BADGE_PALETTES: Record<BadgeTheme, Palette> = {
  dark: {
    bg: gray[6],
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
  sunset: {
    art: 'sunset',
    bg: drive.ink,
    border: drive.grid,
    borderOpacity: 1,
    text: flashback.paper,
    muted: drive.haze,
    accent: flashback.gold,
    logo: flashback.paper,
    heat: [drive.glass, flashback.violet, flashback.pink, flashback.coral, flashback.gold],
    heatOpacity: [0.65, 1, 1, 1, 1],
    pillLeft: drive.ink,
    pillLeftText: flashback.paper,
    pillRight: flashback.gold,
    pillRightText: drive.ink,
  },
  vhs: {
    art: 'vhs',
    bg: flashback.night,
    border: gray[4],
    borderOpacity: 0.6,
    text: gray[1],
    muted: drive.chrome,
    accent: flashback.cyan,
    logo: flashback.cyan,
    heat: [gray[5], drive.teal, flashback.sky, flashback.cyan, green[1]],
    heatOpacity: [1, 1, 0.8, 1, 1],
    pillLeft: flashback.night,
    pillLeftText: gray[1],
    pillRight: flashback.cyan,
    pillRightText: flashback.ink,
  },
  polaroid: {
    art: 'polaroid',
    bg: flashback.cream,
    border: flashback.sepia,
    borderOpacity: 0.8,
    text: flashback.ink,
    muted: flashback.inkMuted,
    accent: flashback.deepCyan,
    logo: flashback.ink,
    heat: [flashback.sepia, flashback.deepCyan, flashback.deepCyan, flashback.deepCyan, green[6]],
    heatOpacity: [0.16, 0.45, 0.72, 1, 1],
    pillLeft: flashback.cream,
    pillLeftText: flashback.ink,
    pillRight: flashback.deepCyan,
    pillRightText: flashback.paper,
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

/** The Flashback mark, uniformly scaled to `height` (never distorted), drawn from the 64x48 artwork box. */
function logo(x: number, y: number, height: number, p: Palette): string {
  const scale = height / MARK_H
  return `<path transform="translate(${r1(x)} ${r1(y)}) scale(${scale.toFixed(4)})" fill="${p.logo}" stroke="${p.logo}" stroke-width="${MARK_STROKE}" stroke-linejoin="round" d="${MARK_PATH}"/>`
}

function logoWidth(height: number): number {
  return markWidth(height)
}

function sparkle(cx: number, cy: number, r: number, fill: string): string {
  const k = r * 0.22
  const d = `M${r1(cx)} ${r1(cy - r)}C${r1(cx + k)} ${r1(cy - k)} ${r1(cx + k)} ${r1(cy - k)} ${r1(cx + r)} ${r1(cy)}C${r1(cx + k)} ${r1(cy + k)} ${r1(cx + k)} ${r1(cy + k)} ${r1(cx)} ${r1(cy + r)}C${r1(cx - k)} ${r1(cy + k)} ${r1(cx - k)} ${r1(cy + k)} ${r1(cx - r)} ${r1(cy)}C${r1(cx - k)} ${r1(cy - k)} ${r1(cx - k)} ${r1(cy - k)} ${r1(cx)} ${r1(cy - r)}Z`
  return `<path fill="${fill}" d="${d}"/>`
}

interface SvgLayer {
  defs: string
  body: string
}

function square(x: number, y: number, size: number, inset: number): string {
  const side = r1(size - 2 * inset)
  return `M${r1(x + inset)} ${r1(y + inset)}h${side}v${side}h-${side}z`
}

/** One static path per level. Scatter the highlights across dates without animating hundreds of individual nodes. */
function heatmap(heat: BadgeHeat, x: number, y: number, pitch: number, p: Palette, animate: boolean): SvgLayer {
  const cell = pitch * 0.8
  const stroke = cell * 0.34
  const buckets = p.heat.map((): string[] => [])
  const active: { order: number; path: string }[] = []
  for (const c of heat.cells) {
    const cx = x + c.col * pitch
    const cy = y + c.row * pitch
    buckets[c.level].push(square(cx, cy, cell, stroke / 2))
    if (animate && c.level > 0) {
      active.push({ order: hashSeed(`${c.row}:${c.col}:glint`), path: square(cx, cy, cell, stroke / 4) })
    }
  }
  const body = buckets.map((paths, level) => {
    if (!paths.length) return ''
    const color = p.heat[level]
    const opacity = p.heatOpacity[level]
    const op = opacity < 1 ? ` opacity="${opacity}"` : ''
    return `<g${op}><path fill="${color}" stroke="${color}" stroke-width="${r1(stroke)}" stroke-linejoin="round" d="${paths.join('')}"/></g>`
  }).join('')
  if (!active.length) return { body, defs: '' }

  // Space even a sparse calendar across the whole cycle instead of lighting every date at once.
  const phases = Array.from({ length: Math.min(30, active.length) }, (): string[] => [])
  active.sort((a, b) => a.order - b.order).forEach(({ path }, i) => phases[i % phases.length].push(path))
  const period = 5000
  const defs =
    '<style>@keyframes gw-glint{0%,15%,100%{opacity:0}6%{opacity:.95}}' +
    `@media (prefers-reduced-motion:no-preference){.gw-shimmer{animation:gw-glint ${period}ms ease-in-out infinite}}</style>`
  const glints = phases.map((paths, i) =>
    `<path class="gw-shimmer" opacity="0" style="animation-delay:-${Math.round(i * period / phases.length)}ms" d="${paths.join('')}"/>`,
  ).join('')
  const highlight = `<g fill="${flashback.paper}" stroke="${p.text}" stroke-width=".8" stroke-opacity=".65" stroke-linejoin="round">${glints}</g>`
  return { defs, body: body + highlight }
}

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

function backdrop(w: number, h: number, p: Palette): string {
  return (
    `<rect width="${w}" height="${h}" fill="${p.bg}"/>` +
    `<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" fill="none" stroke="${p.border}" stroke-opacity="${p.borderOpacity}"/>`
  )
}

function heroText(value: string, x: number, baseline: number, size: number, maxWidth: number, p: Palette): string {
  let s = size
  while (s > 24 && estimateWidth(value, s, true) > maxWidth) s -= 2
  const tape = p.art === 'vhs'
  return text(x, baseline, value, s, tape ? flashback.ink : p.accent, {
    weight: p.art ? 800 : 700, anchor: tape ? 'middle' : undefined,
  })
}

function illustratedHero(art: BadgeArt, hero: BadgeFact | null, x: number, y: number, p: Palette): string {
  const tape = art === 'vhs'
  return (
    badgeArt(art, x, y) +
    heroText(hero?.value ?? '—', x + (tape ? 104 : 4), y + (tape ? 47 : 45), tape ? 34 : 40, 110, p) +
    text(x + (tape ? 104 : 5), y + 63, hero?.label ?? 'Total unavailable', tape ? 11 : 12, tape ? flashback.ink : p.text, {
      weight: 600, anchor: tape ? 'middle' : undefined,
    })
  )
}

function renderCard(f: BadgeFacts, p: Palette, animate: boolean): SvgLayer {
  const { width: W, height: H } = BADGE_SIZES.card
  const PAD = 24
  const parts = [backdrop(W, H, p)]

  const listX = 240
  const identity = `${f.year} · @${f.login}`
  if (p.art) {
    parts.push(logo(PAD, 10, 21, p))
    parts.push(text(60, 25, brandConfig.siteLabel, 12.5, p.text, { weight: 700 }))
    parts.push(text(208, 25, fitText(identity, 11.5, f.language ? 134 : 252), 11.5, p.muted))
    parts.push(languageChip(f, W - PAD, 25, 12, p, 106))
    parts.push(illustratedHero(p.art, f.hero, 20, 36, p))
  } else {
    const logoH = 30
    parts.push(logo(PAD, 15, logoH, p))
    const tx = PAD + logoWidth(logoH) + 11
    const room = listX - tx - 10
    parts.push(text(tx, 29.5, fitText(brandConfig.siteLabel, 12, room, true), 12, p.text, { weight: 700 }))
    parts.push(text(tx, 43.5, fitText(identity, 11.5, room), 11.5, p.muted))
    parts.push(languageChip(f, listX, 34, 12, p, W - PAD - listX, 'start'))
    if (f.hero) {
      parts.push(heroText(f.hero.value, PAD, 89, 38, 188, p))
      parts.push(text(PAD, 107.5, f.hero.label, 12, p.muted))
    } else {
      parts.push(text(PAD, 89, 'Flashback', 30, p.text, { weight: 700 }))
      parts.push(text(PAD, 107.5, 'Stats are still loading for this year', 12, p.muted))
    }
  }

  const rows: { fact: BadgeFact; copilot?: boolean }[] = []
  for (const fact of [f.commits, f.pullRequests, f.streak]) if (fact) rows.push({ fact })
  if (f.copilot) rows.push({ fact: f.copilot, copilot: true })
  for (const fact of [f.busiestDay, f.activeDays]) if (fact && rows.length < 4) rows.push({ fact })
  const pitch = p.art ? 19 : 17.5
  const startY = (p.art ? 51 : 62) + ((4 - Math.min(4, rows.length)) * pitch) / 2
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

  const grid = f.heat && heatmap(f.heat, PAD, 123, Math.min((W - PAD * 2) / f.heat.cols, 8.4), p, animate)
  parts.push(grid?.body ?? text(PAD, 158, 'Contribution calendar unavailable right now', 11.5, p.muted))
  return { defs: grid?.defs ?? '', body: parts.join('') }
}

function renderWide(f: BadgeFacts, p: Palette, animate: boolean): SvgLayer {
  const { width: W, height: H } = BADGE_SIZES.wide
  const PAD = 28
  const parts = [backdrop(W, H, p)]

  const logoH = p.art ? 25 : 44
  const tx = PAD + logoWidth(logoH) + (p.art ? 8 : 16)
  const heroX = p.art ? 218 : 276
  const room = heroX - tx - 10
  const siteSize = p.art ? 12 : 14
  parts.push(logo(PAD, p.art ? 27 : 24, logoH, p))
  parts.push(text(tx, 44, fitText(brandConfig.siteLabel, siteSize, room, true), siteSize, p.text, { weight: 700 }))
  parts.push(text(p.art ? PAD : tx, p.art ? 73 : 64, fitText(`${f.year} · @${f.login}`, 13, p.art ? 177 : room), 13, p.muted))
  parts.push(languageChip(f, p.art ? PAD : tx, p.art ? 105 : 112, 12.5, p, 150, 'start'))

  if (p.art) {
    parts.push(illustratedHero(p.art, f.hero, heroX, 30, p))
  } else if (f.hero) {
    parts.push(heroText(f.hero.value, heroX, 78, 46, 150, p))
    parts.push(text(heroX, 100, f.hero.label, 12.5, p.muted))
  }

  const zoneX = 450
  const zoneW = W - PAD - zoneX
  const stats: BadgeFact[] = []
  for (const fact of [f.commits, f.pullRequests, f.streak]) if (fact) stats.push(fact)
  for (const fact of [f.copilot, f.busiestDay, f.activeDays]) if (fact && stats.length < 4) stats.push(fact)

  const grid = f.heat && heatmap(f.heat, zoneX, 24, Math.min(zoneW / f.heat.cols, 7), p, animate)
  if (grid) parts.push(grid.body)
  const statY = grid ? 99 : 70
  const colW = zoneW / 4
  stats.slice(0, 4).forEach((fact, i) => {
    const x = zoneX + i * colW
    parts.push(text(x, statY, fitText(fact.value, 15, colW - 8, true), 15, p.text, { weight: 700 }))
    parts.push(text(x, statY + 15.5, fitText(fact.short ?? fact.label, 10.5, colW - 8), 10.5, p.muted))
  })
  return { defs: grid?.defs ?? '', body: parts.join('') }
}

function renderPill(f: BadgeFacts, p: Palette): SvgLayer & { width: number; height: number } {
  const H = BADGE_SIZES.pill.height
  const logoH = 22
  const leftLabel = `${brandConfig.siteLabel} · ${f.year}`
  const textX = 14 + logoWidth(logoH) + 8
  const leftW = Math.ceil(textX + estimateWidth(leftLabel, 13, true) + 14) + (p.art ? 70 : 0)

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
  const defs = `<clipPath id="gw-clip"><rect width="${W}" height="${H}"/></clipPath>`
  const body =
    `<g clip-path="url(#gw-clip)">` +
    `<rect width="${leftW}" height="${H}" fill="${p.pillLeft}"/>` +
    (rightW > 0 ? `<rect x="${leftW}" width="${rightW}" height="${H}" fill="${p.pillRight}"/>` : '') +
    `</g>` +
    logo(14, (H - logoH) / 2, logoH, p) +
    text(textX, 25, leftLabel, 13, p.pillLeftText, { weight: 700 }) +
    (p.art ? badgeArt(p.art, leftW - 71, 4, true) : '') +
    right +
    `<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" fill="none" stroke="${p.border}" stroke-opacity="${p.borderOpacity}"/>`
  return { defs, body, width: W, height: H }
}

/** Renders the badge and reports its pixel size (the pill's width depends on its content). */
export function renderBadge(stats: WrappedStats, options: BadgeOptions): RenderedBadge {
  const p = BADGE_PALETTES[options.theme]
  const f = collectFacts(stats, options.copilot !== false)
  const animate = options.animate === true

  let layout: SvgLayer & { width: number; height: number }
  if (options.layout === 'pill') {
    layout = renderPill(f, p)
  } else {
    const size = BADGE_SIZES[options.layout === 'wide' ? 'wide' : 'card']
    layout = { ...(options.layout === 'wide' ? renderWide(f, p, animate) : renderCard(f, p, animate)), ...size }
  }
  const { defs, body, width, height } = layout

  const title = `GitHub Flashback ${f.year} for @${f.login}`
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" ` +
    `role="img" aria-labelledby="gw-title gw-desc" font-family="${BADGE_FONT_STACK}">` +
    `<!-- GitHub Flashback badge: generated in the browser, no scripts or external references. System fonts only (Geist cannot be embedded in an image). -->` +
    `<title id="gw-title">${esc(title)}</title>` +
    `<desc id="gw-desc">${esc(f.description)}</desc>` +
    `<defs>${defs}</defs>` +
    body +
    `</svg>`
  return { svg, width, height }
}

export function renderBadgeSvg(stats: WrappedStats, options: BadgeOptions): string {
  return renderBadge(stats, options).svg
}
