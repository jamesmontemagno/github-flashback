/**
 * The Repository Unwrapped share card (landscape 1200x630 and square 1080x1080), drawn with the shared render
 * primitives and themes. The card is a celebration of the project: the headline number, a few friendly totals, the
 * year's rhythm, the repository's personality and its languages. It never ranks people.
 */
import { canvasToPng } from '../cards/png.ts'
import { denoiseSmoothRegions } from '../cards/denoise.ts'
import {
  type ImageSizeId,
  type ImageSource,
  type Rect,
  type RenderEnv,
  type ThemeId,
  createSurface,
  drawAvatar,
  drawBackground,
  drawBigNumber,
  drawCard,
  drawChip,
  drawEyebrow,
  drawLegend,
  drawLockup,
  drawStackedBar,
  drawText,
  drawTextBlock,
  fillRoundRect,
  imageSizes,
  loadAvatar,
  loadFonts,
  loadLogo,
  makeLayout,
  measureText,
  surfaceEnv,
  themeForAccent,
  themes,
  withAlpha,
  withState,
} from '../render/index.ts'
import { brandConfig } from '../brand/brand.config.ts'
import { appd } from '../brand/colors.ts'
import { loadMascot } from '../render/mascot.ts'
import { seriesColors } from '../render/themes.ts'
import { formatDate } from '../app/fmt.ts'
import { isKnown, statText } from './copy.ts'
import { repoDesignCopy, repoHighlight, type RepoDesign } from './highlights.ts'
import { drawFeature } from './posters.ts'
import { collectPortraits, creditPeople } from './videoPlan.ts'
import type { Contributor, RepoStats } from './types.ts'

export type RepoCardSize = Extract<ImageSizeId, 'landscape' | 'square'>

export const repoCardSizes: readonly RepoCardSize[] = ['landscape', 'square']

export const repoCardSizeLabels: Record<RepoCardSize, string> = { landscape: 'Landscape', square: 'Square' }

export const repoCardThemes = ['dark', 'light', 'spectrum', 'mona-purple', 'high-contrast'] as const satisfies readonly ThemeId[]
export type RepoCardTheme = (typeof repoCardThemes)[number]

const repoPalettes = {
  light: themes.light,
  'high-contrast': themes['high-contrast'],
  spectrum: { ...themes.spectrum, chart: [appd.pink, appd.blue, appd.indigo, appd.green, appd.orange, appd.purple] },
  'mona-purple': { ...themes['mona-purple'], chart: themes['mona-purple'].heat.slice(1) },
}

export interface RepoCardOptions {
  stats: RepoStats
  size: RepoCardSize
  design?: RepoDesign
  theme?: RepoCardTheme
  /** Output scale vs the exact pixels (default 1). Use < 1 for previews. */
  scale?: number
  /** Return an HTMLCanvasElement (for display) instead of an OffscreenCanvas. */
  dom?: boolean
}

export interface RenderedRepoCard {
  canvas: HTMLCanvasElement | OffscreenCanvas
  /** Always encodes the full-resolution PNG, even when this render was a preview. */
  blob(): Promise<Blob>
  alt: string
  width: number
  height: number
}

interface Metrics {
  landscape: boolean
  logoH: number
  chip: number
  footer: number
  gap: number
  avatarR: number
  name: number
  desc: number
  big: number
  statValue: number
  statLabel: number
  statRowH: number
  chartH: number
  chartLabel: number
  personaEyebrow: number
  personaName: number
  personaTag: number
  legend: number
  barH: number
  pad: number
}

const metricsFor = (size: RepoCardSize): Metrics =>
  size === 'landscape'
    ? {
        landscape: true,
        logoH: 34,
        chip: 18,
        footer: 18,
        gap: 24,
        avatarR: 38,
        name: 42,
        desc: 19,
        big: 118,
        statValue: 38,
        statLabel: 13,
        statRowH: 0,
        chartH: 84,
        chartLabel: 13,
        personaEyebrow: 14,
        personaName: 36,
        personaTag: 19,
        legend: 15,
        barH: 10,
        pad: 28,
      }
    : {
        landscape: false,
        logoH: 46,
        chip: 24,
        footer: 24,
        gap: 28,
        avatarR: 48,
        name: 54,
        desc: 24,
        big: 150,
        statValue: 42,
        statLabel: 15,
        statRowH: 98,
        chartH: 64,
        chartLabel: 15,
        personaEyebrow: 16,
        personaName: 44,
        personaTag: 23,
        legend: 18,
        barH: 14,
        pad: 30,
      }

/** Keep standard backdrops flat; paint the optional gradients at quarter resolution for smaller PNGs. */
function drawSmoothBackground(env: RenderEnv, dotFocus: { x: number; y: number }): void {
  const { ctx, size, theme } = env
  if (theme.id !== 'spectrum' && theme.id !== 'mona-purple') {
    drawBackground(env, { glow: 0, grain: 0 })
    return
  }
  const low = createSurface(size.width, size.height, { dpr: 0.25, opaque: true })
  drawBackground(surfaceEnv(low, theme), { dots: 0, glow: 1, grain: 0 })
  withState(ctx, () => {
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(low.canvas as CanvasImageSource, 0, 0, size.width, size.height)
  })
  const u = Math.min(size.width, size.height) / 1080
  const step = 36 * u
  const radius = Math.max(0.8, 1.6 * u)
  const maxD = Math.hypot(Math.max(dotFocus.x, size.width - dotFocus.x), Math.max(dotFocus.y, size.height - dotFocus.y))
  const buckets = 5
  const paths: Path2D[] = Array.from({ length: buckets }, () => new Path2D())
  for (let y = step / 2; y < size.height; y += step) {
    for (let x = step / 2; x < size.width; x += step) {
      const k = Math.max(0, 1 - Math.hypot(x - dotFocus.x, y - dotFocus.y) / maxD) ** 1.4
      const p = paths[Math.min(buckets - 1, Math.floor(k * buckets))]
      if (p) {
        p.moveTo(x + radius, y)
        p.arc(x, y, radius, 0, Math.PI * 2)
      }
    }
  }
  withState(ctx, () => {
    paths.forEach((p, i) => {
      ctx.fillStyle = withAlpha('#FFFFFF', 0.27 * (i + 1) / buckets)
      ctx.fill(p)
    })
  })
}

interface Hero {
  value: number
  text: string
  /** Sits beside the number, so the card reads "1,043 commits in 2024". */
  unit: string
}

function heroOf(stats: RepoStats): Hero {
  const { totals, year } = stats
  if (isKnown(totals.commits)) return { value: totals.commits.value, text: statText(totals.commits), unit: `${totals.commits.value === 1 ? 'commit' : 'commits'} in ${year}` }
  if (isKnown(totals.pullRequestsOpened)) return { value: totals.pullRequestsOpened.value, text: statText(totals.pullRequestsOpened), unit: `pull requests opened in ${year}` }
  if (isKnown(totals.issuesOpened)) return { value: totals.issuesOpened.value, text: statText(totals.issuesOpened), unit: `issues opened in ${year}` }
  return { value: year, text: String(year), unit: 'year in review' }
}

interface Chart {
  values: number[]
  label: string
}

function chartOf(stats: RepoStats): Chart | null {
  const weekly = stats.activity.weekly
  if (isKnown(weekly) && weekly.value.length > 0) return { values: weekly.value.map((w) => w.commits), label: 'Commits per week' }
  const months = stats.activity.months
  if (isKnown(months) && months.value.some((n) => n > 0)) return { values: months.value, label: 'Commits per month' }
  return null
}

function drawChart(env: RenderEnv, chart: Chart, rect: Rect, labelSize: number): void {
  const { ctx, theme } = env
  drawText(env, chart.label.toUpperCase(), rect.x, rect.y - labelSize * 0.9, { size: labelSize, weight: 600, family: 'mono', color: theme.textMuted, baseline: 'middle' })
  const n = chart.values.length
  const gap = Math.max(2, rect.w / n / 4.5)
  const barW = (rect.w - gap * (n - 1)) / n
  const max = Math.max(1, ...chart.values)
  const peak = chart.values.indexOf(Math.max(...chart.values))
  withState(ctx, () => {
    chart.values.forEach((v, i) => {
      const h = Math.max(v > 0 ? 4 : 2, (v / max) * rect.h)
      const bar: Rect = { x: rect.x + i * (barW + gap), y: rect.y + rect.h - h, w: barW, h }
      const fill = i === peak && v > 0 ? theme.accentSoft : v > 0 ? withAlpha(theme.accent, 0.72) : withAlpha(theme.text, 0.12)
      fillRoundRect(ctx, bar, Math.min(barW / 2, 4), fill)
    })
  })
}

function drawStatTrio(env: RenderEnv, stats: RepoStats, area: Rect, m: Metrics, columns: number): number {
  const { theme } = env
  const { totals } = stats
  const entries: [string, string][] = [
    ['PRs merged', statText(totals.pullRequestsMerged)],
    ['Issues closed', statText(totals.issuesClosed)],
    ['Contributors', statText(totals.contributors)],
    ['Releases', statText(totals.releases)],
  ]
  const shown = columns === 3 ? [entries[0], entries[2], entries[3]] : entries
  const colW = area.w / shown.length
  shown.forEach((entry, i) => {
    if (!entry) return
    const x = area.x + i * colW + (m.landscape ? 0 : m.pad * 0.6)
    const cell: Rect = { x: area.x + i * colW, y: area.y, w: colW - (m.landscape ? 0 : 14), h: m.statRowH }
    if (!m.landscape) drawCard(env, cell, { radius: 22 })
    const maxW = colW - (m.landscape ? 18 : m.pad * 1.2 + 14)
    drawText(env, entry[1], x, area.y + (m.landscape ? m.statValue * 0.5 : m.statRowH * 0.42), { size: m.statValue, weight: 750, baseline: 'middle' }, { maxWidth: maxW, minSize: m.statValue * 0.6 })
    drawText(env, entry[0].toUpperCase(), x, area.y + (m.landscape ? m.statValue + m.statLabel + 4 : m.statRowH * 0.78), { size: m.statLabel, weight: 600, family: 'mono', color: theme.textMuted, baseline: 'middle' }, { maxWidth: maxW, minSize: m.statLabel * 0.7 })
  })
  return m.landscape ? m.statValue + m.statLabel * 2 + 8 : m.statRowH
}

function drawPersonality(env: RenderEnv, stats: RepoStats, rect: Rect, m: Metrics, withLanguages: boolean): void {
  const { theme } = env
  const { personality } = stats
  drawCard(env, rect, { radius: Math.min(30, rect.h * 0.1) })
  const inner: Rect = { x: rect.x + m.pad, y: rect.y + m.pad, w: rect.w - m.pad * 2, h: rect.h - m.pad * 2 }
  drawEyebrow(env, 'Repo personality', inner.x, inner.y + m.personaEyebrow / 2, { size: m.personaEyebrow, maxWidth: inner.w })
  const slices = isKnown(stats.languages) ? stats.languages.value.slice(0, m.landscape ? 3 : 4) : []
  const fullLangH = m.barH + m.legend * 1.3 + m.gap * 0.9
  const nameH = m.personaName * (m.landscape ? 2.35 : 1.35)
  const textNeeded = m.personaEyebrow + m.gap * 0.55 + nameH + m.gap * 0.3 + m.personaTag * 1.25 * 2
  // Languages are the first thing to give way when the card is short, so the name and tagline always fit.
  const langH = withLanguages && slices.length > 0 && inner.h >= textNeeded + fullLangH ? fullLangH : 0
  const textTop = inner.y + m.personaEyebrow + m.gap * 0.55
  const textArea: Rect = { x: inner.x, y: textTop, w: inner.w, h: Math.max(0, inner.y + inner.h - langH - textTop) }
  drawTextBlock(env, personality.name, { ...textArea, h: Math.min(nameH, textArea.h) }, { size: m.personaName, weight: 800, color: theme.accentSoft }, { maxLines: m.landscape ? 2 : 2, lineHeight: 1.08, valign: 'top', minSize: m.personaName * 0.7 })
  const tagTop = textArea.y + Math.min(nameH, textArea.h) + m.gap * 0.3
  drawTextBlock(env, personality.tagline, { x: textArea.x, y: tagTop, w: textArea.w, h: Math.max(0, textArea.y + textArea.h - tagTop) }, { size: m.personaTag, weight: 500, color: theme.textMuted }, { maxLines: m.landscape ? 3 : 2, lineHeight: 1.25, valign: 'top', minSize: m.personaTag * 0.8 })
  if (langH > 0) {
    const barY = inner.y + inner.h - langH + m.gap * 0.2
    const total = slices.reduce((s, l) => s + l.share, 0) || 1
    const colors = seriesColors(theme)
    const color = (i: number): string => colors[i % colors.length] ?? theme.accent
    drawStackedBar(
      env,
      slices.map((l, i) => ({ label: l.name, value: l.share / total, color: color(i) })),
      { x: inner.x, y: barY, w: inner.w, h: m.barH },
      { gap: 2 },
    )
    drawLegend(
      env,
      slices.map((l, i) => ({ label: l.name, color: color(i), value: `${Math.round(l.share * 100)}%` })),
      inner.x,
      barY + m.barH + m.gap * 0.3,
      { size: m.legend, direction: 'row', maxWidth: inner.w, gap: m.legend * 0.8 },
    )
  }
}

/** Synchronous drawing; every async asset (fonts, logo, avatar) must be ready before this is called. */
export function drawRepoCard(env: RenderEnv, stats: RepoStats, avatar: ImageSource | null, size: RepoCardSize,
  design: RepoDesign = 'yearbook', crew: Contributor[] = [], images?: ReadonlyMap<string, ImageSource | null>): void {
  const { theme } = env
  const L = makeLayout(env.size)
  const m = metricsFor(size)
  const { safe } = L
  drawSmoothBackground(env, { x: env.size.width * 0.88, y: env.size.height * 0.1 })

  // Header
  drawLockup(env, safe.x, safe.y, m.logoH)
  const chipY = safe.y + (m.logoH - m.chip * 1.8) / 2
  const chipLabel = stats.demo ? `Sample · ${stats.year}` : `Repo Unwrapped ${stats.year}`
  const yearChip = drawChip(env, chipLabel, safe.x + safe.w, chipY, { size: m.chip, align: 'right', weight: 650, maxWidth: safe.w * 0.5 })
  if (stats.isPartialYear) {
    drawChip(env, `Through ${formatDate(stats.through, 'short')}`, yearChip.x - m.gap * 0.5, chipY, { size: m.chip, align: 'right', dot: theme.accent, fill: null, border: theme.cardBorder, maxWidth: safe.w * 0.35 })
  }

  // Footer
  const footerY = safe.y + safe.h
  const tagW = measureText(env, brandConfig.hashtag, { size: m.footer, weight: 600 })
  drawText(env, brandConfig.hashtag, safe.x + safe.w, footerY, { size: m.footer, weight: 600, color: theme.textMuted, align: 'right' })
  drawText(env, `github.com/${stats.repo.fullName}`, safe.x, footerY, { size: m.footer, weight: 650, alpha: 0.9 }, { maxWidth: Math.max(0, safe.w - tagW - m.gap), minSize: m.footer * 0.7 })

  if (design !== 'yearbook') {
    const fact = repoHighlight(stats, design)
    if (!fact) throw new Error('This card needs data not available in the report.')
    const top = safe.y + m.logoH + m.gap * 1.65
    drawText(env, stats.repo.fullName, safe.x, top, { size: m.name * 0.77, weight: 730 }, { maxWidth: safe.w })
    const y = top + m.gap
    drawFeature(env, stats, design, fact, { x: safe.x, y, w: safe.w, h: footerY - y - m.footer * 2.4 }, 1, crew, images)
    return
  }

  // Bottom-anchored chart
  const chart = chartOf(stats)
  const chartBottom = footerY - m.footer * 1.25 - m.gap * 0.8
  const chartRect: Rect = { x: safe.x, y: chartBottom - m.chartH, w: safe.w, h: m.chartH }
  const chartTop = chart ? chartRect.y - m.chartLabel * 2.2 : chartBottom
  if (chart) drawChart(env, chart, chartRect, m.chartLabel)

  // Identity
  const idTop = safe.y + m.logoH + m.gap * 1.1
  const leftW = m.landscape ? safe.w * 0.575 : safe.w
  const cy = idTop + m.avatarR
  drawAvatar(env, avatar, safe.x + m.avatarR, cy, m.avatarR, { monogram: stats.repo.owner })
  const textX = safe.x + m.avatarR * 2 + m.gap * 0.7
  const textW = leftW - m.avatarR * 2 - m.gap * 0.7
  const owner = `${stats.repo.owner}/`
  const ownerW = measureText(env, owner, { size: m.name, weight: 500 })
  const hasDesc = !!stats.repo.description
  const nameY = hasDesc ? cy - m.desc * 0.55 : cy
  drawText(env, owner, textX, nameY, { size: m.name, weight: 500, color: theme.textMuted, baseline: 'middle' }, { maxWidth: textW * 0.4, minSize: m.name * 0.6 })
  const ownerUsed = Math.min(ownerW, textW * 0.4)
  drawText(env, stats.repo.name, textX + ownerUsed, nameY, { size: m.name, weight: 780, baseline: 'middle' }, { maxWidth: textW - ownerUsed, minSize: m.name * 0.55 })
  if (hasDesc) {
    drawText(env, stats.repo.description ?? '', textX, cy + m.name * 0.62, { size: m.desc, weight: 500, color: theme.textMuted, baseline: 'middle' }, { maxWidth: textW, minSize: m.desc * 0.8 })
  }

  // Hero number
  const hero = heroOf(stats)
  const bigTop = idTop + m.avatarR * 2 + m.gap * 0.9
  const big = drawBigNumber(env, hero.value, safe.x, bigTop + m.big * 0.8, {
    size: m.big,
    gradient: true,
    unit: hero.unit,
    unitScale: 0.28,
    tabular: false,
    maxWidth: leftW,
    format: () => hero.text,
  })

  if (m.landscape) {
    const rowTop = big.bottom + m.gap * 1.7
    drawStatTrio(env, stats, { x: safe.x, y: rowTop, w: leftW, h: m.statValue * 2 }, m, 3)
    const cardX = safe.x + leftW + m.gap * 1.6
    const card: Rect = { x: cardX, y: idTop, w: safe.x + safe.w - cardX, h: Math.max(0, chartTop - m.gap * 0.6 - idTop) }
    drawPersonality(env, stats, card, m, true)
  } else {
    const rowTop = big.bottom + m.gap
    drawStatTrio(env, stats, { x: safe.x, y: rowTop, w: safe.w + 14, h: m.statRowH }, m, 4)
    const cardTop = rowTop + m.statRowH + m.gap
    const card: Rect = { x: safe.x, y: cardTop, w: safe.w, h: Math.max(0, chartTop - m.gap * 0.7 - cardTop) }
    drawPersonality(env, stats, card, m, true)
  }
}

export async function renderRepoCard(opts: RepoCardOptions): Promise<RenderedRepoCard> {
  const { stats, size, design = 'yearbook', theme = 'dark' } = opts
  const colors = theme === 'dark' ? themeForAccent(stats.personality.accent) : repoPalettes[theme]
  const crew = design === 'crew' ? creditPeople(stats) : []
  const portraits = collectPortraits([], crew)
  const copilot = crew.find((p) => p.kind === 'copilot')
  if (copilot) portraits.push(copilot)
  const images = new Map<string, ImageSource | null>()
  const [avatar] = await Promise.all([
    design === 'yearbook' ? loadAvatar(stats.repo.avatarUrl, { size: 384 }) : null, loadFonts(), loadLogo(),
    ...portraits.map(async (p) => {
      images.set(p.login, p.kind === 'copilot' ? await loadMascot('pearl') : await loadAvatar(p.avatarUrl, { size: 192 }))
    }),
  ])
  const scale = opts.scale && opts.scale > 0 ? opts.scale : 1
  const { width, height } = imageSizes[size]
  const paint = (dpr: number, dom: boolean) => {
    const surface = createSurface(width, height, { dpr, opaque: true, dom })
    drawRepoCard(surfaceEnv(surface, colors), stats, avatar, size, design, crew, images)
    return surface.canvas
  }
  const canvas = paint(scale, opts.dom ?? false)
  return {
    canvas,
    width,
    height,
    alt: repoDesignCopy(stats, design).alt,
    blob: async () => {
      const full = scale === 1 ? canvas : paint(1, false)
      denoiseSmoothRegions(full)
      return canvasToPng(full)
    },
  }
}
