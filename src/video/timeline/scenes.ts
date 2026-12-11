/**
 * Scene painters for the Flashback video. Each is a pure function of local time `lt` (seconds since the scene started),
 * drawn on the neutral campaign theme with GitHub green as the one data highlight. Reveal times line up with the cue
 * offsets in cues.ts so charts land on the sound design.
 */
import { brandConfig } from '../../brand/brand.config.ts'
import { accents, appd, gray, green, spectrum } from '../../brand/colors.ts'
import { boostModel, yearsModel } from '../../cards/mediaModel.ts'
import { drawYearsChart } from '../../cards/yearsChart.ts'
import { localHighlights, usageBrand } from '../../copilotCli/blend.ts'
import { chronotype, hourTotals, peakSlot, weekdayTotals, weekendShare } from '../../copilotCli/derive.ts'
import { activeSurfaces, modelsModel } from '../../copilotCli/mediaModel.ts'
import {
  clamp,
  computeHeatmapGrid,
  drawArea,
  drawAvatar,
  drawBigNumber,
  drawDonut,
  drawHeatmap,
  drawLegend,
  drawProgressRing,
  drawStackedBar,
  drawText,
  drawTextBlock,
  easeInOutCubic,
  easeOutBack,
  easeOutCubic,
  fillRoundRect,
  lerp,
  mixColors,
  progress,
  relativeLuminance,
  spreadProgress,
  strokeRoundRect,
  withAlpha,
} from '../../render/index.ts'
import type { DrawEnv, Layout, Rect, Theme, loadAvatar } from '../../render/index.ts'
import { chronotypeLine, commentedThreadsLabel } from '../../stats/copy.ts'
import { formatCompact, formatDurationHours, formatLongDate, formatNumber, formatPercent, formatWeekdayDate, hourLabel, monthName, weekdayName } from '../../stats/format.ts'
import type { DayCount, WrappedStats } from '../../stats/types.ts'
import type { SceneId, VideoKind } from './cues.ts'

export interface Assets {
  avatar: Awaited<ReturnType<typeof loadAvatar>>
}

export interface SceneCtx {
  env: DrawEnv
  L: Layout
  stats: WrappedStats
  lt: number
  dur: number
  seed: number
  assets: Assets
  baseTheme: Theme
  kind: VideoKind
}

/** GitHub green: the one colour that means "your data" on the neutral page theme. */
const HI = green[4]
const RED = spectrum.red[1]
const ORANGE = spectrum.orange[0]
const NIGHT = spectrum.indigo[1]
const EARLY = spectrum.yellow[0]
const PALETTE = [appd.pink, appd.blue, appd.purple, appd.green]
const SURFACE_COLORS = [HI, spectrum.blue[0], spectrum.purple[0], gray[3]]

type Align = 'left' | 'center' | 'right'
type Baseline = 'top' | 'middle' | 'alphabetic' | 'bottom'

const fmt = (n: number): string => formatNumber(Math.round(n))
const fmtCompact = (n: number): string => formatCompact(Math.round(n))

/* ------------------------------------------------------------------ primitives */

function area(L: Layout): Rect {
  const top = L.s(112)
  return { x: L.safe.x, y: L.safe.y + top, w: L.safe.w, h: Math.max(0, L.safe.h - top - L.s(48)) }
}

const ease = (c: SceneCtx, at: number, d = 0.6): number => easeOutCubic(progress(c.lt, at, at + d))

/** Fades and lifts whatever `paint` draws, starting at `at` seconds. */
function reveal(c: SceneCtx, at: number, paint: () => void, lift = 18): void {
  const p = ease(c, at)
  if (p <= 0) return
  const { ctx } = c.env
  ctx.save()
  ctx.globalAlpha *= p
  ctx.translate(0, c.L.s(lift) * (1 - p))
  paint()
  ctx.restore()
}

/** Scales `paint` up around (cx, cy) with a little overshoot. */
function pop(c: SceneCtx, at: number, cx: number, cy: number, paint: () => void, d = 0.5): void {
  const t = progress(c.lt, at, at + d)
  if (t <= 0) return
  const { ctx } = c.env
  const k = lerp(0.6, 1, easeOutBack(t, 2))
  ctx.save()
  ctx.globalAlpha *= clamp(t * 3)
  ctx.translate(cx, cy)
  ctx.scale(k, k)
  ctx.translate(-cx, -cy)
  paint()
  ctx.restore()
}

interface TxtOptions {
  weight?: number
  color?: string
  muted?: boolean
  align?: Align
  baseline?: Baseline
  maxWidth?: number
  alpha?: number
}

/** Text at a size in design units; `baseline` defaults to 'top' so y is the top of the line. */
function txt(c: SceneCtx, text: string, x: number, y: number, size: number, o: TxtOptions = {}) {
  const { theme } = c.env
  const px = c.L.s(size)
  return drawText(c.env, text, x, y, {
    size: px,
    weight: o.weight ?? 500,
    color: o.color ?? (o.muted ? theme.textMuted : theme.text),
    align: o.align ?? 'left',
    baseline: o.baseline ?? 'top',
    alpha: o.alpha,
  }, { maxWidth: o.maxWidth, minSize: px * 0.6 })
}

function block(c: SceneCtx, text: string, rect: Rect, size: number, o: { muted?: boolean; weight?: number; maxLines?: number; color?: string; align?: Align } = {}) {
  const { theme } = c.env
  return drawTextBlock(c.env, text, rect, {
    size: c.L.s(size),
    weight: o.weight ?? (o.muted ? 400 : 500),
    color: o.color ?? (o.muted ? theme.textMuted : theme.text),
    align: o.align ?? 'left',
  }, { maxLines: o.maxLines ?? 3, lineHeight: 1.18, minSize: c.L.s(size * 0.7) })
}

function headingColor(id: SceneId): string {
  return PALETTE[Object.keys(SCENE_DRAW).indexOf(id) % PALETTE.length] ?? HI
}

/** Coloured tick + chapter title. Returns the content rect below it. */
function heading(c: SceneCtx, id: SceneId, title: string, at = 0): Rect {
  const { L, env } = c
  const b = area(L)
  reveal(c, at, () => {
    env.ctx.fillStyle = headingColor(id)
    env.ctx.fillRect(b.x, b.y, L.s(32), L.s(5))
    txt(c, title, b.x, b.y + L.s(32), 48, { maxWidth: b.w })
  })
  return { x: b.x, y: b.y + L.s(116), w: b.w, h: Math.max(0, b.h - L.s(116)) }
}

function footer(c: SceneCtx): void {
  const { L, env } = c
  const b = area(L)
  env.ctx.fillStyle = env.theme.cardBorder
  env.ctx.fillRect(b.x, L.safe.y + L.safe.h - L.s(12), b.w, L.s(1))
  drawText(env, `@${c.stats.username}`, b.x, L.safe.y + L.safe.h + L.s(22), {
    size: L.s(22), weight: 400, color: withAlpha(env.theme.textMuted, 0.85),
  }, { maxWidth: b.w })
}

function note(c: SceneCtx, body: Rect, text: string, at: number, align: Align = 'left'): void {
  if (!text) return
  reveal(c, at, () => {
    const x = align === 'center' ? body.x + body.w / 2 : align === 'right' ? body.x + body.w : body.x
    txt(c, text, x, body.y + body.h, 20, { muted: true, weight: 400, align, baseline: 'bottom', maxWidth: body.w, alpha: 0.85 })
  }, 8)
}

function rule(c: SceneCtx, x: number, y: number, w: number, color = c.env.theme.cardBorder): void {
  c.env.ctx.fillStyle = color
  c.env.ctx.fillRect(x, y, w, c.L.s(1))
}

/** Language colours can be near-black; lift them so they read on the black video background. */
function legible(color: string): string {
  try {
    return relativeLuminance(color) < 0.06 ? mixColors(color, '#ffffff', 0.45) : color
  } catch {
    return gray[3]
  }
}

function siteHost(): string {
  try {
    const u = new URL(brandConfig.siteUrl)
    return `${u.host}${u.pathname}`.replace(/\/$/, '')
  } catch {
    return brandConfig.siteUrl
  }
}

function bandColor(hour: number): string {
  if (hour >= 22 || hour < 5) return NIGHT
  if (hour < 9) return EARLY
  return HI
}

/** Contribution totals per heatmap week column. */
function weekly(days: readonly DayCount[]): number[] {
  const grid = computeHeatmapGrid(days)
  const out = new Array<number>(grid.weeks).fill(0)
  for (const cell of grid.cells) out[cell.week] = (out[cell.week] ?? 0) + cell.count
  return out
}

function addDays(iso: string, n: number): string {
  const t = Date.parse(`${iso}T00:00:00Z`)
  return Number.isFinite(t) ? new Date(t + n * 86_400_000).toISOString().slice(0, 10) : iso
}

/* ------------------------------------------------------------------ charts */

interface HeatInfo {
  rectOfDate: (date: string) => Rect | undefined
  cell: number
}

/**
 * The year's contribution heatmap inside `rect`. On tall frames a 53-week strip is tiny, so it is split into two
 * stacked half-years that share one cell size.
 */
function yearHeatmap(c: SceneCtx, rect: Rect, p: number, opts: { split?: boolean; highlight?: { date: string; progress: number } } = {}): HeatInfo {
  const days = c.stats.calendar.days
  const base = { gap: 0.22, radius: 0.2, monthLabels: true, seed: c.seed, progress: p, highlight: opts.highlight ? { ...opts.highlight, color: HI } : undefined }
  const grid = computeHeatmapGrid(days)
  const split = (opts.split ?? c.L.tall) && grid.weeks >= 20
  if (!split) {
    const r = drawHeatmap(c.env, days, rect, base)
    return { rectOfDate: r.rectOfDate, cell: r.cell }
  }
  const half = Math.ceil(grid.weeks / 2)
  const cut = grid.cells.find((cell) => cell.week >= half)?.index ?? days.length
  const parts = [days.slice(0, cut), days.slice(cut)]
  const cols = [half, grid.weeks - half]
  const g = base.gap
  const gapY = c.L.s(24)
  const units = 7 + 6 * g + 1.7
  const cell = Math.max(0, Math.min(rect.w / (half + g * (half - 1)), (rect.h - gapY) / 2 / units))
  const partH = cell * units
  const w0 = half * cell + (half - 1) * g * cell
  const x = rect.x + (rect.w - w0) / 2
  const y0 = rect.y + (rect.h - partH * 2 - gapY) / 2
  const results = parts.map((part, i) => {
    const n = cols[i] ?? 1
    const r: Rect = { x, y: y0 + i * (partH + gapY), w: n * cell + (n - 1) * g * cell + 0.5, h: partH + 0.5 }
    const pp = i === 0 ? clamp(p / 0.55) : clamp((p - 0.45) / 0.55)
    return drawHeatmap(c.env, part, r, { ...base, align: 'start', progress: pp })
  })
  return { rectOfDate: (date) => results[0]?.rectOfDate(date) ?? results[1]?.rectOfDate(date), cell }
}

/** Track + fill bar. */
function hbar(c: SceneCtx, rect: Rect, frac: number, p: number, color: string): void {
  const { ctx, theme } = c.env
  fillRoundRect(ctx, rect, rect.h / 2, withAlpha(theme.text, 0.08))
  const w = rect.w * clamp(frac) * clamp(p)
  if (w > 0.5) fillRoundRect(ctx, { ...rect, w: Math.max(rect.h, w) }, rect.h / 2, color)
}

/** Vertical bars with a baseline rule and labels under each column, rising in a left-to-right wave. */
function columns(c: SceneCtx, values: readonly number[], rect: Rect, o: { p: number; color: (i: number) => string; label: (i: number, short: boolean) => string; labelSize?: number; alpha?: (i: number) => number }): void {
  const { L, env } = c
  const { ctx } = env
  const n = values.length
  if (n === 0) return
  const labelSize = o.labelSize ?? 20
  const labelH = L.s(labelSize * 1.7)
  const plot = { x: rect.x, y: rect.y, w: rect.w, h: Math.max(0, rect.h - labelH) }
  const max = Math.max(1, ...values)
  const pitch = plot.w / n
  const bw = pitch * 0.68
  const short = pitch <= L.s(56)
  rule(c, plot.x, plot.y + plot.h, plot.w)
  values.forEach((v, i) => {
    const k = easeOutCubic(spreadProgress(i, n, o.p, 0.55))
    const x = plot.x + i * pitch + (pitch - bw) / 2
    const h = Math.max(L.s(3), (Math.max(0, v) / max) * plot.h) * k
    ctx.save()
    ctx.globalAlpha *= o.alpha ? o.alpha(i) : 1
    if (h > 0.5) fillRoundRect(ctx, { x, y: plot.y + plot.h - h, w: bw, h }, [Math.min(bw * 0.22, h), Math.min(bw * 0.22, h), 0, 0], o.color(i))
    ctx.restore()
    txt(c, o.label(i, short), x + bw / 2, plot.y + plot.h + L.s(10), labelSize, { muted: true, align: 'center', alpha: clamp(o.p * 3), maxWidth: pitch })
  })
}

/** 24 hourly bars coloured by time of day, with the peak hour called out. */
function hourHistogram(c: SceneCtx, hourly: readonly number[], rect: Rect, p: number, o: { legend?: boolean; labels?: boolean } = {}): void {
  const { L, env } = c
  const { ctx } = env
  const values = Array.from({ length: 24 }, (_, h) => Math.max(0, hourly[h] ?? 0))
  const max = Math.max(...values)
  const labels = o.labels ?? true
  const top = labels ? L.s(40) : 0
  const axis = labels ? L.s(36) : 0
  const legendH = o.legend ? L.s(44) : 0
  const plot = { x: rect.x, y: rect.y + top, w: rect.w, h: Math.max(0, rect.h - top - axis - legendH) }
  const pitch = plot.w / 24
  const bw = pitch * 0.7
  const peak = max > 0 ? values.indexOf(max) : -1
  rule(c, plot.x, plot.y + plot.h, plot.w)
  values.forEach((v, h) => {
    const k = easeOutCubic(spreadProgress(h, 24, p, 0.6))
    const bh = Math.max(L.s(3), max > 0 ? (v / max) * plot.h : 0) * k
    const x = plot.x + h * pitch + (pitch - bw) / 2
    ctx.save()
    ctx.globalAlpha *= h === peak ? 1 : 0.55
    if (bh > 0.5) fillRoundRect(ctx, { x, y: plot.y + plot.h - bh, w: bw, h: bh }, [Math.min(bw * 0.3, bh), Math.min(bw * 0.3, bh), 0, 0], bandColor(h))
    ctx.restore()
  })
  if (!labels) return
  ;[0, 6, 12, 18].forEach((h) => {
    txt(c, ['12a', '6a', '12p', '6p'][h / 6] ?? '', plot.x + h * pitch + pitch / 2, plot.y + plot.h + L.s(10), 18, { muted: true, align: 'center', alpha: clamp(p * 3) })
  })
  if (peak >= 0) {
    const a = clamp((p - 0.75) / 0.25)
    const x = plot.x + peak * pitch + pitch / 2
    const y = plot.y + plot.h - (values[peak] ?? 0) / max * plot.h
    txt(c, hourLabel(peak), x, y - L.s(10), 22, { weight: 700, align: 'center', baseline: 'bottom', color: bandColor(peak), alpha: a })
  }
  if (o.legend) {
    drawLegend(env, [{ label: 'Night', color: NIGHT }, { label: 'Early', color: EARLY }, { label: 'Day', color: HI }], plot.x, plot.y + plot.h + axis + L.s(8), { size: L.s(18), direction: 'row', gap: L.s(24), progress: clamp((p - 0.5) * 2) })
  }
}

/** Progress ring in green with the percentage in the middle. */
function ring(c: SceneCtx, value: number, cx: number, cy: number, r: number, p: number): void {
  drawProgressRing(c.env, clamp(value), cx, cy, r, { progress: p, color: HI, glow: false, thickness: r * 0.14 })
  drawBigNumber(c.env, clamp(value) * 100, cx, cy, { size: r * 0.5, align: 'center', baseline: 'middle', progress: p, format: (n) => `${Math.round(n)}%`, maxWidth: r * 1.4, weight: 700 })
}

interface TileOptions {
  size?: number
  frac?: number
  color?: string
  /** Show this text instead of a counting number. */
  text?: string
  format?: (n: number) => string
}

/** A rule, a counting number, a caption, and an optional mini bar. Needs about s(120) of height. */
function tile(c: SceneCtx, r: Rect, at: number, value: number, label: string, o: TileOptions = {}): void {
  const { L, env } = c
  reveal(c, at, () => {
    rule(c, r.x, r.y, r.w)
    const size = L.s(o.size ?? 56)
    const base = r.y + L.s(18) + size * 0.72
    if (o.text !== undefined) {
      drawText(env, o.text, r.x, base, { size: size * 0.8, weight: 700, color: env.theme.text }, { maxWidth: r.w, minSize: size * 0.4 })
    } else {
      drawBigNumber(env, value, r.x, base, { size, weight: 700, progress: progress(c.lt, at, at + 0.8), format: o.format ?? fmt, maxWidth: r.w })
    }
    txt(c, label, r.x, base + L.s(14), 22, { muted: true, weight: 400, maxWidth: r.w })
    if (o.frac !== undefined) hbar(c, { x: r.x, y: base + L.s(50), w: r.w, h: L.s(4) }, o.frac, ease(c, at + 0.15, 0.8), o.color ?? HI)
  })
}

/** Label, right-aligned value, and a bar underneath. */
function barRow(c: SceneCtx, x: number, y: number, w: number, at: number, label: string, value: string, frac: number, color: string, o: { size?: number; swatch?: string; muted?: string } = {}): void {
  const { L, env } = c
  reveal(c, at, () => {
    const size = o.size ?? 28
    let lx = x
    if (o.swatch) {
      fillRoundRect(env.ctx, { x, y: y + L.s(size * 0.2), w: L.s(size * 0.6), h: L.s(size * 0.6) }, L.s(4), o.swatch)
      lx += L.s(size * 0.6 + 14)
    }
    const valueW = txt(c, value, x + w, y, size - 2, { muted: true, align: 'right', weight: 500 }).width
    const nameW = txt(c, label, lx, y, size, { weight: 600, maxWidth: Math.max(L.s(60), x + w - lx - valueW - L.s(24)) }).width
    if (o.muted) txt(c, o.muted, lx + nameW + L.s(12), y + L.s(size * 0.14), size - 6, { muted: true, weight: 400, maxWidth: Math.max(0, x + w - lx - nameW - valueW - L.s(48)) })
    hbar(c, { x, y: y + L.s(size * 1.5), w, h: L.s(10) }, frac, ease(c, at + 0.1, 0.7), color)
  })
}

/* ------------------------------------------------------------------ scenes */

function intro(c: SceneCtx): void {
  const { L, env, stats } = c
  const b = area(L)
  const wide = L.orientation === 'landscape'
  const square = L.orientation === 'square'
  reveal(c, 0.2, () => {
    PALETTE.forEach((color, i) => {
      env.ctx.fillStyle = color
      env.ctx.fillRect(b.x + i * L.s(36), b.y, L.s(24), L.s(5))
    })
  }, 0)

  if (wide) {
    const r = L.s(140)
    const cx = b.x + b.w - L.s(170)
    const cy = b.y + L.s(250)
    pop(c, 0.5, cx, cy, () => drawAvatar(env, c.assets.avatar, cx, cy, r, { monogram: stats.username, ring: true, ringColor: HI }))
    reveal(c, 0.7, () => txt(c, `@${stats.username}`, cx, cy + r + L.s(28), 34, { align: 'center', maxWidth: L.s(420) }))
  } else {
    const r = L.s(44)
    const cx = b.x + r
    const cy = b.y + L.s(78)
    pop(c, 0.5, cx, cy, () => drawAvatar(env, c.assets.avatar, cx, cy, r, { monogram: stats.username, ring: true, ringColor: HI }))
    reveal(c, 0.6, () => txt(c, `@${stats.username}`, cx + r + L.s(20), cy, 32, { baseline: 'middle', maxWidth: b.w - r * 2 - L.s(20) }))
  }

  const yearTop = b.y + L.s(square ? 130 : 150)
  const yearSize = wide ? 200 : L.tall ? 230 : 170
  const t = progress(c.lt, 1.1, 1.45)
  if (t > 0) {
    const k = lerp(1.25, 1, easeOutCubic(t))
    const { ctx } = env
    ctx.save()
    ctx.globalAlpha *= clamp(t * 2.5)
    ctx.translate(b.x, yearTop)
    ctx.scale(k, k)
    txt(c, String(stats.year), 0, 0, yearSize, { weight: 800, maxWidth: wide ? b.w * 0.6 : b.w })
    ctx.restore()
  }
  const wrappedTop = yearTop + L.s(yearSize * 0.95)
  const wrappedSize = wide ? 80 : L.tall ? 96 : 72
  reveal(c, 1.25, () => txt(c, 'Flashback', b.x, wrappedTop, wrappedSize, { weight: 500, color: env.theme.textMuted }))
  if (stats.isPartialYear) {
    reveal(c, 1.4, () => txt(c, `Through ${formatLongDate(stats.through)}`, b.x, wrappedTop + L.s(wrappedSize * 1.15 + 16), 26, { muted: true, weight: 400 }))
  }

  const heatH = L.s(wide ? 250 : L.tall ? 500 : 210)
  yearHeatmap(c, { x: b.x, y: b.y + b.h - heatH, w: b.w, h: heatH }, progress(c.lt, 1.5, 3.0))
}

function totals(c: SceneCtx): void {
  const { L, env, stats } = c
  const t = stats.totals
  const body = heading(c, 'totals', `Your ${stats.year} in contributions`)
  const wide = L.orientation === 'landscape'
  const square = L.orientation === 'square'
  const heroSize = L.s(square ? 120 : 150)
  const heroW = wide ? body.w * 0.46 : square ? body.w * 0.42 : body.w

  const base = body.y + heroSize * 0.72 + L.s(8)
  const hero = drawBigNumber(env, t.contributions.value, body.x, base, { size: heroSize, progress: progress(c.lt, 0.45, 1.9), format: fmt, maxWidth: heroW, alpha: ease(c, 0.3, 0.3) })
  // Clear the comma's descender before the label.
  const labelY = base + heroSize * 0.22
  reveal(c, 0.6, () => txt(c, 'contributions', body.x, labelY, square ? 26 : 30, { muted: true }))
  const lineY = labelY + L.s(square ? 44 : 52)
  const lineP = ease(c, 2.0, 0.5)
  if (lineP > 0) {
    env.ctx.fillStyle = HI
    env.ctx.fillRect(body.x, lineY, hero.rect.w * lineP, L.s(4))
  }

  const weeks = weekly(stats.calendar.days)
  const chartTop = lineY + L.s(40) - body.y
  const chart: Rect = wide
    ? { x: body.x, y: body.y + chartTop, w: heroW, h: body.h - chartTop - L.s(44) }
    : square
      ? { x: body.x + body.w * 0.48, y: body.y, w: body.w * 0.52, h: L.s(220) }
      : { x: body.x, y: body.y + chartTop, w: body.w, h: L.s(260) }
  if (weeks.length > 1) {
    reveal(c, 0.3, () => {
      rule(c, chart.x, chart.y + chart.h, chart.w)
      const pts = drawArea(env, weeks, { x: chart.x, y: chart.y + L.s(36), w: chart.w, h: chart.h - L.s(36) }, { progress: progress(c.lt, 0.45, 2.0), color: HI, dots: 'none', lineWidth: L.s(3) })
      const peak = weeks.indexOf(Math.max(...weeks))
      const pt = pts[peak]
      const a = ease(c, 2.0, 0.4)
      if (pt && a > 0) {
        const { ctx } = env
        ctx.save()
        ctx.globalAlpha *= a
        ctx.beginPath()
        ctx.arc(pt.x, pt.y, L.s(7), 0, Math.PI * 2)
        ctx.fillStyle = '#ffffff'
        ctx.fill()
        ctx.lineWidth = L.s(3)
        ctx.strokeStyle = HI
        ctx.stroke()
        ctx.restore()
        const align: Align = pt.x > chart.x + chart.w * 0.75 ? 'right' : pt.x < chart.x + chart.w * 0.25 ? 'left' : 'center'
        txt(c, `Best week · ${fmt(weeks[peak] ?? 0)}`, pt.x, pt.y - L.s(16), 20, { weight: 600, align, baseline: 'bottom', alpha: a })
      }
    }, 0)
  }

  const values = [t.commits.value, t.pullRequests.value, t.issuesOpened.value, t.reviews.value, t.commentedThreads.value]
  const max = Math.max(1, ...values)
  const days = Math.max(1, stats.calendar.days.length)
  const items: [number, string, number][] = [
    [t.commits.value, 'commits', t.commits.value / max],
    [t.pullRequests.value, 'pull requests', t.pullRequests.value / max],
    [t.issuesOpened.value, 'issues opened', t.issuesOpened.value / max],
    [t.reviews.value, 'reviews', t.reviews.value / max],
    [t.commentedThreads.value, commentedThreadsLabel(), t.commentedThreads.value / max],
    [stats.calendar.activeDays, 'active days', stats.calendar.activeDays / days],
  ]
  const tilesRect: Rect = wide
    ? { x: body.x + heroW + L.s(60), y: body.y + L.s(10), w: body.w - heroW - L.s(60), h: body.h - L.s(54) }
    : square
      ? { x: body.x, y: body.y + L.s(260), w: body.w, h: body.h - L.s(260) - L.s(40) }
      : { x: body.x, y: body.y + L.s(540), w: body.w, h: body.h - L.s(540) - L.s(50) }
  const cells = wide || !square ? L.grid(2, 3, L.s(28), tilesRect) : L.grid(3, 2, L.s(24), tilesRect)
  items.forEach(([value, label, frac], i) => {
    const r = cells[i]
    if (r) tile(c, r, 2.4 + i * 0.2, value, label, { frac, size: square ? 48 : 56, color: i === 5 ? HI : withAlpha(env.theme.text, 0.6) })
  })
  const sampled = [t.commits, t.pullRequests, t.issuesOpened, t.reviews, t.commentedThreads].some((s) => s.provenance === 'sampled' || s.provenance === 'estimated')
  note(c, body, sampled ? '≈ estimated from sampled activity' : '', 3.6)
  footer(c)
}

function busiest(c: SceneCtx): void {
  const { L, env, stats } = c
  const cal = stats.calendar
  const body = heading(c, 'busiest', 'When you were busiest')
  const wide = L.orientation === 'landscape'
  const square = L.orientation === 'square'
  const heatH = L.s(wide ? 250 : L.tall ? 520 : 190)
  const day = cal.busiestDay
  yearHeatmap(c, { x: body.x, y: body.y, w: body.w, h: heatH }, progress(c.lt, 0.2, 1.5), day ? { highlight: { date: day.date, progress: ease(c, 1.6, 0.5) } } : {})

  const top = body.y + heatH + L.s(40)
  const leftW = wide ? body.w * 0.4 : square ? body.w * 0.44 : body.w
  if (!day) {
    reveal(c, 1.6, () => {
      txt(c, 'A quiet year.', body.x, top, 72, { weight: 700, maxWidth: body.w })
      txt(c, 'Every great story has a slow chapter.', body.x, top + L.s(96), 30, { muted: true, maxWidth: body.w })
    })
    footer(c)
    return
  }
  const size = L.s(square ? 90 : 110)
  const base = top + size * 0.72
  drawBigNumber(env, day.count, body.x, base, { size, progress: progress(c.lt, 1.6, 2.4), format: fmt, maxWidth: leftW, alpha: ease(c, 1.6, 0.3), color: HI })
  reveal(c, 1.75, () => {
    txt(c, 'contributions on', body.x, base + L.s(16), 26, { muted: true })
    txt(c, formatWeekdayDate(day.date), body.x, base + L.s(52), square ? 30 : 34, { weight: 600, maxWidth: leftW })
  })

  const cols: Rect = wide
    ? { x: body.x + body.w * 0.46, y: top, w: body.w * 0.54, h: body.y + body.h - top - L.s(48) }
    : square
      ? { x: body.x + body.w * 0.5, y: top, w: body.w * 0.5, h: body.y + body.h - top - L.s(48) }
      : { x: body.x, y: top + L.s(230), w: body.w, h: body.y + body.h - top - L.s(230) - L.s(110) }
  const month = cal.busiestMonth?.month ?? -1
  if (cal.byMonth.some((v) => v > 0)) {
    reveal(c, 2.8, () => txt(c, month >= 0 ? `Busiest month: ${monthName(month)}` : 'By month', cols.x, cols.y, 22, { muted: true, maxWidth: cols.w }), 6)
    columns(c, cal.byMonth, { x: cols.x, y: cols.y + L.s(40), w: cols.w, h: cols.h - L.s(40) }, {
      p: progress(c.lt, 1.9, 2.9),
      color: (i) => (i === month ? HI : withAlpha(env.theme.text, 0.28)),
      label: (i, short) => (short ? monthName(i, true).slice(0, 1) : monthName(i, true)),
      labelSize: square ? 16 : 18,
    })
  }
  const wd = cal.busiestWeekday
  if (wd) reveal(c, 3.0, () => txt(c, `${weekdayName(wd.weekday)}s were your power day`, body.x, body.y + body.h - L.s(30), 26, { weight: 500, baseline: 'bottom', maxWidth: wide ? leftW : body.w }), 8)
  footer(c)
}

interface RhythmData {
  id: SceneId
  heading: string
  hourly: number[]
  byWeekday: number[]
  title: string
  line: string
  weekend: number
  weekendLabel: string
  note: string
  ringAt: number
}

function rhythmScene(c: SceneCtx, d: RhythmData): void {
  const { L, env } = c
  const body = heading(c, d.id, d.heading)
  const wide = L.orientation === 'landscape'
  const square = L.orientation === 'square'
  const chart: Rect = wide
    ? { x: body.x, y: body.y, w: body.w * 0.58, h: body.h - L.s(10) }
    : { x: body.x, y: body.y, w: body.w, h: L.s(square ? 300 : 460) }
  const p = progress(c.lt, 0.3, 1.5)
  if (d.hourly.some((v) => v > 0)) {
    hourHistogram(c, d.hourly, chart, p, { legend: true })
  } else {
    const peak = d.byWeekday.indexOf(Math.max(...d.byWeekday))
    columns(c, d.byWeekday, { x: chart.x, y: chart.y + L.s(20), w: chart.w, h: chart.h - L.s(20) }, {
      p,
      color: (i) => (i === peak ? HI : withAlpha(env.theme.text, 0.28)),
      label: (i) => weekdayName(i, true),
    })
  }

  const col: Rect = wide
    ? { x: chart.x + chart.w + L.s(70), y: body.y + L.s(10), w: body.w - chart.w - L.s(70), h: body.h }
    : { x: body.x, y: chart.y + chart.h + L.s(square ? 30 : 50), w: body.w, h: body.y + body.h - chart.y - chart.h }
  const titleSize = square ? 56 : 72
  reveal(c, 1.7, () => txt(c, d.title, col.x, col.y, titleSize, { weight: 700, maxWidth: col.w }))
  const lineTop = col.y + L.s(titleSize * 1.3)
  const lineH = L.s(square ? 70 : 110)
  reveal(c, 1.85, () => block(c, d.line, { x: col.x, y: lineTop, w: col.w, h: lineH }, square ? 24 : 28, { muted: true }))

  const r = L.s(wide ? 90 : square ? 64 : 100)
  const cx = col.x + r
  const cy = lineTop + lineH + L.s(square ? 20 : 40) + r
  pop(c, d.ringAt, cx, cy, () => ring(c, d.weekend, cx, cy, r, progress(c.lt, d.ringAt, d.ringAt + 0.8)))
  const lx = cx + r + L.s(28)
  reveal(c, d.ringAt + 0.15, () => {
    block(c, d.weekendLabel, { x: lx, y: cy - L.s(44), w: col.x + col.w - lx, h: L.s(64) }, 24, { maxLines: 2 })
    if (d.note) txt(c, d.note, lx, cy + L.s(28), 20, { muted: true, weight: 400, maxWidth: col.x + col.w - lx })
  })
  footer(c)
}

function rhythmTitle(kind: string): string {
  return kind === 'night-owl' ? 'Night owl' : kind === 'early-bird' ? 'Early bird' : kind === 'daytime' ? 'Daytime coder' : 'Still finding your rhythm'
}

function rhythm(c: SceneCtx): void {
  const { stats } = c
  rhythmScene(c, {
    id: 'rhythm',
    heading: 'Your rhythm',
    hourly: stats.timing.hourly,
    byWeekday: stats.calendar.byWeekday,
    title: rhythmTitle(stats.timing.chronotype),
    line: chronotypeLine(stats),
    weekend: stats.calendar.weekendShare,
    weekendLabel: 'of your work happened on weekends',
    note: stats.timing.sampleSize > 0 ? `Based on ${formatNumber(stats.timing.sampleSize)} timestamped contributions` : '',
    ringAt: 2.5,
  })
}

function copilotRhythm(c: SceneCtx): void {
  const usage = c.stats.localCopilot
  if (!usage) return
  const tone = chronotype(usage.hours)
  const peak = peakSlot(usage.hours)
  const line = tone.kind === 'night-owl'
    ? `${Math.round(tone.share * 100)}% of your prompts landed after 10 PM.`
    : tone.kind === 'early-bird'
      ? `${Math.round(tone.share * 100)}% of your prompts came before 9 AM.`
      : 'Most of your prompts land in the middle of the day.'
  rhythmScene(c, {
    id: 'copilotRhythm',
    heading: `Your ${usageBrand(usage)} rhythm`,
    hourly: hourTotals(usage.hours),
    byWeekday: weekdayTotals(usage.hours),
    title: rhythmTitle(tone.kind),
    line,
    weekend: weekendShare(usage.hours),
    weekendLabel: 'of your prompts landed on weekends',
    note: peak ? `Sweet spot: ${weekdayName(peak.weekday)}s around ${hourLabel(peak.hour)}` : '',
    ringAt: 2.4,
  })
}

function languages(c: SceneCtx): void {
  const { L, env, stats } = c
  const body = heading(c, 'languages', 'Your number one language')
  const wide = L.orientation === 'landscape'
  const square = L.orientation === 'square'
  const langs = stats.languages.slice(0, 5)
  const top = langs[0]
  if (!top) {
    reveal(c, 0.4, () => txt(c, 'No languages detected this year', body.x, body.y, 48, { weight: 600, maxWidth: body.w }))
    footer(c)
    return
  }
  const rest = Math.max(0, 1 - langs.reduce((s, l) => s + l.share, 0))
  const segments = [
    ...langs.map((l) => ({ label: l.name, value: l.share, color: legible(l.color) })),
    ...(rest > 0.01 ? [{ label: 'Other', value: rest, color: withAlpha(env.theme.text, 0.25) }] : []),
  ]
  drawStackedBar(env, segments, { x: body.x, y: body.y, w: body.w, h: L.s(28) }, { progress: progress(c.lt, 0.3, 1.3), radius: 0, gap: L.s(4) })

  const heroTop = body.y + L.s(square ? 64 : 80)
  const heroW = wide ? body.w * 0.45 : body.w
  const heroSize = square ? 80 : 96
  pop(c, 1.3, body.x + L.s(20), heroTop + L.s(heroSize / 2), () => {
    fillRoundRect(env.ctx, { x: body.x, y: heroTop + L.s(heroSize * 0.3), w: L.s(28), h: L.s(28) }, L.s(6), legible(top.color))
    txt(c, top.name, body.x + L.s(48), heroTop, heroSize, { weight: 700, maxWidth: heroW - L.s(48) })
  })
  reveal(c, 1.45, () => txt(c, `${formatPercent(top.share, 0)} of your code · ${top.repoCount} ${top.repoCount === 1 ? 'repo' : 'repos'}`, body.x, heroTop + L.s(heroSize * 1.25), square ? 24 : 28, { muted: true, maxWidth: heroW }))

  const rows: Rect = wide
    ? { x: body.x + body.w * 0.5, y: heroTop, w: body.w * 0.5, h: 0 }
    : { x: body.x, y: heroTop + L.s(square ? 160 : 220), w: body.w, h: 0 }
  const pitch = L.s(square ? 80 : wide ? 90 : 110)
  langs.forEach((l, i) => {
    barRow(c, rows.x, rows.y + i * pitch, rows.w, 1.5 + i * 0.2, l.name, formatPercent(l.share, 0), l.share / top.share, legible(l.color), { size: square ? 24 : 28, swatch: legible(l.color) })
  })
  footer(c)
}

function collaboratorCircle(c: SceneCtx, login: string, i: number, cx: number, cy: number, r: number): void {
  const { ctx } = c.env
  const color = PALETTE[i % PALETTE.length] ?? HI
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.fillStyle = withAlpha(color, 0.2)
  ctx.fill()
  ctx.lineWidth = c.L.s(2)
  ctx.strokeStyle = color
  ctx.stroke()
  drawText(c.env, (login[0] ?? '?').toUpperCase(), cx, cy, { size: r * 0.9, weight: 700, color, align: 'center', baseline: 'middle' })
}

function repos(c: SceneCtx): void {
  const { L, env, stats } = c
  const body = heading(c, 'repos', 'Where you shipped')
  const wide = L.orientation === 'landscape'
  const square = L.orientation === 'square'
  const list = stats.topRepos.slice(0, square ? 3 : 4)
  const max = Math.max(1, ...list.map((r) => r.activity))
  const rowsW = wide ? body.w * 0.6 : body.w
  const pitch = L.s(square ? 130 : 150)
  list.forEach((repo, i) => {
    const y = body.y + i * pitch
    reveal(c, 0.6 + i * 0.4, () => {
      const [owner, name] = repo.fullName.includes('/') ? repo.fullName.split('/', 2) : ['', repo.fullName]
      const countW = txt(c, `${fmt(repo.activity)} contributions`, body.x + rowsW, y + L.s(4), 24, { muted: true, align: 'right' }).width
      const ownerW = owner ? txt(c, `${owner}/`, body.x, y, 34, { muted: true, weight: 400, maxWidth: rowsW * 0.4 }).width : 0
      txt(c, name ?? repo.fullName, body.x + ownerW, y, 34, { weight: 700, maxWidth: Math.max(L.s(80), rowsW - ownerW - countW - L.s(24)) })
      hbar(c, { x: body.x, y: y + L.s(54), w: rowsW, h: L.s(10) }, repo.activity / max, ease(c, 0.7 + i * 0.4, 0.7), i === 0 ? HI : withAlpha(env.theme.text, 0.35))
      let mx = body.x
      if (repo.language) {
        const lang = stats.languages.find((l) => l.name === repo.language)
        env.ctx.beginPath()
        env.ctx.arc(mx + L.s(8), y + L.s(92), L.s(7), 0, Math.PI * 2)
        env.ctx.fillStyle = legible(lang?.color ?? gray[3])
        env.ctx.fill()
        mx += L.s(24)
        mx += txt(c, repo.language, mx, y + L.s(80), 22, { muted: true, weight: 400 }).width + L.s(24)
      }
      if (repo.stars > 0) txt(c, `★ ${fmtCompact(repo.stars)}`, mx, y + L.s(80), 22, { muted: true, weight: 400 })
    })
  })

  const oss = stats.prs.ossPullRequests.value
  const ossRect: Rect = wide
    ? { x: body.x + rowsW + L.s(80), y: body.y, w: body.w - rowsW - L.s(80), h: 0 }
    : square
      ? { x: body.x, y: body.y + list.length * pitch + L.s(20), w: body.w * 0.45, h: 0 }
      : { x: body.x, y: body.y + list.length * pitch + L.s(40), w: body.w, h: 0 }
  const ossSize = L.s(wide ? 96 : square ? 64 : 80)
  reveal(c, 2.4, () => {
    if (oss > 0) {
      const base = ossRect.y + ossSize * 0.72
      drawBigNumber(env, oss, ossRect.x, base, { size: ossSize, progress: progress(c.lt, 2.4, 3.0), format: fmt, maxWidth: ossRect.w, color: HI })
      txt(c, `open source PRs · ${fmt(stats.prs.ossRepos.value)} ${stats.prs.ossRepos.value === 1 ? 'repo' : 'repos'}`, ossRect.x, base + L.s(16), square ? 22 : 26, { muted: true, maxWidth: ossRect.w })
    } else {
      txt(c, 'Your repos, your rules.', ossRect.x, ossRect.y, square ? 30 : 40, { weight: 600, maxWidth: ossRect.w })
    }
  })

  const people = stats.collaborators.slice(0, wide ? 4 : 5)
  if (people.length) {
    if (wide) {
      const y0 = body.y + L.s(250)
      reveal(c, 2.5, () => txt(c, 'Top collaborators', ossRect.x, y0, 24, { muted: true }), 8)
      people.forEach((p, i) => {
        const cy = y0 + L.s(80) + i * L.s(72)
        const cx = ossRect.x + L.s(24)
        pop(c, 2.5 + i * 0.12, cx, cy, () => {
          collaboratorCircle(c, p.login, i, cx, cy, L.s(24))
          txt(c, p.login, cx + L.s(40), cy, 28, { baseline: 'middle', maxWidth: ossRect.w - L.s(70) })
        })
      })
    } else {
      const x0 = square ? body.x + body.w * 0.5 : body.x
      const w = square ? body.w * 0.5 : body.w
      const y0 = square ? ossRect.y : ossRect.y + L.s(160)
      const r = L.s(square ? 30 : 40)
      const pitchX = w / 5
      reveal(c, 2.5, () => txt(c, 'Top collaborators', x0, y0, square ? 20 : 24, { muted: true }), 8)
      people.forEach((p, i) => {
        const cx = x0 + pitchX * i + pitchX / 2
        const cy = y0 + L.s(square ? 40 : 50) + r
        pop(c, 2.5 + i * 0.12, cx, cy, () => {
          collaboratorCircle(c, p.login, i, cx, cy, r)
          txt(c, p.login, cx, cy + r + L.s(10), square ? 16 : 20, { muted: true, align: 'center', maxWidth: pitchX - L.s(8) })
        })
      })
    }
  }
  if (!list.length) reveal(c, 0.6, () => txt(c, 'No public repos this year', body.x, body.y, 40, { weight: 600 }))
  footer(c)
}

function streak(c: SceneCtx): void {
  const { L, env, stats } = c
  const body = heading(c, 'streak', 'Longest streak')
  const wide = L.orientation === 'landscape'
  const square = L.orientation === 'square'
  const s = stats.calendar.longestStreak
  const quiet = stats.calendar.quietestStretch
  const heatH = L.s(wide ? 290 : L.tall ? 520 : 200)
  const lit = s.start && s.days > 0 ? Math.round(s.days * easeInOutCubic(progress(c.lt, 0.4, 1.6))) : 0
  const { ctx } = env
  ctx.save()
  ctx.globalAlpha *= 0.35
  const heat = yearHeatmap(c, { x: body.x, y: body.y, w: body.w, h: heatH }, progress(c.lt, 0, 0.6))
  ctx.restore()
  if (s.start && lit > 0) {
    const radius = heat.cell * 0.2
    for (let i = 0; i < lit; i++) {
      const r = heat.rectOfDate(addDays(s.start, i))
      if (r) fillRoundRect(ctx, r, radius, HI)
    }
  }

  const top = body.y + heatH + L.s(square ? 40 : 50)
  const size = L.s(square ? 140 : 170)
  const base = top + size * 0.72
  const leftW = wide ? body.w * 0.5 : body.w
  drawBigNumber(env, s.days, body.x, base, { size, progress: progress(c.lt, 0.4, 1.6), unit: s.days === 1 ? 'day' : 'days', unitScale: 0.3, label: 'in a row', labelScale: 0.2, maxWidth: leftW, alpha: ease(c, 0.3, 0.3) })
  if (s.start && s.end) {
    reveal(c, 1.8, () => txt(c, `${formatLongDate(s.start ?? '')} – ${formatLongDate(s.end ?? '')}`, body.x, base + size * 0.2 * 1.3 + L.s(36), square ? 26 : 30, { weight: 600, maxWidth: leftW }))
  }

  const col: Rect = wide
    ? { x: body.x + body.w * 0.55, y: top + L.s(20), w: body.w * 0.45, h: 0 }
    : { x: body.x, y: base + size * 0.2 * 1.3 + L.s(square ? 90 : 110), w: body.w, h: 0 }
  const yoy = stats.yearOverYear
  if (yoy && yoy.deltaPct != null) {
    const up = yoy.deltaPct >= 0
    const color = up ? HI : env.theme.textMuted
    reveal(c, 2.5, () => {
      const h = L.s(28)
      const cx = col.x + L.s(14)
      const cy = col.y + L.s(22)
      ctx.beginPath()
      if (up) {
        ctx.moveTo(cx, cy - h / 2)
        ctx.lineTo(cx + h / 2, cy + h / 2)
        ctx.lineTo(cx - h / 2, cy + h / 2)
      } else {
        ctx.moveTo(cx - h / 2, cy - h / 2)
        ctx.lineTo(cx + h / 2, cy - h / 2)
        ctx.lineTo(cx, cy + h / 2)
      }
      ctx.closePath()
      ctx.fillStyle = color
      ctx.fill()
      txt(c, `${formatPercent(Math.abs(yoy.deltaPct ?? 0), 0)} ${up ? 'more' : 'fewer'} contributions than ${yoy.previousYear}`, col.x + L.s(44), cy, square ? 26 : 32, { weight: 600, baseline: 'middle', color: up ? HI : env.theme.text, maxWidth: col.w - L.s(44) })
    })
  }
  if (quiet.days > 0 && s.days > 0) {
    reveal(c, 2.7, () => block(c, `Quietest stretch: ${quiet.days} days. Even streaks need rest.`, { x: col.x, y: col.y + L.s(square ? 60 : 80), w: col.w, h: L.s(square ? 64 : 100) }, square ? 22 : 26, { muted: true, maxLines: 2 }))
  }
  footer(c)
}

function years(c: SceneCtx): void {
  const { L, env, stats } = c
  const body = heading(c, 'years', 'Your years on GitHub')
  const m = yearsModel(stats)
  if (!m) {
    footer(c)
    return
  }
  const wide = L.orientation === 'landscape'
  const square = L.orientation === 'square'
  const size = L.s(wide ? 96 : square ? 72 : 80)
  const base = body.y + size * 0.72
  const colW = wide ? body.w * 0.32 : body.w * 0.5
  const count = progress(c.lt, 0.3, 1.7)
  drawBigNumber(env, m.count, body.x, base, { size, progress: count, unit: 'years', unitScale: 0.34, maxWidth: colW - L.s(24), alpha: ease(c, 0.2, 0.3) })
  reveal(c, 0.4, () => txt(c, `on GitHub since ${m.firstYear}`, body.x, base + L.s(14), 22, { muted: true, maxWidth: colW - L.s(24) }))
  drawBigNumber(env, m.lifetime, body.x + colW, base, { size, progress: count, format: fmt, maxWidth: colW - L.s(24), alpha: ease(c, 0.3, 0.3) })
  reveal(c, 0.5, () => txt(c, 'lifetime contributions', body.x + colW, base + L.s(14), 22, { muted: true, maxWidth: colW - L.s(24) }))

  const peakLine = `Biggest year: ${m.peak.year} · ${fmt(m.peak.total)}`
  const delta = m.delta
  const deltaLine = delta ? `${stats.year}: ${delta.pct >= 0 ? '+' : '−'}${formatPercent(Math.abs(delta.pct), 0)} vs ${delta.previousYear}` : ''
  reveal(c, 2.4, () => {
    if (wide) {
      const x = body.x + colW * 2
      txt(c, 'Biggest year', x, body.y, 22, { muted: true })
      txt(c, `${m.peak.year} · ${fmt(m.peak.total)}`, x, body.y + L.s(32), 40, { weight: 700, maxWidth: body.w - colW * 2 })
      if (deltaLine) txt(c, deltaLine, x, body.y + L.s(88), 24, { weight: 600, color: (delta?.pct ?? 0) >= 0 ? HI : env.theme.textMuted, maxWidth: body.w - colW * 2 })
    } else {
      const y = body.y + L.s(square ? 116 : 150)
      const w = txt(c, peakLine, body.x, y, square ? 24 : 28, { weight: 600, maxWidth: body.w * 0.6 }).width
      if (deltaLine) txt(c, deltaLine, body.x + w + L.s(28), y, square ? 24 : 28, { weight: 600, color: (delta?.pct ?? 0) >= 0 ? HI : env.theme.textMuted, maxWidth: body.w - w - L.s(28) })
    }
  })
  const chartTop = body.y + L.s(wide ? 150 : square ? 190 : 260)
  drawYearsChart(env, m, { x: body.x, y: chartTop, w: body.w, h: body.y + body.h - chartTop }, {
    progress: progress(c.lt, 0.3, 1.7),
    callouts: progress(c.lt, 1.85, 2.4),
    labelSize: L.s(22),
    unit: L.s(1),
    highlight: HI,
  })
  footer(c)
}

interface Fact {
  value: string
  label: string
  sub: string
}

function prs(c: SceneCtx): void {
  const { L, env, stats } = c
  const body = heading(c, 'prs', 'Pull request facts')
  const wide = L.orientation === 'landscape'
  const square = L.orientation === 'square'
  const p = stats.prs
  const t = stats.totals
  const facts: Fact[] = []
  if (p.fastestMerge) facts.push({ value: formatDurationHours(p.fastestMerge.hours), label: 'Fastest merge', sub: `${p.fastestMerge.repo}#${p.fastestMerge.number}` })
  if (p.longestLived) facts.push({ value: formatDurationHours(p.longestLived.hours), label: 'Longest-lived PR', sub: `${p.longestLived.repo}#${p.longestLived.number}` })
  if (p.hottestThread) facts.push({ value: fmt(p.hottestThread.comments), label: 'comments in your hottest thread', sub: `${p.hottestThread.repo}#${p.hottestThread.number}` })
  if (stats.commitText.topWord) facts.push({ value: `“${stats.commitText.topWord}”`, label: 'Favourite commit word', sub: '' })
  else if (stats.commitText.emoji[0]) facts.push({ value: stats.commitText.emoji[0].emoji, label: 'Favourite commit emoji', sub: `${fmt(stats.commitText.emoji[0].count)} commits` })
  const shown = facts.slice(0, 4)
  const rate = t.mergeRate.value

  let grid: Rect = body
  if (rate != null) {
    const r = L.s(wide ? 200 : 140)
    const cx = body.x + r + L.s(wide ? 50 : 0)
    const cy = body.y + r + L.s(wide ? 20 : 10)
    pop(c, 0.3, cx, cy, () => ring(c, rate, cx, cy, r, progress(c.lt, 0.3, 1.6)), 0.4)
    reveal(c, 1.3, () => {
      if (L.tall) {
        const x = cx + r + L.s(40)
        txt(c, 'Merge rate', x, cy - L.s(70), 26, { muted: true })
        txt(c, `${fmt(t.pullRequestsMerged.value)} merged`, x, cy - L.s(30), 44, { weight: 700, maxWidth: body.x + body.w - x })
        txt(c, `of ${fmt(t.pullRequests.value)} pull requests`, x, cy + L.s(30), 24, { muted: true, maxWidth: body.x + body.w - x })
      } else {
        txt(c, 'merge rate', cx, cy + r + L.s(20), square ? 22 : 26, { muted: true, align: 'center' })
        txt(c, `${fmt(t.pullRequestsMerged.value)} of ${fmt(t.pullRequests.value)} merged`, cx, cy + r + L.s(square ? 52 : 60), square ? 22 : 28, { weight: 600, align: 'center', maxWidth: r * 2 + L.s(80) })
      }
    })
    grid = L.tall
      ? { x: body.x, y: body.y + L.s(340), w: body.w, h: body.h - L.s(340) - L.s(60) }
      : { x: cx + r + L.s(wide ? 90 : 40), y: body.y, w: body.x + body.w - (cx + r + L.s(wide ? 90 : 40)), h: body.h - L.s(50) }
  } else {
    grid = { x: body.x, y: body.y, w: body.w, h: body.h - L.s(50) }
  }
  const cells = square && rate != null ? L.rows(shown.length, L.s(16), grid) : L.grid(2, 2, L.s(24), grid)
  const valueSize = square ? 40 : 52
  shown.forEach((f, i) => {
    const r = cells[i]
    if (!r) return
    pop(c, 0.6 + i * 0.35, r.x + r.w / 2, r.y + r.h / 2, () => {
      fillRoundRect(env.ctx, r, L.s(16), env.theme.card)
      const pad = L.s(square ? 18 : 24)
      txt(c, f.value, r.x + pad, r.y + pad, valueSize, { weight: 700, maxWidth: r.w - pad * 2 })
      const ly = r.y + pad + L.s(valueSize * 1.2)
      txt(c, f.label, r.x + pad, ly, 22, { muted: true, maxWidth: r.w - pad * 2 })
      if (f.sub) txt(c, f.sub, r.x + pad, ly + L.s(32), 20, { muted: true, weight: 400, alpha: 0.8, maxWidth: r.w - pad * 2 })
    }, 0.45)
  })
  note(c, body, p.fastestMerge ? 'Merge times are measured from PR open to merge' : '', 2.2)
  footer(c)
}

function boost(c: SceneCtx): void {
  const { L, env, stats } = c
  const body = heading(c, 'boost', 'The exact numbers')
  const b = boostModel(stats)
  const wide = L.orientation === 'landscape'
  const square = L.orientation === 'square'
  const bb = area(L)
  pop(c, 0.35, bb.x, bb.y + L.s(56), () => {
    const w = txt(c, 'The exact numbers', 0, 0, 48, { alpha: 0 }).width
    const chip: Rect = { x: bb.x + w + L.s(24), y: bb.y + L.s(38), w: L.s(104), h: L.s(42) }
    strokeRoundRect(env.ctx, chip, chip.h / 2, HI, L.s(2))
    txt(c, 'Boost', chip.x + chip.w / 2, chip.y + chip.h / 2, 22, { weight: 700, color: HI, align: 'center', baseline: 'middle' })
  })
  if (!b) {
    footer(c)
    return
  }
  const gap = L.s(wide ? 80 : 48)
  const colW = L.tall ? body.w : (body.w - gap) / 2
  const narrow = colW < L.s(600)
  const count = (n: number): string => (narrow ? fmtCompact(n) : fmt(n))
  const blocks: { h: number; paint: (x: number, y: number, w: number) => void }[] = []

  if (b.lines) {
    const added = b.lines.added ?? 0
    const deleted = b.lines.deleted ?? 0
    blocks.push({ h: L.s(190), paint: (x, y, w) => {
      reveal(c, 0.4, () => txt(c, 'Lines of code', x, y, 22, { muted: true }), 6)
      const size = L.s(narrow ? 60 : 72)
      const base = y + L.s(36) + size * 0.72
      const half = w / 2
      drawBigNumber(env, added, x, base, { size, progress: progress(c.lt, 0.5, 1.6), format: (n) => `+${count(n)}`, color: HI, maxWidth: half - L.s(16), alpha: ease(c, 0.45, 0.3) })
      drawBigNumber(env, deleted, x + half, base, { size, progress: progress(c.lt, 0.5, 1.6), format: (n) => `−${count(n)}`, color: RED, maxWidth: half - L.s(16), alpha: ease(c, 0.45, 0.3) })
      reveal(c, 0.8, () => {
        txt(c, 'added', x, base + L.s(10), 20, { muted: true })
        txt(c, 'removed', x + half, base + L.s(10), 20, { muted: true })
      }, 6)
      drawStackedBar(env, [{ label: 'added', value: added, color: HI }, { label: 'removed', value: deleted, color: RED }], { x, y: base + L.s(48), w, h: L.s(14) }, { progress: progress(c.lt, 1.75, 2.3), gap: L.s(4) })
    } })
  }
  if (b.reviews) {
    const rv = b.reviews
    blocks.push({ h: L.s(200), paint: (x, y, w) => {
      reveal(c, 0.5, () => txt(c, 'Reviews', x, y, 22, { muted: true }), 6)
      const size = L.s(narrow ? 60 : 72)
      const base = y + L.s(36) + size * 0.72
      drawBigNumber(env, rv.total, x, base, { size, progress: progress(c.lt, 0.5, 1.6), format: count, unit: 'reviews', unitScale: 0.34, maxWidth: w, alpha: ease(c, 0.45, 0.3) })
      const segs = [
        { label: 'Approved', value: rv.approved ?? 0, color: HI },
        { label: 'Changes requested', value: rv.changesRequested ?? 0, color: ORANGE },
        { label: 'Commented', value: rv.commented ?? 0, color: gray[3] },
      ].filter((s) => s.value > 0)
      drawStackedBar(env, segs, { x, y: base + L.s(22), w, h: L.s(14) }, { progress: progress(c.lt, 1.75, 2.3), gap: L.s(4) })
      drawLegend(env, segs.map((s) => ({ label: s.label, color: s.color, value: count(s.value) })), x, base + L.s(52), { size: L.s(18), direction: 'row', maxWidth: w, gap: L.s(22), progress: progress(c.lt, 1.9, 2.5) })
    } })
  }
  const tiles: [number, string][] = []
  if (b.privateContributions !== null) tiles.push([b.privateContributions, 'private contributions'])
  if (b.reactions !== null) tiles.push([b.reactions, 'reactions received'])
  if (b.discussions) tiles.push(b.discussions.answered ? [b.discussions.answered, 'discussions answered'] : [b.discussions.started ?? 0, 'discussions started'])
  if (tiles.length) {
    const perRow = Math.min(tiles.length, square ? 2 : 3)
    const rowsN = Math.ceil(tiles.length / perRow)
    blocks.push({ h: L.s(130) * rowsN + L.s(20) * (rowsN - 1), paint: (x, y, w) => {
      const cells = L.grid(perRow, rowsN, L.s(20), { x, y, w, h: L.s(130) * rowsN + L.s(20) * (rowsN - 1) })
      tiles.forEach(([value, label], i) => {
        const r = cells[i]
        if (r) tile(c, r, 2.4 + i * 0.1, value, label, { size: narrow ? 44 : 52, format: count })
      })
    } })
  }
  const pr = b.pr
  if (pr) {
    blocks.push({ h: L.s(square ? 250 : 220), paint: (x, y, w) => {
      const h = L.s(square ? 250 : 220)
      pop(c, 2.55, x + w / 2, y + h / 2, () => {
        fillRoundRect(env.ctx, { x, y, w, h }, L.s(16), env.theme.card)
        const pad = L.s(24)
        txt(c, 'Biggest pull request', x + pad, y + pad, 20, { muted: true })
        const title = block(c, pr.title, { x: x + pad, y: y + pad + L.s(34), w: w - pad * 2, h: L.s(square ? 96 : 84) }, square ? 28 : 30, { weight: 700, maxLines: 2 })
        const by = title.rect.y + title.rect.h + L.s(10)
        if (pr.repo) txt(c, pr.repo, x + pad, by, 20, { muted: true, weight: 400, maxWidth: w - pad * 2 })
        const sy = y + h - pad - L.s(28)
        let sx = x + pad
        sx += txt(c, `+${count(pr.additions)}`, sx, sy, 26, { weight: 700, color: HI }).width + L.s(16)
        sx += txt(c, `−${count(pr.deletions)}`, sx, sy, 26, { weight: 700, color: RED }).width + L.s(16)
        txt(c, `${fmt(pr.changedFiles)} ${pr.changedFiles === 1 ? 'file' : 'files'}`, sx, sy, 24, { muted: true, maxWidth: x + w - pad - sx })
      }, 0.45)
    } })
  }

  const blockGap = L.s(32)
  if (L.tall) {
    let y = body.y
    for (const bl of blocks) {
      bl.paint(body.x, y, body.w)
      y += bl.h + blockGap
    }
  } else {
    const split = Math.min(blocks.length, Math.ceil(blocks.length / 2))
    const cols = [blocks.slice(0, split), blocks.slice(split)]
    cols.forEach((list, ci) => {
      let y = body.y
      for (const bl of list) {
        bl.paint(body.x + ci * (colW + gap), y, colW)
        y += bl.h + blockGap
      }
    })
  }
  footer(c)
}

function copilot(c: SceneCtx): void {
  const { L, stats } = c
  const body = heading(c, 'copilot', 'Your year with Copilot')
  const wide = L.orientation === 'landscape'
  const square = L.orientation === 'square'
  const cp = stats.copilot
  const usage = stats.localCopilot
  const high = usage ? localHighlights(usage) : null
  const leftW = wide ? body.w * 0.62 : square ? body.w * 0.62 : body.w
  reveal(c, 0.1, () => txt(c, cp.archetype.title, body.x, body.y, square ? 52 : 64, { weight: 700, maxWidth: leftW }))
  if (cp.archetype.tagline) reveal(c, 0.3, () => block(c, cp.archetype.tagline, { x: body.x, y: body.y + L.s(square ? 70 : 84), w: leftW, h: L.s(square ? 64 : 80) }, square ? 24 : 28, { muted: true, maxLines: 2 }))

  const tiles: [number, string, ((n: number) => string)?][] = high
    ? [
        [high.prompts, 'prompts'],
        [high.tokens, 'tokens', fmtCompact],
        [high.sessions, 'sessions'],
        cp.codingAgentPrs.value > 0 ? [cp.codingAgentPrs.value, 'agent PRs'] : [high.activeDays, `active days with ${usageBrand(usage)}`],
      ]
    : [
        [cp.codingAgentPrs.value, 'agent PRs'],
        [cp.reviewedByCopilot.value, 'PRs reviewed by Copilot'],
        [cp.coAuthoredCommits.value, 'co-authored commits'],
        cp.premium ? [cp.premium.totalRequests, 'premium requests'] : [cp.codingAgentPrsMerged.value, 'agent PRs merged'],
      ]
  const tilesRect: Rect = wide
    ? { x: body.x, y: body.y + L.s(190), w: leftW, h: L.s(320) }
    : square
      ? { x: body.x, y: body.y + L.s(160), w: leftW, h: L.s(300) }
      : { x: body.x, y: body.y + L.s(220), w: body.w, h: L.s(340) }
  const cells = L.grid(2, 2, L.s(28), tilesRect)
  const at = [0.9, 1.3, 1.6, 2.0]
  tiles.forEach(([value, label, format], i) => {
    const r = cells[i]
    if (r) tile(c, r, at[i] ?? 2, value, label, { size: square ? 48 : 56, format })
  })

  const side: Rect = wide || square
    ? { x: body.x + leftW + L.s(60), y: body.y + L.s(square ? 160 : 140), w: body.w - leftW - L.s(60), h: 0 }
    : { x: body.x, y: tilesRect.y + tilesRect.h + L.s(60), w: body.w, h: 0 }
  const agent = cp.codingAgentPrs.value
  if (agent > 0) {
    const r = L.s(square ? 90 : wide ? 130 : 100)
    const cx = L.tall ? side.x + r : side.x + side.w / 2
    const cy = side.y + r
    pop(c, 2.3, cx, cy, () => ring(c, cp.codingAgentPrsMerged.value / agent, cx, cy, r, progress(c.lt, 2.3, 3.0)))
    reveal(c, 2.45, () => {
      if (L.tall) txt(c, `of ${fmt(agent)} agent PRs merged`, cx + r + L.s(28), cy, 26, { baseline: 'middle', maxWidth: side.x + side.w - cx - r - L.s(28) })
      else txt(c, `of ${fmt(agent)} agent PRs merged`, cx, cy + r + L.s(20), 22, { muted: true, align: 'center', maxWidth: side.w })
    })
  } else if (high?.topModel) {
    const top = high.topModel
    reveal(c, 2.3, () => {
      txt(c, 'Top model', side.x, side.y, 22, { muted: true })
      txt(c, top.label, side.x, side.y + L.s(34), square ? 34 : 44, { weight: 700, maxWidth: side.w })
      hbar(c, { x: side.x, y: side.y + L.s(square ? 86 : 100), w: side.w, h: L.s(10) }, high.modelCalls > 0 ? top.requests / high.modelCalls : 1, ease(c, 2.4, 0.7), HI)
      txt(c, `${fmt(top.requests)} of ${fmt(high.modelCalls)} model calls`, side.x, side.y + L.s(square ? 108 : 124), 20, { muted: true, maxWidth: side.w })
    })
  }
  note(c, body, usage ? `From your own ${usageBrand(usage)} usage. It never left this device.` : 'Co-authored commits are detected from commit trailers', 3.0)
  footer(c)
}

function archetype(c: SceneCtx): void {
  const { L, env, stats } = c
  const a = stats.archetype
  const accent = accents[a.accent]?.soft ?? HI
  const body = heading(c, 'archetype', 'You are…', 0.3)
  const wide = L.orientation === 'landscape'
  const square = L.orientation === 'square'

  const titleW = wide ? body.w * 0.55 : body.w
  const size = wide ? 110 : L.tall ? 96 : 84
  const titleRect: Rect = { x: body.x, y: body.y + L.s(10), w: titleW, h: L.s(size * 2.4) }
  const t = progress(c.lt, 1.6, 1.95)
  let bottom = titleRect.y + L.s(size * 1.2)
  const measured = drawTextBlock(env, a.title, titleRect, { size: L.s(size), weight: 800, color: env.theme.text }, { maxLines: 2, lineHeight: 1.05, minSize: L.s(size * 0.6), dryRun: true })
  bottom = measured.rect.y + measured.rect.h
  if (t > 0) {
    const { ctx } = env
    const k = lerp(1.2, 1, easeOutCubic(t))
    ctx.save()
    ctx.globalAlpha *= clamp(t * 2.5)
    ctx.translate(titleRect.x, titleRect.y)
    ctx.scale(k, k)
    ctx.translate(-titleRect.x, -titleRect.y)
    drawTextBlock(env, a.title, titleRect, { size: L.s(size), weight: 800, color: env.theme.text }, { maxLines: 2, lineHeight: 1.05, minSize: L.s(size * 0.6) })
    ctx.restore()
  }
  const u = ease(c, 1.75, 0.6)
  if (u > 0) fillRoundRect(env.ctx, { x: body.x, y: bottom + L.s(20), w: Math.min(titleW, L.s(220)) * u, h: L.s(8) }, L.s(4), accent)
  reveal(c, 1.9, () => block(c, a.tagline, { x: body.x, y: bottom + L.s(56), w: titleW, h: L.s(square ? 80 : 120) }, square ? 26 : 32, { muted: true, maxLines: 3 }))

  const ev = a.evidence.slice(0, 3)
  const evRect: Rect = wide
    ? { x: body.x + body.w * 0.62, y: body.y + L.s(20), w: body.w * 0.38, h: 0 }
    : { x: body.x, y: bottom + L.s(square ? 150 : 200), w: body.w, h: 0 }
  const pitch = L.s(wide ? 150 : square ? 82 : 140)
  ev.forEach((line, i) => {
    const y = evRect.y + i * pitch
    reveal(c, 2.3 + i * 0.3, () => {
      rule(c, evRect.x, y, evRect.w, withAlpha(accent, 0.5))
      block(c, line, { x: evRect.x, y: y + L.s(16), w: evRect.w, h: pitch - L.s(28) }, square ? 22 : 28, { maxLines: square ? 2 : 3 })
    })
  })

  // The year that earned the title, week by week.
  const weeks = weekly(stats.calendar.days)
  const sparkTop = wide ? bottom + L.s(56) + L.s(150) : evRect.y + ev.length * pitch + L.s(24)
  const spark: Rect = { x: body.x, y: sparkTop, w: titleW, h: Math.min(L.s(260), body.y + body.h - sparkTop - L.s(30)) }
  if (weeks.length > 1 && spark.h >= L.s(140)) {
    reveal(c, 2.6, () => {
      txt(c, 'Your year, week by week', spark.x, spark.y, 20, { muted: true })
      rule(c, spark.x, spark.y + spark.h, spark.w)
      drawArea(env, weeks, { x: spark.x, y: spark.y + L.s(40), w: spark.w, h: spark.h - L.s(40) }, { progress: progress(c.lt, 2.6, 4.0), color: accent, dots: 'none', lineWidth: L.s(3) })
    }, 0)
  }
  footer(c)
}

function outro(c: SceneCtx): void {
  const { L, env, stats, kind } = c
  const b = area(L)
  const wide = L.orientation === 'landscape'
  const square = L.orientation === 'square'
  const r = L.s(square ? 50 : 60)
  const cx = b.x + r
  const cy = b.y + r
  pop(c, 0.4, cx, cy, () => drawAvatar(env, c.assets.avatar, cx, cy, r, { monogram: stats.username, ring: true, ringColor: HI }))
  reveal(c, 0.5, () => txt(c, `@${stats.username}`, cx + r + L.s(24), cy, 32, { baseline: 'middle', maxWidth: b.w - r * 2 - L.s(24) }))

  const titleTop = b.y + L.s(square ? 130 : wide ? 150 : 170)
  const titleSize = square ? 100 : 120
  reveal(c, 0.5, () => {
    const w = txt(c, String(stats.year), b.x, titleTop, titleSize, { weight: 800 }).width
    txt(c, 'Flashback', b.x + w + L.s(28), titleTop, titleSize, { weight: 500, color: env.theme.textMuted, maxWidth: b.w - w - L.s(28) })
  })

  const usage = kind === 'copilot' ? stats.localCopilot : undefined
  const high = usage ? localHighlights(usage) : null
  const items: [number, string, TileOptions][] = high && usage
    ? [
        [high.prompts, 'prompts', {}],
        [high.tokens, 'tokens', { format: fmtCompact }],
        [usage.models.filter((m) => m.requests > 0).length, 'models used', {}],
        [high.activeDays, 'active days', {}],
      ]
    : [
        [stats.totals.contributions.value, 'contributions', {}],
        [stats.totals.commits.value, 'commits', {}],
        [stats.calendar.longestStreak.days, 'best streak', { format: (n) => `${Math.round(n)}d` }],
        [0, 'top language', { text: stats.languages[0]?.name ?? '—' }],
      ]
  const tilesRect: Rect = wide
    ? { x: b.x, y: b.y + L.s(360), w: b.w, h: L.s(150) }
    : { x: b.x, y: b.y + L.s(square ? 300 : 360), w: b.w, h: L.s(square ? 300 : 340) }
  const cells = wide ? L.grid(4, 1, L.s(32), tilesRect) : L.grid(2, 2, L.s(28), tilesRect)
  items.forEach(([value, label, o], i) => {
    const r2 = cells[i]
    if (r2) tile(c, r2, 0.4 + i * 0.25, value, label, { size: square ? 52 : 60, ...o })
  })

  if (L.tall && !high) {
    const { ctx } = env
    ctx.save()
    ctx.globalAlpha *= 0.55
    yearHeatmap(c, { x: b.x, y: b.y + L.s(740), w: b.w, h: L.s(290) }, progress(c.lt, 0.6, 1.8))
    ctx.restore()
  }
  const ctaTop = b.y + L.s(wide ? 600 : square ? 640 : 1060)
  reveal(c, 1.4, () => {
    txt(c, 'Get yours', b.x, ctaTop, 44, { weight: 700 })
    txt(c, siteHost(), b.x, ctaTop + L.s(58), 30, { weight: 600, color: HI, maxWidth: b.w })
  })
}

function copilotOpen(c: SceneCtx): void {
  const { L, env, stats } = c
  const usage = stats.localCopilot
  if (!usage) return
  const high = localHighlights(usage)
  const b = area(L)
  const wide = L.orientation === 'landscape'
  const square = L.orientation === 'square'

  const histTop = b.y + L.s(wide ? 560 : square ? 570 : 700)
  const { ctx } = env
  ctx.save()
  ctx.globalAlpha *= 0.35
  hourHistogram(c, hourTotals(usage.hours), { x: b.x, y: histTop, w: b.w, h: b.y + b.h - histTop }, progress(c.lt, 0.3, 2.3), { labels: false })
  ctx.restore()

  const r = L.s(square ? 44 : 50)
  const cx = b.x + r
  const cy = b.y + r
  pop(c, 0.3, cx, cy, () => drawAvatar(env, c.assets.avatar, cx, cy, r, { monogram: stats.username, ring: true, ringColor: HI }))
  reveal(c, 0.4, () => txt(c, `@${stats.username}`, cx + r + L.s(20), cy, 30, { baseline: 'middle', maxWidth: b.w - r * 2 - L.s(20) }))
  const titleTop = b.y + L.s(square ? 120 : 140)
  reveal(c, 0.9, () => txt(c, `Your ${stats.year} with ${usageBrand(usage)}`, b.x, titleTop, square ? 52 : wide ? 64 : 56, { weight: 700, maxWidth: b.w }))

  const size = L.s(square ? 150 : 180)
  const base = titleTop + L.s(square ? 90 : 110) + size * 0.72
  drawBigNumber(env, high.prompts, b.x, base, { size, progress: progress(c.lt, 1.3, 2.3), format: fmt, unit: 'prompts', unitScale: 0.22, maxWidth: b.w, color: HI, alpha: ease(c, 1.2, 0.3) })
  const tilesY = base + L.s(40)
  const tw = Math.min(L.s(420), (b.w - L.s(40)) / 2)
  tile(c, { x: b.x, y: tilesY, w: tw, h: L.s(120) }, 2.4, high.tokens, 'tokens', { size: square ? 44 : 52, format: fmtCompact })
  tile(c, { x: b.x + tw + L.s(40), y: tilesY, w: tw, h: L.s(120) }, 2.5, high.sessions, 'sessions', { size: square ? 44 : 52 })
}

function copilotSurfaces(c: SceneCtx): void {
  const { L, env, stats } = c
  const usage = stats.localCopilot
  const body = heading(c, 'copilotSurfaces', 'Your home base')
  const surfaces = usage ? activeSurfaces(usage) : []
  const first = surfaces[0]
  if (!first) {
    footer(c)
    return
  }
  const wide = L.orientation === 'landscape'
  const square = L.orientation === 'square'
  const color = (i: number): string => SURFACE_COLORS[Math.min(i, SURFACE_COLORS.length - 1)] ?? gray[3]
  const total = surfaces.reduce((s, x) => s + x.prompts, 0)
  const r = L.s(wide ? 240 : square ? 180 : 240)
  const cx = wide || square ? body.x + r + L.s(10) : body.x + body.w / 2
  const cy = body.y + r + L.s(10)
  const dp = progress(c.lt, 0.4, 1.2)
  drawDonut(env, surfaces.map((s, i) => ({ value: s.prompts, color: color(i) })), cx, cy, r, { progress: dp, roundCaps: false, thickness: r * 0.2, gap: L.s(6) })
  drawBigNumber(env, total, cx, cy - L.s(10), { size: r * 0.34, align: 'center', baseline: 'middle', progress: dp, format: fmt, maxWidth: r * 1.3, alpha: ease(c, 0.4, 0.3) })
  reveal(c, 0.8, () => txt(c, 'prompts', cx, cy + r * 0.2, 22, { muted: true, align: 'center' }), 6)

  const col: Rect = wide || square
    ? { x: cx + r + L.s(wide ? 90 : 40), y: body.y, w: body.x + body.w - (cx + r + L.s(wide ? 90 : 40)), h: body.h }
    : { x: body.x, y: cy + r + L.s(50), w: body.w, h: body.y + body.h - (cy + r + L.s(50)) }
  const heroSize = square ? 56 : 72
  pop(c, 1.2, col.x + L.s(40), col.y + L.s(heroSize / 2), () => txt(c, first.label, col.x, col.y, heroSize, { weight: 700, maxWidth: col.w }))
  reveal(c, 1.3, () => txt(c, `${fmt(first.prompts)} prompts · ${fmt(first.sessions)} sessions`, col.x, col.y + L.s(heroSize * 1.25), square ? 22 : 26, { muted: true, maxWidth: col.w }))
  const rowsTop = col.y + L.s(heroSize * 1.25 + 70)
  const pitch = L.s(square ? 76 : 84)
  const tokensH = L.s(60)
  const fit = Math.max(0, Math.floor((col.y + col.h - tokensH - rowsTop) / pitch))
  surfaces.slice(0, fit).forEach((s, i) => {
    barRow(c, col.x, rowsTop + i * pitch, col.w, 1.4 + i * 0.2, s.label, formatPercent(s.share, 0), s.share, color(i), { size: square ? 24 : 26, swatch: color(i) })
  })
  const tokens = surfaces.reduce((sum, s) => sum + s.tokens, 0)
  reveal(c, 2.0, () => txt(c, `${fmtCompact(tokens)} tokens across ${surfaces.length} ${surfaces.length === 1 ? 'surface' : 'surfaces'}`, col.x, col.y + col.h - L.s(30), square ? 20 : 24, { muted: true, baseline: 'bottom', maxWidth: col.w }))
  footer(c)
}

function copilotModels(c: SceneCtx): void {
  const { L, env, stats } = c
  const usage = stats.localCopilot
  const body = heading(c, 'copilotModels', 'Your go-to model')
  const m = usage ? modelsModel(usage, 5) : null
  if (!m) {
    footer(c)
    return
  }
  const wide = L.orientation === 'landscape'
  const square = L.orientation === 'square'
  const leftW = wide ? body.w * 0.42 : square ? body.w * 0.44 : body.w
  const heroSize = square ? 52 : 72
  reveal(c, 0.2, () => {
    txt(c, m.top.label, body.x, body.y, heroSize, { weight: 700, maxWidth: leftW, color: HI })
    txt(c, `${formatPercent(m.top.share, 0)} of ${fmt(m.calls)} model calls`, body.x, body.y + L.s(heroSize * 1.3), square ? 22 : 26, { muted: true, maxWidth: leftW })
  })
  const bars: Rect = wide || square
    ? { x: body.x + leftW + L.s(wide ? 70 : 40), y: body.y + L.s(10), w: body.w - leftW - L.s(wide ? 70 : 40), h: 0 }
    : { x: body.x, y: body.y + L.s(190), w: body.w, h: 0 }
  const pitch = L.s(square ? 110 : 110)
  m.rows.forEach((row, i) => {
    barRow(c, bars.x, bars.y + i * pitch, bars.w, 0.5 + i * 0.35, row.label, `${fmt(row.calls)} calls`, row.calls / m.top.calls, i === 0 ? HI : withAlpha(env.theme.text, 0.35), { size: square ? 24 : 28 })
  })

  const rot: Rect = wide || square
    ? { x: body.x, y: body.y + L.s(square ? 150 : 200), w: leftW, h: 0 }
    : { x: body.x, y: bars.y + m.rows.length * pitch + L.s(40), w: body.w, h: 0 }
  const size = L.s(square ? 90 : 110)
  const base = rot.y + size * 0.72
  drawBigNumber(env, m.count, rot.x, base, { size, progress: progress(c.lt, 1.7, 2.3), alpha: ease(c, 1.7, 0.3), maxWidth: rot.w })
  reveal(c, 1.8, () => txt(c, m.count === 1 ? 'model in your rotation' : 'models in your rotation', rot.x, base + L.s(14), square ? 22 : 26, { muted: true, maxWidth: rot.w }))
  reveal(c, 2.2, () => block(c, `${fmtCompact(m.tokens)} tokens moved through your models`, { x: rot.x, y: base + L.s(70), w: rot.w, h: L.s(square ? 70 : 80) }, square ? 22 : 26, { muted: true, maxLines: 2 }))
  footer(c)
}

export const SCENE_DRAW: Record<SceneId, (context: SceneCtx) => void> = {
  intro,
  totals,
  busiest,
  rhythm,
  languages,
  repos,
  streak,
  years,
  prs,
  boost,
  copilot,
  archetype,
  outro,
  copilotOpen,
  copilotSurfaces,
  copilotModels,
  copilotRhythm,
}
