/**
 * The compare card: two people, one scoreboard, one playful verdict. Drawn with the same render primitives and themes
 * as the single-profile cards, but with its own frame because `beginFrame` is built around one profile.
 */
import { type PaintedCard, cardBlob, withThemeFx } from '../cards/themeFx.ts'
import { brandConfig } from '../brand/brand.config.ts'
import { drawAnalogFrame } from '../cards/analog.ts'
import {
  type ImageSizeId,
  type ImageSource,
  type Layout,
  type Rect,
  type RenderEnv,
  type TextStyle,
  type Theme,
  type ThemeId,
  createSurface,
  defaultCardTheme,
  drawAvatar,
  drawBackground,
  drawBrandFooter,
  drawCard,
  drawChip,
  drawCardLockup,
  drawText,
  drawTextBlock,
  fillRoundRect,
  fitText,
  imageSizes,
  isAnalogPrint,
  loadAvatar,
  loadFonts,
  loadLogo,
  makeLayout,
  type Size,
  surfaceEnv,
  themes,
  weeklyContributions,
  withAlpha,
  withState,
  wrapText,
} from '../render/index.ts'
import type { WrappedStats } from '../stats/types.ts'
import { formatShortDate } from '../stats/format.ts'
import { compareAlt } from './copy.ts'
import { groupOrder, groupTitles, type CompareRow, type RowGroup, type RowId, type Side } from './rows.ts'
import { compareVerdict, type Verdict } from './verdict.ts'

type FixedCardSize = Extract<ImageSizeId, 'landscape' | 'square'>

/** `all-stats` is the tall scoreboard: every row with data, so its height depends on the pair. */
export type CompareCardSize = FixedCardSize | 'all-stats'

export const compareCardSizes: readonly CompareCardSize[] = ['landscape', 'square', 'all-stats']

export const compareCardSizeLabels: Record<CompareCardSize, string> = { landscape: 'Landscape', square: 'Square', 'all-stats': 'All stats' }

/** Rows that fit the scoreboard at each fixed size, in display order. */
const CARD_ROWS: Record<FixedCardSize, readonly RowId[]> = {
  landscape: ['commits', 'prs-merged', 'issues', 'reviews', 'conversations', 'active-days', 'streak'],
  square: ['commits', 'prs-merged', 'issues', 'reviews', 'conversations', 'stars-given', 'active-days', 'streak'],
}

export interface CardGroup {
  group: RowGroup
  title: string
  rows: CompareRow[]
}

/** The all-stats sections: every row where at least one side has data, empty sections dropped. */
export function allStatsGroups(verdict: Verdict): CardGroup[] {
  return groupOrder
    .map((group) => ({ group, title: groupTitles[group], rows: verdict.rows.filter((r) => r.group === group && (r.a.available || r.b.available)) }))
    .filter((g) => g.rows.length > 0)
}

/** The rows a card shows, in display order (also what its alt text reads out). */
export function compareCardRows(size: CompareCardSize, verdict: Verdict): CompareRow[] {
  if (size === 'all-stats') return allStatsGroups(verdict).flatMap((g) => g.rows)
  return CARD_ROWS[size].flatMap((id) => verdict.rows.filter((r) => r.id === id))
}

/** Header and footer bands drawn by `drawHeader`, in 1080-based units. */
const HEADER = { logo: 36, below: 30, footer: 26, above: 20 } as const

/** Vertical rhythm of the all-stats card in px (it is 1080 wide, so 1u = 1px). */
const TALL = { width: 1080, groupGap: 34, titleH: 58, padX: 34, padY: 6, rowH: 120, legendH: 70 } as const

const tallMargin = Math.round(TALL.width * 0.065)

function tallHeight(groups: readonly CardGroup[]): number {
  const m = metricsFor('all-stats')
  const head = tallMargin + HEADER.logo + HEADER.below
  const foot = tallMargin + HEADER.footer * 1.25 + HEADER.above
  const sections = groups.reduce((h, g, i) => h + (i > 0 ? TALL.groupGap : 0) + TALL.titleH + TALL.padY * 2 + g.rows.length * TALL.rowH, 0)
  return Math.ceil(head + m.stripH + m.gap + m.verdictH + m.gap + sections + TALL.legendH + foot)
}

/** Exact pixel size of a card; the all-stats card grows with the rows this pair has data for. */
export function compareCardDims(size: CompareCardSize, verdict: Verdict): Size {
  if (size === 'all-stats') return { width: TALL.width, height: tallHeight(allStatsGroups(verdict)) }
  const { width, height } = imageSizes[size]
  return { width, height }
}

const SHORT_LABEL: Partial<Record<RowId, string>> = {
  commits: 'Commits',
  'prs-merged': 'PRs merged',
  issues: 'Issues opened',
  reviews: 'Reviews',
  conversations: 'Conversations',
  'stars-given': 'Stars given',
  'active-days': 'Active days',
  streak: 'Longest streak',
}

export interface CompareCardAssets {
  a: ImageSource | null
  b: ImageSource | null
}

export interface CompareCardOptions {
  a: WrappedStats
  b: WrappedStats
  verdict?: Verdict
  size: CompareCardSize
  theme?: ThemeId
  /** Output scale vs the exact pixels (default 1). Use < 1 for previews. */
  scale?: number
  /** Return an HTMLCanvasElement (for display) instead of an OffscreenCanvas. */
  dom?: boolean
}

export interface RenderedCompareCard {
  canvas: HTMLCanvasElement | OffscreenCanvas
  /** Always encodes the full-resolution PNG, even when this render was a preview. */
  blob(): Promise<Blob>
  alt: string
  width: number
  height: number
}

/** Cards in the compare preview and export share the filename shape of the single-profile cards. */
export function compareFileName(a: WrappedStats, b: WrappedStats, size: CompareCardSize): string {
  const safe = (s: string): string => s.toLowerCase().replace(/[^a-z0-9-]/g, '')
  return `${brandConfig.fileSlug}-${a.year}-${safe(a.username)}-vs-${safe(b.username)}-${size}.png`
}

/** Painted at a quarter of the resolution and upscaled: keeps gradients smooth so exported PNGs stay small. */
function drawSmoothBackground(env: RenderEnv, dotFocus: { x: number; y: number }): void {
  const { ctx, size, theme } = env
  if (theme.id === 'sunset') return drawBackground(env, { grain: 0 })
  const low = createSurface(size.width, size.height, { dpr: 0.25, opaque: true })
  drawBackground(surfaceEnv(low, theme), { dots: 0, glow: 1, grain: 0 })
  withState(ctx, () => {
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(low.canvas as CanvasImageSource, 0, 0, size.width, size.height)
  })
  const dots = theme.dark ? 0.45 : 0.32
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
    const base = theme.dark ? '#FFFFFF' : '#101411'
    paths.forEach((p, i) => {
      ctx.fillStyle = withAlpha(base, dots * ((i + 1) / buckets) * 0.6)
      ctx.fill(p)
    })
  })
}

function playerInk(theme: Theme, side: Side) {
  return theme.id === 'sunset' ? theme.chart[side === 'a' ? 2 : 3] : theme.accent
}

interface Palette {
  lead: (side: Side) => string
  other: (side: Side) => string
  tie: string
  track: string
}

const paletteFor = (theme: Theme): Palette => ({
  lead: (side) => playerInk(theme, side),
  other: (side) => theme.id === 'sunset' ? withAlpha(playerInk(theme, side), 0.57) : withAlpha(theme.text, 0.3),
  tie: theme.id === 'sunset' ? theme.accent : withAlpha(theme.accentSoft, 0.75),
  track: withAlpha(theme.text, 0.08),
})

interface Metrics {
  landscape: boolean
  avatarR: number
  nameSize: number
  loginSize: number
  pillW: number
  pillH: number
  scoreSize: number
  captionSize: number
  verdictSize: number
  verdictH: number
  verdictLines: number
  stripH: number
  gap: number
  valueSize: number
  labelSize: number
  barH: number
  valueW: number
  labelW: number
  padX: number
  padY: number
}

const metricsFor = (size: CompareCardSize): Metrics =>
  size === 'landscape'
    ? {
        landscape: true,
        avatarR: 42,
        nameSize: 32,
        loginSize: 20,
        pillW: 168,
        pillH: 84,
        scoreSize: 38,
        captionSize: 14,
        verdictSize: 31,
        verdictH: 76,
        verdictLines: 2,
        stripH: 86,
        gap: 14,
        valueSize: 26,
        labelSize: 15,
        barH: 14,
        valueW: 118,
        labelW: 190,
        padX: 26,
        padY: 8,
      }
    : {
        landscape: false,
        avatarR: 54,
        nameSize: 46,
        loginSize: 27,
        pillW: 216,
        pillH: 124,
        scoreSize: 58,
        captionSize: 19,
        verdictSize: 46,
        verdictH: 166,
        verdictLines: 3,
        stripH: 130,
        gap: 26,
        valueSize: 37,
        labelSize: 20,
        barH: 20,
        valueW: 132,
        labelW: 0,
        padX: 34,
        padY: 10,
      }

function drawHeader(env: RenderEnv, L: Layout, a: WrappedStats, b: WrappedStats, m: Metrics): Rect {
  const { theme } = env
  const k = m.landscape ? 1.55 : 1
  const f = (units: number): number => L.s(units * k)
  const { safe } = L
  const logoH = f(HEADER.logo)
  const chipSize = f(24)
  const footerSize = f(HEADER.footer)
  const top = safe.y + logoH + f(HEADER.below)
  const bottom = safe.y + safe.h - footerSize * 1.25 - f(HEADER.above)
  const body = { x: safe.x, y: top, w: safe.w, h: Math.max(0, bottom - top) }
  const subject = `@${a.username} vs @${b.username}`
  if (isAnalogPrint(theme)) {
    const weeks = [a, b].map((s) => s.totals.contributions.provenance === 'unavailable' ? [] : weeklyContributions(s.calendar.days))
    drawAnalogFrame(env, L, {
      subject, year: a.year, edition: 'Head to head', through: a.isPartialYear ? a.through : b.isPartialYear ? b.through : undefined,
      activity: Array.from({ length: Math.max(weeks[0].length, weeks[1].length) }, (_, i) => (weeks[0][i] ?? 0) + (weeks[1][i] ?? 0)),
    })
    return body
  }
  drawSmoothBackground(env, { x: env.size.width * 0.9, y: env.size.height * 0.08 })
  drawCardLockup(env, safe, logoH, a.isPartialYear || b.isPartialYear)
  const chipY = safe.y + (logoH - chipSize * 1.8) / 2
  const year = drawChip(env, `Head to head ${a.year}`, safe.x + safe.w, chipY, { size: chipSize, align: 'right', weight: 650, maxWidth: safe.w * 0.5 })
  if (a.isPartialYear || b.isPartialYear) {
    drawChip(env, `Through ${formatShortDate(a.isPartialYear ? a.through : b.through)}`, year.x - f(12), chipY, {
      size: chipSize,
      align: 'right',
      dot: theme.accent,
      fill: null,
      border: theme.cardBorder,
      maxWidth: safe.w * 0.4,
    })
  }
  drawBrandFooter(env, L, { left: subject, size: footerSize })
  return body
}

const NAME_MIN = 0.42

function nameMaxWidth(body: Rect, m: Metrics): number {
  return body.w / 2 - m.pillW / 2 - m.avatarR * 2 - m.gap * 2
}

function showsLogin(stats: WrappedStats, name: string): boolean {
  // Skip the handle when the display name already is the login, and let the name use that space instead.
  return name.replace(/^@/, '').toLowerCase() !== (stats.profile.login || stats.username).toLowerCase()
}

/** One shared name size so a long handle doesn't leave the two profiles visibly unbalanced. */
function sharedNameSize(env: RenderEnv, names: readonly string[], body: Rect, m: Metrics): number {
  const maxWidth = nameMaxWidth(body, m)
  return Math.min(...names.map((n) => fitText(env, n, { size: m.nameSize, weight: 700 }, { maxWidth, minSize: m.nameSize * NAME_MIN }).size))
}

function drawProfile(env: RenderEnv, stats: WrappedStats, name: string, img: ImageSource | null, side: Side, body: Rect, cy: number, m: Metrics, nameSize: number): void {
  const { theme } = env
  const left = side === 'a'
  const cx = left ? body.x + m.avatarR : body.x + body.w - m.avatarR
  drawAvatar(env, img, cx, cy, m.avatarR, { monogram: stats.profile.name || stats.profile.login || stats.username,
    ringColor: theme.id === 'sunset' ? playerInk(theme, side) : undefined })
  const textX = left ? cx + m.avatarR + m.gap : cx - m.avatarR - m.gap
  const maxW = nameMaxWidth(body, m)
  const login = `@${stats.profile.login || stats.username}`
  const showLogin = showsLogin(stats, name)
  const align = left ? 'left' : 'right'
  drawText(env, name, textX, showLogin ? cy - nameSize * 0.32 : cy, { size: nameSize, weight: 700, align, baseline: 'middle' }, { maxWidth: maxW, minSize: m.nameSize * NAME_MIN })
  if (showLogin) {
    drawText(env, login, textX, cy + nameSize * 0.62, { size: m.loginSize, weight: 550, family: 'mono', color: theme.textMuted, align, baseline: 'middle' }, { maxWidth: maxW, minSize: m.loginSize * 0.7 })
  }
}

function drawScore(env: RenderEnv, verdict: Verdict, cx: number, cy: number, m: Metrics): void {
  const { theme } = env
  const rect: Rect = { x: cx - m.pillW / 2, y: cy - m.pillH / 2, w: m.pillW, h: m.pillH }
  drawCard(env, rect, { radius: m.pillH * 0.3 })
  const { tally, leader } = verdict
  const numberY = cy - m.pillH * 0.12
  const lit = (side: Side): string => (leader === side || theme.id === 'sunset' ? playerInk(theme, side) : theme.text)
  drawText(env, String(tally.a), cx - m.scoreSize * 0.55, numberY, { size: m.scoreSize, weight: 800, color: lit('a'), align: 'right', baseline: 'middle' })
  drawText(env, '–', cx, numberY, { size: m.scoreSize, weight: 500, color: theme.textMuted, align: 'center', baseline: 'middle' })
  drawText(env, String(tally.b), cx + m.scoreSize * 0.55, numberY, { size: m.scoreSize, weight: 800, color: lit('b'), align: 'left', baseline: 'middle' })
  drawText(env, 'ROUNDS WON', cx, cy + m.pillH * 0.3, { size: m.captionSize, weight: 600, family: 'mono', color: theme.textMuted, align: 'center', baseline: 'middle' }, { maxWidth: m.pillW - 16, minSize: m.captionSize * 0.7 })
}

function drawBar(env: RenderEnv, track: Rect, share: number, anchor: 'left' | 'right', fill: string, palette: Palette, barH: number): void {
  const { ctx } = env
  fillRoundRect(ctx, track, barH / 2, palette.track)
  if (!(share > 0)) return
  const w = Math.min(track.w, Math.max(barH, track.w * share))
  const rect: Rect = { x: anchor === 'left' ? track.x : track.x + track.w - w, y: track.y, w, h: track.h }
  fillRoundRect(ctx, rect, barH / 2, fill)
}

function drawRow(env: RenderEnv, row: CompareRow, label: string, area: Rect, palette: Palette, m: Metrics): void {
  const { theme } = env
  const cx = area.x + area.w / 2
  const stacked = !m.landscape
  const barCy = stacked ? area.y + area.h * 0.7 : area.y + area.h / 2
  const gutter = m.landscape ? 12 : 14
  const inner = m.valueW + gutter
  const leftEnd = stacked ? cx - gutter / 2 : cx - m.labelW / 2 - gutter
  const rightStart = stacked ? cx + gutter / 2 : cx + m.labelW / 2 + gutter
  const trackFor = (x0: number, x1: number): Rect => ({ x: x0, y: barCy - m.barH / 2, w: Math.max(0, x1 - x0), h: m.barH })
  const leftTrack = trackFor(area.x + inner, leftEnd)
  const rightTrack = trackFor(rightStart, area.x + area.w - inner)
  const colour = (side: Side): string => (row.edge === 'tie' ? palette.tie : row.edge === side ? palette.lead(side) : palette.other(side))

  drawBar(env, leftTrack, row.a.share, 'right', colour('a'), palette, m.barH)
  drawBar(env, rightTrack, row.b.share, 'left', colour('b'), palette, m.barH)

  const valueColour = (side: Side): string => (row.edge === side ? palette.lead(side) : theme.text)
  const value = (side: Side, x: number, align: 'left' | 'right'): void => {
    const data = side === 'a' ? row.a : row.b
    drawText(
      env,
      data.display,
      x,
      barCy,
      { size: m.valueSize, weight: 750, color: data.available ? valueColour(side) : theme.textMuted, align, baseline: 'middle' },
      { maxWidth: m.valueW, minSize: m.valueSize * 0.6 },
    )
  }
  value('a', area.x, 'left')
  value('b', area.x + area.w, 'right')

  const labelY = stacked ? area.y + area.h * 0.22 : area.y + area.h / 2
  drawText(env, label.toUpperCase(), cx, labelY, { size: m.labelSize, weight: 600, family: 'mono', color: theme.textMuted, align: 'center', baseline: 'middle' }, { maxWidth: stacked ? area.w * 0.6 : m.labelW, minSize: m.labelSize * 0.7 })
}

/** Narrows a two-line headline to its tightest width so the second line is never a lone orphan word. */
function balancedRect(env: RenderEnv, text: string, rect: Rect, style: TextStyle): Rect {
  if (wrapText(env, text, rect.w, style).length !== 2) return rect
  let lo = rect.w * 0.45
  let hi = rect.w
  for (let i = 0; i < 10; i++) {
    const mid = (lo + hi) / 2
    if (wrapText(env, text, mid, style).length <= 2) hi = mid
    else lo = mid
  }
  const w = Math.min(rect.w, hi + 10)
  return { ...rect, x: rect.x + (rect.w - w) / 2, w }
}

/** One all-stats row: values and label on top, butterfly bars from the centre, context lines below. */
function drawTallRow(env: RenderEnv, row: CompareRow, area: Rect, palette: Palette): void {
  const { theme } = env
  const cx = area.x + area.w / 2
  const topY = area.y + 36
  const barY = area.y + 74
  const subY = area.y + 102
  const barH = 18
  const valueW = 250
  const valueSize = 38
  const sideOf = (side: Side) => (side === 'a' ? row.a : row.b)
  const colour = (side: Side): string => {
    const data = sideOf(side)
    if (row.kind === 'text' && data.color) return data.color
    return row.edge === 'tie' ? palette.tie : row.edge === side ? palette.lead(side) : palette.other(side)
  }
  const half = area.w / 2 - 8
  drawBar(env, { x: area.x, y: barY - barH / 2, w: half, h: barH }, row.a.share, 'right', colour('a'), palette, barH)
  drawBar(env, { x: cx + 8, y: barY - barH / 2, w: half, h: barH }, row.b.share, 'left', colour('b'), palette, barH)

  const value = (side: Side, x: number, align: 'left' | 'right'): void => {
    const data = sideOf(side)
    const colourOf = !data.available ? theme.textMuted : row.edge === side ? palette.lead(side) : theme.text
    drawText(env, data.display, x, topY, { size: valueSize, weight: 750, color: colourOf, align, baseline: 'middle' }, { maxWidth: valueW, minSize: valueSize * 0.6 })
  }
  value('a', area.x, 'left')
  value('b', area.x + area.w, 'right')

  const labelStyle = { size: 19, weight: 600, family: 'mono' as const, color: theme.textMuted, align: 'center' as const, baseline: 'middle' as const }
  drawText(env, row.label.toUpperCase(), cx, topY, labelStyle, { maxWidth: area.w - valueW * 2 - 24, minSize: 14 })

  const subW = area.w / 2 - 96
  const sub = (side: Side, x: number, align: 'left' | 'right'): void => {
    const text = sideOf(side).sub
    if (!text) return
    drawText(env, text, x, subY, { size: 19, weight: 500, color: theme.textMuted, align, baseline: 'middle' }, { maxWidth: subW, minSize: 14 })
  }
  sub('a', area.x, 'left')
  sub('b', area.x + area.w, 'right')
  if (row.edge === 'tie') {
    drawText(env, row.kind === 'text' ? 'SAME PICK' : 'DEAD HEAT', cx, subY, { ...labelStyle, size: 16, color: theme.accent }, { maxWidth: 168, minSize: 12 })
  }
}

/** Every section in its own panel, then a one-line legend. Mirrors `tallHeight` exactly. */
function drawAllStats(env: RenderEnv, verdict: Verdict, body: Rect, top: number, palette: Palette): void {
  const { theme, ctx } = env
  let y = top
  allStatsGroups(verdict).forEach((g, i) => {
    if (i > 0) y += TALL.groupGap
    drawText(env, g.title.toUpperCase(), body.x + 6, y + TALL.titleH * 0.5, { size: 21, weight: 650, family: 'mono', color: theme.accent, baseline: 'middle' }, { maxWidth: body.w - 12 })
    y += TALL.titleH
    const panel: Rect = { x: body.x, y, w: body.w, h: TALL.padY * 2 + g.rows.length * TALL.rowH }
    drawCard(env, panel, { radius: 26 })
    const inner = { x: panel.x + TALL.padX, w: panel.w - TALL.padX * 2 }
    g.rows.forEach((row, j) => {
      const rowY = panel.y + TALL.padY + j * TALL.rowH
      if (j > 0) fillRoundRect(ctx, { x: inner.x, y: rowY - 1, w: inner.w, h: 2 }, 1, withAlpha(theme.text, 0.07))
      drawTallRow(env, row, { x: inner.x, y: rowY, w: inner.w, h: TALL.rowH }, palette)
    })
    y += panel.h
  })
  drawText(
    env,
    'Highlighted bar wins the round · ≈ estimate · n/a means GitHub could not tell us',
    body.x + body.w / 2,
    y + TALL.legendH * 0.55,
    { size: 19, weight: 500, color: theme.textMuted, align: 'center', baseline: 'middle' },
    { maxWidth: body.w, minSize: 14 },
  )
}

/** Synchronous drawing; every async asset (fonts, logo, avatars) must be ready before this is called. */
export function drawCompareCard(env: RenderEnv, a: WrappedStats, b: WrappedStats, verdict: Verdict, assets: CompareCardAssets, size: CompareCardSize): void {
  const L = makeLayout(env.size, { ignoreSocialSafeAreas: true })
  const m = metricsFor(size)
  const palette = paletteFor(env.theme)
  const body = drawHeader(env, L, a, b, m)

  const stripCy = body.y + m.stripH / 2
  const nameSize = sharedNameSize(env, [verdict.names.a, verdict.names.b], body, m)
  drawProfile(env, a, verdict.names.a, assets.a, 'a', body, stripCy, m, nameSize)
  drawProfile(env, b, verdict.names.b, assets.b, 'b', body, stripCy, m, nameSize)
  drawScore(env, verdict, body.x + body.w / 2, stripCy, m)

  const verdictY = body.y + m.stripH + m.gap
  // Fixed-size cards spend the headline's space on more stat rows; the tall card keeps it above its sections.
  if (size !== 'all-stats') {
    const panelY = verdictY
    const panel: Rect = { x: body.x, y: panelY, w: body.w, h: Math.max(0, body.y + body.h - panelY) }
    drawCard(env, panel, { radius: Math.min(26, panel.h * 0.1) })
    const rows = compareCardRows(size, verdict)
    if (rows.length === 0) return
    const inner: Rect = { x: panel.x + m.padX, y: panel.y + m.padY, w: panel.w - m.padX * 2, h: panel.h - m.padY * 2 }
    const rowH = inner.h / rows.length
    rows.forEach((row, i) => {
      drawRow(env, row, SHORT_LABEL[row.id] ?? row.label, { x: inner.x, y: inner.y + i * rowH, w: inner.w, h: rowH }, palette, m)
    })
    return
  }

  const verdictStyle = { size: m.verdictSize, weight: 700, align: 'center' as const, color: env.theme.text }
  const verdictText = `${verdict.headline}.`
  drawTextBlock(
    env,
    verdictText,
    balancedRect(env, verdictText, { x: body.x, y: verdictY, w: body.w, h: m.verdictH }, verdictStyle),
    verdictStyle,
    { maxLines: m.verdictLines, lineHeight: 1.16, valign: 'middle', minSize: m.verdictSize * 0.72 },
  )
  drawAllStats(env, verdict, body, verdictY + m.verdictH + m.gap, palette)
}

async function loadCardAssets(a: WrappedStats, b: WrappedStats): Promise<CompareCardAssets> {
  const [ia, ib] = await Promise.all([
    loadAvatar(a.profile.avatarUrl, { size: 512 }).catch(() => null),
    loadAvatar(b.profile.avatarUrl, { size: 512 }).catch(() => null),
    loadFonts(),
    loadLogo().catch(() => undefined),
  ])
  return { a: ia, b: ib }
}

function paint(opts: CompareCardOptions, verdict: Verdict, assets: CompareCardAssets, scale: number, dom: boolean): PaintedCard {
  const { width, height } = compareCardDims(opts.size, verdict)
  const surface = createSurface(width, height, { dpr: scale, opaque: true, dom })
  const env = surfaceEnv(surface, themes[opts.theme ?? defaultCardTheme])
  drawCompareCard(env, opts.a, opts.b, verdict, assets, opts.size)
  return withThemeFx(surface.canvas, env, [opts.a.username, opts.b.username, opts.a.year, 'compare'])
}

export async function renderCompareCard(opts: CompareCardOptions): Promise<RenderedCompareCard> {
  const verdict = opts.verdict ?? compareVerdict(opts.a, opts.b)
  const assets = await loadCardAssets(opts.a, opts.b)
  const scale = opts.scale && opts.scale > 0 ? opts.scale : 1
  const shown = paint(opts, verdict, assets, scale, opts.dom ?? false)
  shown.applyFx()
  const { width, height } = compareCardDims(opts.size, verdict)
  return {
    canvas: shown.canvas,
    width,
    height,
    alt: compareAlt(verdict, opts.a.year, compareCardRows(opts.size, verdict)),
    blob: cardBlob(shown, scale, () => paint(opts, verdict, assets, 1, false)),
  }
}
