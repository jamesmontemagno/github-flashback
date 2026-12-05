/** The scene painters. Each is a pure function of local time `lt` (seconds since the scene started). */
import { brandConfig } from '../../brand/brand.config.ts'
import { accents } from '../../brand/colors.ts'
import { addedColor, removedColor } from '../../cards/draw/boost.ts'
import { boostModel, yearsModel } from '../../cards/mediaModel.ts'
import { drawYearsChart } from '../../cards/yearsChart.ts'
import {
  type DrawEnv,
  type Layout,
  type Rect,
  type Theme,
  clamp,
  drawAvatar,
  drawBars,
  drawBigNumber,
  drawCard,
  drawCommitGrid,
  drawConfetti,
  drawDonut,
  drawEyebrow,
  drawGlow,
  drawHeatmap,
  drawHourClock,
  drawLogo,
  drawMascot,
  drawPill,
  drawProgressRing,
  drawText,
  drawTextBlock,
  easeOutBack,
  easeOutCubic,
  easeOutExpo,
  fillRoundRect,
  insetRect,
  lerp,
  measureText,
  progress,
  splitRect,
  withAlpha,
} from '../../render/index.ts'
import type { ImageSource, loadAvatar } from '../../render/index.ts'
import { commentedThreadsLabel, chronotypeLine, copilotLine, provenanceLabel } from '../../stats/copy.ts'
import { formatCompact, formatDurationHours, formatLongDate, formatNumber, formatPercent, hourLabel, monthName, plural, weekdayName } from '../../stats/format.ts'
import type { Stat, WrappedStats } from '../../stats/types.ts'
import { localHighlights, usageBrand } from '../../copilotCli/blend.ts'
import { chronotype, hourTotals, peakSlot, weekendShare } from '../../copilotCli/derive.ts'
import { activeSurfaces, modelsModel } from '../../copilotCli/mediaModel.ts'
import type { SceneId, VideoKind } from './cues.ts'

export type Img = Awaited<ReturnType<typeof loadAvatar>>

export interface Assets {
  avatar: Img
  collaborators: Img[]
  /** The Copilot head for the Copilot scene; null falls back to the pearl orb. */
  mascot: ImageSource | null
}

export interface SceneCtx {
  env: DrawEnv
  L: Layout
  stats: WrappedStats
  lt: number
  dur: number
  seed: number
  assets: Assets
  /** Theme to restore after a scene paints with its own (Copilot). */
  baseTheme: Theme
  /** Which cut is being drawn; the Copilot-only cut ends on a Copilot summary. */
  kind: VideoKind
}

/** Eased 0..1 reveal that starts at `at` seconds and lasts `d`. */
const rv = (lt: number, at: number, d = 0.55): number => easeOutCubic(progress(lt, at, at + d))
const pop = (lt: number, at: number, d = 0.5): number => easeOutBack(progress(lt, at, at + d), 1.6)

/** Type and spacing scale; tall formats get a 1.3x boost so labels stay legible on a phone. */
const S = (L: Layout): ((n: number) => number) => (n) => L.s(n) * (L.tall ? 1.3 : L.orientation === 'landscape' ? 1.15 : 1)

const wide = (L: Layout): boolean => L.orientation === 'landscape'

/** Content area under the brand header, leaving room for the footnote line. */
function body(L: Layout): Rect {
  const top = L.s(92)
  const bottom = L.s(L.tall ? 60 : 40)
  return { x: L.safe.x, y: L.safe.y + top, w: L.safe.w, h: L.safe.h - top - bottom }
}

/**
 * Portrait only: how far to push a block of `usedH` px down so it sits centred in the body instead of hugging the top.
 * Capped so sparse data (a one-row streak, two repos) never floats in the middle of nowhere.
 */
function vShift(L: Layout, b: Rect, usedH: number, maxPx = 200): number {
  if (!L.tall) return 0
  return clamp((b.h - usedH) / 2, 0, S(L)(maxPx))
}

function footnote(c: SceneCtx, text: string, alpha = 1): void {
  if (!text) return
  const { L, env } = c
  drawText(env, text, L.safe.x + L.safe.w / 2, L.safe.y + L.safe.h, { size: S(L)(18), color: env.theme.textMuted, align: 'center', baseline: 'bottom', alpha: alpha * 0.8 }, { maxWidth: L.safe.w })
}

function eyebrow(c: SceneCtx, text: string, x: number, y: number, at: number, align: 'left' | 'center' = 'left'): void {
  drawEyebrow(c.env, text, x, y, { size: S(c.L)(22), align, alpha: rv(c.lt, at, 0.4) })
}

/** Headline that slides up and fades in. */
function headline(c: SceneCtx, text: string, x: number, y: number, size: number, at: number, align: 'left' | 'center', maxWidth: number, color?: string): void {
  const p = rv(c.lt, at, 0.6)
  drawText(c.env, text, x, y + (1 - p) * size * 0.4, { size, weight: 800, color: color ?? c.env.theme.text, align, baseline: 'middle', alpha: p }, { maxWidth, minSize: size * 0.5 })
}

function sub(c: SceneCtx, text: string, x: number, y: number, size: number, at: number, align: 'left' | 'center', maxWidth: number, color?: string): void {
  const p = rv(c.lt, at, 0.5)
  drawText(c.env, text, x, y + (1 - p) * size * 0.5, { size, weight: 500, color: color ?? c.env.theme.textMuted, align, baseline: 'middle', alpha: p }, { maxWidth, minSize: size * 0.6 })
}

function approxPrefix(stat: { provenance: string }): string {
  return provenanceLabel(stat as Stat<number>).startsWith('≈') ? '≈' : ''
}

function sampledNote(stats: WrappedStats): string {
  const t = stats.totals
  const sampled = [t.commits, t.pullRequests, t.issuesOpened, t.reviews, t.commentedThreads].some((s) => approxPrefix(s) !== '')
  return sampled ? '≈ estimated from sampled activity' : ''
}

/* ---------------------------------------------------------------- intro */
function intro(c: SceneCtx): void {
  const { env, L, lt, stats } = c
  const { ctx, theme } = env
  const s = S(L)
  const cell = s(46)
  const cols = Math.ceil(L.full.w / cell)
  const rows = Math.ceil(L.full.h / cell)
  ctx.save()
  ctx.globalAlpha = 0.5
  drawCommitGrid(env, { x: (L.full.w - cols * cell) / 2, y: (L.full.h - rows * cell) / 2, w: cols * cell, h: rows * cell }, cols, rows, { progress: easeOutCubic(0.12 + 0.88 * progress(lt, 0, 2.0)), seed: c.seed, density: 0.8, gap: s(6), t: lt })
  ctx.restore()
  const scrim = ctx.createRadialGradient(L.full.w / 2, L.full.h / 2, 0, L.full.w / 2, L.full.h / 2, Math.max(L.full.w, L.full.h) * 0.55)
  scrim.addColorStop(0, withAlpha(theme.bg, 0.85))
  scrim.addColorStop(0.5, withAlpha(theme.bg, 0.4))
  scrim.addColorStop(1, withAlpha(theme.bg, 0))
  ctx.fillStyle = scrim
  ctx.fillRect(0, 0, L.full.w, L.full.h)

  const b = body(L)
  const isWide = wide(L)
  const ax = isWide ? b.x + b.w * 0.24 : b.x + b.w / 2
  const ay = isWide ? b.y + b.h / 2 - s(20) : b.y + b.h * (L.tall ? 0.17 : 0.2)
  const ar = s(isWide ? 130 : L.tall ? 120 : 92)
  const ap = Math.max(0.35, pop(lt, 0, 0.45))
  ctx.save()
  ctx.translate(ax, ay)
  ctx.scale(Math.max(0.001, ap), Math.max(0.001, ap))
  drawAvatar(env, c.assets.avatar, 0, 0, ar, { ring: true, ringColor: theme.accent, monogram: stats.username })
  ctx.restore()
  const nameY = ay + ar + s(52)
  sub(c, `@${stats.username}`, ax, nameY, s(isWide ? 44 : 50), 0.15, 'center', isWide ? b.w * 0.42 : b.w * 0.9, theme.text)

  const tx = isWide ? b.x + b.w * 0.56 : b.x + b.w / 2
  const al = isWide ? 'left' : 'center'
  const tw = isWide ? b.w * 0.44 : b.w
  const ty = isWide ? b.y + b.h / 2 : b.y + b.h * (L.tall ? 0.6 : 0.66)
  const yearSize = s(isWide ? 250 : L.tall ? 220 : 200)
  headline(c, 'Your', tx - (isWide ? 0 : 0), ty - yearSize * 0.62, s(isWide ? 70 : 76), 0.2, al, tw, theme.textMuted)
  const yp = pop(lt, 0.3, 0.55)
  ctx.save()
  ctx.translate(isWide ? tx : tx, ty)
  const sc = 0.6 + 0.4 * clamp(yp, 0, 1.2)
  ctx.scale(sc, sc)
  drawText(env, String(stats.year), 0, 0, { size: yearSize, weight: 800, color: theme.accent, align: al, baseline: 'middle', alpha: clamp(yp, 0, 1) }, { maxWidth: tw / sc })
  ctx.restore()
  headline(c, 'on GitHub', tx, ty + yearSize * 0.62, s(isWide ? 70 : 76), 0.55, al, tw)
  if (stats.isPartialYear) sub(c, `through ${formatLongDate(stats.through)}`, tx, ty + yearSize * 0.62 + s(56), s(26), 0.9, al, tw)
  drawGlow(env, ax, ay, ar * 2.6, theme.accent, 0.12 * ap, 'gaussian')
}

/* --------------------------------------------------------------- totals */
function totals(c: SceneCtx): void {
  const { env, L, lt, stats } = c
  const s = S(L)
  const b = body(L)
  const t = stats.totals
  const isWide = wide(L)
  const heroRect: Rect = isWide ? { x: b.x, y: b.y, w: b.w * 0.46, h: b.h } : { x: b.x, y: b.y, w: b.w, h: b.h * (L.tall ? 0.4 : 0.36) }
  const gridRect: Rect = isWide ? { x: b.x + b.w * 0.5, y: b.y + s(10), w: b.w * 0.5, h: b.h - s(20) } : { x: b.x, y: b.y + heroRect.h + s(10), w: b.w, h: b.h - heroRect.h - s(10) }

  const hx = isWide ? heroRect.x : heroRect.x + heroRect.w / 2
  const al = isWide ? 'left' : 'center'
  eyebrow(c, `YOUR ${stats.year} IN CONTRIBUTIONS`, hx, heroRect.y + s(14), 0.1, al)
  const p = easeOutExpo(progress(lt, 0.1, 1.6))
  const slam = pop(lt, 2.0, 0.45)
  const size = s(isWide ? 250 : L.tall ? 230 : 190)
  const pre = approxPrefix(t.contributions)
  const heroY = heroRect.y + heroRect.h * (L.tall ? 0.5 : 0.55)
  drawBigNumber(env, t.contributions.value, hx, heroY, { size: size * (0.96 + 0.04 * clamp(slam, 0, 1.3)), weight: 800, align: al, baseline: 'middle', gradient: true, progress: p, maxWidth: heroRect.w, format: (n) => pre + formatNumber(Math.round(n)) })
  sub(c, 'contributions', hx, heroY + size * 0.62, s(40), 0.9, al, heroRect.w, env.theme.text)

  const items: { v: number; label: string; pre: string }[] = [
    { v: t.commits.value, label: 'commits', pre: approxPrefix(t.commits) },
    { v: t.pullRequests.value, label: 'pull requests', pre: approxPrefix(t.pullRequests) },
    { v: t.issuesOpened.value, label: 'issues opened', pre: approxPrefix(t.issuesOpened) },
    { v: t.reviews.value, label: 'reviews', pre: approxPrefix(t.reviews) },
    { v: t.commentedThreads.value, label: commentedThreadsLabel(), pre: approxPrefix(t.commentedThreads) },
    { v: stats.calendar.activeDays, label: 'active days', pre: '' },
  ]
  const cols = isWide ? 2 : L.tall ? 2 : 3
  const rowsN = Math.ceil(items.length / cols)
  const gap = s(20)
  const cw = (gridRect.w - gap * (cols - 1)) / cols
  const ch = Math.min(s(220), (gridRect.h - gap * (rowsN - 1)) / rowsN)
  const gy = gridRect.y + (gridRect.h - (ch * rowsN + gap * (rowsN - 1))) / 2
  items.forEach((it, i) => {
    const at = 2.2 + i * 0.2
    const pp = pop(lt, at, 0.5)
    if (pp <= 0) return
    const row = Math.floor(i / cols)
    const inRow = Math.min(cols, items.length - row * cols)
    const rowX = gridRect.x + ((cols - inRow) * (cw + gap)) / 2
    const r: Rect = { x: rowX + (i % cols) * (cw + gap), y: gy + row * (ch + gap), w: cw, h: ch }
    const { ctx } = env
    ctx.save()
    ctx.translate(r.x + r.w / 2, r.y + r.h / 2)
    const sc = 0.7 + 0.3 * clamp(pp, 0, 1.15)
    ctx.scale(sc, sc)
    ctx.globalAlpha = clamp(pp, 0, 1)
    const local: Rect = { x: -r.w / 2, y: -r.h / 2, w: r.w, h: r.h }
    drawCard(env, local, { radius: s(24) })
    drawBigNumber(env, it.v, 0, -ch * 0.08, { size: ch * 0.4, weight: 800, align: 'center', baseline: 'middle', color: env.theme.text, progress: easeOutCubic(progress(lt, at, at + 0.7)), maxWidth: cw * 0.86, format: (n) => it.pre + formatNumber(Math.round(n)) })
    drawText(env, it.label, 0, ch * 0.27, { size: s(24), weight: 500, color: env.theme.textMuted, align: 'center', baseline: 'middle' }, { maxWidth: cw * 0.88, minSize: s(14) })
    ctx.restore()
  })
  footnote(c, sampledNote(stats), rv(lt, 3.5))
}

/* -------------------------------------------------------------- busiest */
function busiest(c: SceneCtx): void {
  const { env, L, lt, stats } = c
  const s = S(L)
  const b = body(L)
  const cal = stats.calendar
  const isWide = wide(L)
  const heat: Rect = isWide ? { x: b.x, y: b.y + s(20), w: b.w * 0.62, h: b.h * 0.5 } : L.tall ? { x: b.x + b.w * 0.04, y: b.y, w: b.w * 0.92, h: b.h * 0.44 } : { x: b.x, y: b.y, w: b.w, h: b.h * 0.34 }
  const hp = easeOutCubic(progress(lt, 0, 1.5))
  const hl = cal.busiestDay ? { date: cal.busiestDay.date, progress: progress(lt, 1.6, 2.2) } : undefined
  if (L.tall) {
    // Two half-year strips so cells stay large on a narrow canvas.
    const mid = Math.ceil(cal.days.length / 2)
    const gapY = s(24)
    const hh = (heat.h - gapY) / 2
    drawHeatmap(env, cal.days.slice(0, mid), { ...heat, h: hh }, { orientation: 'weeks-columns', progress: easeOutCubic(progress(lt, 0, 1.0)), reveal: 'sweep', highlight: hl, seed: c.seed, monthLabels: true })
    drawHeatmap(env, cal.days.slice(mid), { ...heat, y: heat.y + hh + gapY, h: hh }, { orientation: 'weeks-columns', progress: easeOutCubic(progress(lt, 0.8, 1.7)), reveal: 'sweep', highlight: hl, seed: c.seed, monthLabels: true })
  } else {
    drawHeatmap(env, cal.days, heat, { orientation: 'weeks-columns', progress: hp, reveal: 'sweep', highlight: hl, seed: c.seed, monthLabels: true })
  }

  const textRect: Rect = isWide ? { x: b.x + b.w * 0.66, y: b.y, w: b.w * 0.34, h: b.h * 0.55 } : { x: b.x, y: heat.y + heat.h + s(18), w: b.w, h: L.tall ? b.h * 0.26 : b.h * 0.3 }
  const al = isWide ? 'left' : 'center'
  const tx = isWide ? textRect.x : textRect.x + textRect.w / 2
  if (cal.busiestDay) {
    eyebrow(c, 'BUSIEST DAY', tx, textRect.y + s(14), 1.5, al)
    const pp = pop(lt, 1.7, 0.5)
    drawBigNumber(env, cal.busiestDay.count, tx, textRect.y + textRect.h * 0.45, { size: s(isWide ? 130 : 140) * (0.9 + 0.1 * clamp(pp, 0, 1.3)), weight: 800, align: al, baseline: 'middle', gradient: true, progress: easeOutExpo(progress(lt, 1.6, 2.3)), maxWidth: textRect.w, alpha: clamp(pp, 0, 1) })
    sub(c, `contributions on ${formatLongDate(cal.busiestDay.date)}`, tx, textRect.y + textRect.h * 0.45 + s(isWide ? 98 : 104), s(isWide ? 30 : 34), 2.0, al, textRect.w, env.theme.text)
  } else {
    headline(c, 'A quiet year', tx, textRect.y + textRect.h * 0.4, s(80), 1.0, al, textRect.w)
    sub(c, 'Every great story has a slow chapter', tx, textRect.y + textRect.h * 0.4 + s(80), s(30), 1.4, al, textRect.w)
  }

  const chart: Rect = isWide ? { x: b.x, y: b.y + b.h * 0.6, w: b.w * 0.62, h: b.h * 0.38 } : { x: b.x, y: textRect.y + textRect.h + s(10), w: b.w, h: b.y + b.h - (textRect.y + textRect.h + s(10)) }
  const months = cal.byMonth.map((v, i) => ({ label: monthName(i, true), value: v }))
  const bp = easeOutCubic(progress(lt, 2.4, 3.6))
  drawBars(env, months, insetRect(chart, { top: s(36) }), { orientation: 'vertical', progress: bp, stagger: 0.5, highlight: cal.busiestMonth ? cal.busiestMonth.month : undefined, showValues: false, labelSize: s(20), radius: s(6) })
  if (cal.busiestMonth) {
    const mp = rv(lt, 3.3, 0.4)
    drawPill(env, `Busiest month · ${monthName(cal.busiestMonth.month)}`, chart.x, chart.y + s(8), { size: s(22), alpha: mp, dot: env.theme.accent, maxWidth: chart.w * 0.7 })
  }
  if (cal.busiestWeekday) {
    const wp = rv(lt, 3.6, 0.4)
    drawPill(env, `Busiest weekday · ${weekdayName(cal.busiestWeekday.weekday, false)}`, chart.x + chart.w, chart.y + s(8), { size: s(22), align: 'right', alpha: wp, dot: env.theme.accent, maxWidth: chart.w * 0.7 })
  }
}

/* --------------------------------------------------------------- rhythm */
const CHRONO: Record<string, string> = { 'night-owl': 'Night owl', 'early-bird': 'Early bird', daytime: 'Daytime coder', unknown: 'Still finding your rhythm' }

interface RhythmSpec {
  hourly: readonly number[]
  eyebrow: string
  title: string
  line: string
  weekend: number
  weekendLabel: [string, string]
  note: string
}

/** The 24-hour clock chapter, shared by the GitHub-wide rhythm and the Copilot-only one. */
function drawRhythm(c: SceneCtx, spec: RhythmSpec): void {
  const { env, L, lt } = c
  const s = S(L)
  const b = body(L)
  const isWide = wide(L)
  const r = Math.min(isWide ? b.h * 0.42 : b.w * 0.36, isWide ? b.w * 0.24 : b.h * (L.tall ? 0.23 : 0.2))
  const cx = isWide ? b.x + b.w * 0.26 : b.x + b.w / 2
  const cy = isWide ? b.y + b.h / 2 : b.y + r + s(40)
  drawHourClock(env, spec.hourly, cx, cy, r, { progress: easeOutCubic(progress(lt, 0, 1.5)), highlightPeak: lt > 1.6, labels: true })
  const tx = isWide ? b.x + b.w * 0.56 : b.x + b.w / 2
  const al = isWide ? 'left' : 'center'
  const tw = isWide ? b.w * 0.44 : b.w
  const ty = isWide ? b.y + b.h * 0.3 : cy + r + s(175)
  eyebrow(c, spec.eyebrow, tx, ty - s(100), 1.4, al)
  headline(c, spec.title, tx, ty + s(20), s(isWide ? 100 : 110), 1.6, al, tw, env.theme.accent)
  sub(c, spec.line, tx, ty + s(100), s(28), 1.9, al, tw)
  const rowY = ty + s(250)
  const ringR = s(60)
  const ringX = isWide ? tx + ringR : tx - s(150)
  const wp = easeOutCubic(progress(lt, 2.0, 3.0))
  env.ctx.save()
  env.ctx.globalAlpha = clamp(wp * 4, 0, 1)
  drawProgressRing(env, spec.weekend, ringX, rowY, ringR, { thickness: s(16), progress: wp, glow: true })
  env.ctx.restore()
  drawText(env, formatPercent(spec.weekend, 0), ringX, rowY, { size: s(30), weight: 800, align: 'center', baseline: 'middle', alpha: wp }, { maxWidth: ringR * 1.4 })
  const lx = ringX + ringR + s(22)
  drawText(env, spec.weekendLabel[0], lx, rowY - s(14), { size: s(28), weight: 700, align: 'left', baseline: 'middle', alpha: wp }, { maxWidth: tw - ringR * 2 - s(30) })
  drawText(env, spec.weekendLabel[1], lx, rowY + s(20), { size: s(26), color: env.theme.textMuted, align: 'left', baseline: 'middle', alpha: wp }, { maxWidth: tw - ringR * 2 - s(30) })
  footnote(c, spec.note, rv(lt, 2.2))
}

function rhythm(c: SceneCtx): void {
  const { stats } = c
  const tm = stats.timing
  drawRhythm(c, {
    hourly: tm.hourly,
    eyebrow: 'YOUR RHYTHM',
    title: CHRONO[tm.chronotype] ?? 'Rhythm',
    line: chronotypeLine(stats),
    weekend: stats.calendar.weekendShare,
    weekendLabel: ['of your work', 'happened on weekends'],
    note: tm.sampleSize > 0 ? `≈ based on ${formatNumber(tm.sampleSize)} timestamped contributions` : '',
  })
}

/** When the visitor's Copilot prompts land, from the exporter's hour-of-week grid. */
function copilotRhythm(c: SceneCtx): void {
  const usage = c.stats.localCopilot
  if (!usage) return
  const tone = chronotype(usage.hours)
  const pct = Math.round(tone.share * 100)
  const peak = peakSlot(usage.hours)
  const line =
    tone.kind === 'night-owl'
      ? `${pct}% of your prompts landed after 10 PM.`
      : tone.kind === 'early-bird'
        ? `${pct}% of your prompts came before 9 AM.`
        : 'Most of your prompts land in the middle of the day.'
  drawRhythm(c, {
    hourly: hourTotals(usage.hours),
    eyebrow: `YOUR ${usageBrand(usage).toUpperCase()} RHYTHM`,
    title: CHRONO[tone.kind] ?? 'Rhythm',
    line,
    weekend: weekendShare(usage.hours),
    weekendLabel: ['of your prompts', 'landed on weekends'],
    note: peak ? `Sweet spot: ${weekdayName(peak.weekday)}s around ${hourLabel(peak.hour)}` : '',
  })
}

/* ------------------------------------------------------------ languages */
function languages(c: SceneCtx): void {
  const { env, L, lt, stats } = c
  const s = S(L)
  const b = body(L)
  const isWide = wide(L)
  const langs = stats.languages.slice(0, 5)
  const top = langs[0]
  const segs = langs.map((l, i) => ({ value: Math.max(0.0001, l.share), color: l.color || env.theme.chart[i % env.theme.chart.length], label: l.name }))
  const rest = 1 - langs.reduce((a, l) => a + l.share, 0)
  if (rest > 0.01) segs.push({ value: rest, color: withAlpha(env.theme.textMuted, 0.5), label: 'Other' })
  const dr = Math.min(isWide ? b.h * 0.42 : b.w * 0.3, isWide ? b.w * 0.22 : b.h * 0.19)
  const cx = isWide ? b.x + b.w * 0.24 : b.x + b.w / 2
  const cy = isWide ? b.y + b.h / 2 : b.y + dr + s(30)
  drawDonut(env, segs, cx, cy, dr, { thickness: dr * 0.34, progress: easeOutCubic(progress(lt, 0, 1.4)), gap: 0.012, roundCaps: false })
  if (top) {
    const hp = pop(lt, 1.2, 0.5)
    drawText(env, formatPercent(top.share, 0), cx, cy, { size: dr * 0.5, weight: 800, align: 'center', baseline: 'middle', alpha: clamp(hp, 0, 1) }, { maxWidth: dr * 1.2 })
  }
  const tx = isWide ? b.x + b.w * 0.5 : b.x
  const tw = isWide ? b.w * 0.5 : b.w
  const al = isWide ? 'left' : 'center'
  const ax = isWide ? tx : tx + tw / 2
  const ty = isWide ? b.y + b.h * 0.18 : cy + dr + s(120)
  eyebrow(c, 'YOUR #1 LANGUAGE', ax, ty - s(92), 1.0, al)
  headline(c, top?.name ?? 'No code yet', ax, ty + s(24), s(isWide ? 110 : 116), 1.2, al, tw, top?.color ?? env.theme.accent)
  const barsTop = ty + s(100)
  const rect: Rect = { x: tx, y: barsTop, w: tw, h: b.y + b.h - barsTop }
  const items = langs.map((l, i) => ({ label: l.name, value: l.share, color: l.color || env.theme.chart[i % env.theme.chart.length], valueLabel: formatPercent(l.share, 0) }))
  drawBars(env, items, rect, { orientation: 'horizontal', progress: easeOutCubic(progress(lt, 1.6, 3.0)), stagger: 0.6, labelSize: s(26), showValues: true, gap: s(14), radius: s(10), max: Math.max(0.01, top?.share ?? 1) })
}

/* ---------------------------------------------------------------- repos */
function repos(c: SceneCtx): void {
  const { env, L, lt, stats } = c
  const s = S(L)
  const b = body(L)
  const isWide = wide(L)
  const list = stats.topRepos.slice(0, isWide ? 4 : L.tall ? 4 : 3)
  const listRect: Rect = isWide ? { x: b.x, y: b.y, w: b.w * 0.58, h: b.h } : { x: b.x, y: b.y, w: b.w, h: b.h * (L.tall ? 0.56 : 0.56) }
  const rowH = Math.min(s(L.tall ? 170 : 130), (listRect.h - s(56)) / Math.max(1, list.length) - s(14))
  // Portrait: the side block follows the real end of the list, then the pair is centred in the body.
  const collabN = Math.min(stats.collaborators.length, 5)
  const sideGap = L.tall ? s(18) : 0
  const sideTop = L.tall ? listRect.y + s(56) + list.length * (rowH + s(14)) + s(22) : listRect.y + listRect.h + s(16)
  const sideH = collabN > 0 ? s(150) + sideGap + Math.min(s(54), b.w / (collabN * 2.4)) * 2 + s(36) : s(70)
  if (L.tall) env.ctx.translate(0, vShift(L, b, sideTop + sideH - b.y))
  eyebrow(c, 'WHERE YOU SHIPPED', listRect.x, listRect.y + s(14), 0.1)
  list.forEach((repo, i) => {
    const p = rv(lt, 0.1 + i * 0.3, 0.5)
    const r: Rect = { x: listRect.x + (1 - p) * s(60), y: listRect.y + s(56) + i * (rowH + s(14)), w: listRect.w, h: rowH }
    env.ctx.save()
    env.ctx.globalAlpha = p
    drawCard(env, r, { radius: s(22) })
    const [owner, name] = repo.fullName.split('/')
    drawText(env, name ?? repo.fullName, r.x + s(26), r.y + r.h * 0.38, { size: s(36), weight: 800, align: 'left', baseline: 'middle' }, { maxWidth: r.w * 0.66, minSize: s(18) })
    drawText(env, `${owner ?? ''}${repo.language ? ` · ${repo.language}` : ''}`, r.x + s(26), r.y + r.h * 0.72, { size: s(22), color: env.theme.textMuted, align: 'left', baseline: 'middle' }, { maxWidth: r.w * 0.66, minSize: s(14) })
    drawText(env, formatCompact(repo.activity), r.x + r.w - s(26), r.y + r.h * 0.4, { size: s(44), weight: 800, color: env.theme.accent, align: 'right', baseline: 'middle' }, { maxWidth: r.w * 0.25 })
    drawText(env, 'contributions', r.x + r.w - s(26), r.y + r.h * 0.74, { size: s(20), color: env.theme.textMuted, align: 'right', baseline: 'middle' }, { maxWidth: r.w * 0.25 })
    env.ctx.restore()
  })
  const side: Rect = isWide ? { x: b.x + b.w * 0.62, y: b.y, w: b.w * 0.38, h: b.h } : { x: b.x, y: sideTop, w: b.w, h: b.h - (sideTop - b.y) }
  const sx = side.x
  const oss = stats.prs.ossPullRequests.value
  const ossP = rv(lt, 1.9, 0.5)
  drawPill(env, oss > 0 ? `${formatNumber(oss)} open source ${plural(oss, 'PR')} · ${formatNumber(stats.prs.ossRepos.value)} ${plural(stats.prs.ossRepos.value, 'repo')}` : 'Your repos, your rules', sx, side.y + s(20), { size: s(24), alpha: ossP, dot: env.theme.accent, maxWidth: side.w })
  const collab = stats.collaborators.slice(0, isWide ? 4 : 5)
  if (collab.length > 0) {
    eyebrow(c, 'TOP COLLABORATORS', sx, side.y + s(84) + sideGap, 2.2)
    const ar = Math.min(s(54), side.w / (collab.length * 2.4))
    const slot = Math.min(side.w / collab.length, ar * 2.6)
    collab.forEach((p, i) => {
      const ap = pop(lt, 2.4 + i * 0.2, 0.45)
      const cx = sx + slot * i + slot / 2
      const cy = side.y + s(150) + sideGap + ar
      env.ctx.save()
      env.ctx.translate(cx, cy)
      env.ctx.scale(Math.max(0.001, ap), Math.max(0.001, ap))
      drawAvatar(env, c.assets.collaborators[i] ?? null, 0, 0, ar, { ring: true, monogram: p.login })
      env.ctx.restore()
      drawText(env, p.login, cx, cy + ar + s(24), { size: s(18), color: env.theme.textMuted, align: 'center', baseline: 'middle', alpha: clamp(ap, 0, 1) }, { maxWidth: slot * 0.95, minSize: s(11) })
    })
  }
}

/* --------------------------------------------------------------- streak */
function streak(c: SceneCtx): void {
  const { env, L, lt, stats } = c
  const s = S(L)
  const b = body(L)
  const isWide = wide(L)
  const st = stats.calendar.longestStreak
  const hero: Rect = isWide ? { x: b.x, y: b.y, w: b.w * 0.5, h: b.h } : { x: b.x, y: b.y, w: b.w, h: b.h * (L.tall ? 0.6 : 0.5) }
  const al = isWide ? 'left' : 'center'
  const hx = isWide ? hero.x : hero.x + hero.w / 2
  const hs = s(isWide ? 280 : 230)
  const numY = L.tall ? b.y + s(190) : hero.y + hero.h * (isWide ? 0.5 : 0.44)
  const labelY = numY + hs * 0.6
  const cols = isWide ? 10 : 14
  const n = Math.min(cols * (isWide ? 6 : L.tall ? 5 : 3), Math.max(1, st.days))
  const rowsN = Math.ceil(n / cols)
  const gap = s(10)
  // Portrait: squares are sized by width and the grid hugs the headline; the whole stack is then centred in the body.
  const grid: Rect = isWide ? { x: b.x + b.w * 0.54, y: b.y + b.h * 0.3, w: b.w * 0.46, h: b.h * 0.34 } : L.tall ? { x: b.x, y: labelY + s(120), w: b.w, h: 0 } : { x: b.x, y: hero.y + hero.h + s(24), w: b.w, h: b.h * 0.16 }
  // Short streaks get bigger squares (at least 7 slots wide) so a one-row grid doesn't look like a dotted line.
  const slots = Math.max(7, Math.min(cols, n))
  const cell = L.tall ? (grid.w - gap * (slots - 1)) / slots : Math.min((grid.w - gap * (cols - 1)) / cols, (grid.h - gap * 4) / rowsN)
  if (L.tall) grid.h = rowsN * cell + (rowsN - 1) * gap
  const yoy = stats.yearOverYear
  const hasYoy = Boolean(yoy && yoy.deltaPct !== null)
  const q = stats.calendar.quietestStretch
  const hasQuiet = q.days > 0 && st.days > 0
  // Landscape: the grid and its notes form one block centred beside the big number.
  const wideGridH = rowsN * cell + (rowsN - 1) * gap
  const wideBlockH = wideGridH + s(40) + (hasYoy ? s(74) : 0) + (hasQuiet ? s(44) : 0)
  if (isWide) grid.y = b.y + Math.max(0, (b.h - wideBlockH) / 2)
  if (L.tall) env.ctx.translate(0, vShift(L, b, grid.y + grid.h + s(26) + (hasYoy ? s(74) : 0) + (hasQuiet ? s(44) : 0) - b.y))

  eyebrow(c, 'LONGEST STREAK', hx, b.y + s(14), 0.1, al)
  const p = easeOutExpo(progress(lt, 0.1, 1.4))
  drawBigNumber(env, st.days, hx, numY, { size: hs, weight: 800, align: al, baseline: 'middle', gradient: true, progress: p, maxWidth: hero.w })
  sub(c, st.days === 1 ? 'day in a row' : 'days in a row', hx, labelY, s(44), 1.2, al, hero.w, env.theme.text)
  if (st.start && st.end) sub(c, `${formatLongDate(st.start)} → ${formatLongDate(st.end)}`, hx, labelY + s(54), s(26), 1.5, al, hero.w)

  const gw = Math.min(cols, n) * cell + (Math.min(cols, n) - 1) * gap
  const gx = isWide ? grid.x : grid.x + (grid.w - gw) / 2
  const lit = progress(lt, 0.5, 2.2) * n
  for (let i = 0; i < n; i++) {
    const on = clamp(lit - i, 0, 1)
    const heat = env.theme.heat[1 + ((i * 7 + c.seed) % 4)]
    fillRoundRect(env.ctx, { x: gx + (i % cols) * (cell + gap), y: grid.y + Math.floor(i / cols) * (cell + gap), w: cell, h: cell }, cell * 0.22, on > 0 ? withAlpha(heat, 0.25 + 0.75 * on) : withAlpha(env.theme.heat[0], 0.6))
  }
  const aside: Rect = isWide ? { x: grid.x, y: grid.y + wideGridH + s(30), w: grid.w, h: b.y + b.h - (grid.y + wideGridH) } : { x: b.x, y: grid.y + grid.h + (L.tall ? s(26) : s(10)), w: b.w, h: b.y + b.h - grid.y - grid.h - s(10) }
  const ax = isWide ? aside.x : aside.x + aside.w / 2
  let ay = aside.y + s(10)
  const alP: 'left' | 'center' = isWide ? 'left' : 'center'
  if (yoy && yoy.deltaPct !== null) {
    const delta = yoy.deltaPct
    const up = delta >= 0
    const pp = pop(lt, 2.2, 0.5)
    drawPill(env, `${up ? '+' : '−'}${formatPercent(Math.abs(delta), 0)} vs ${yoy.previousYear}`, ax, ay, { size: s(34), weight: 800, align: alP === 'left' ? 'left' : 'center', alpha: clamp(pp, 0, 1), dot: up ? env.theme.accent : env.theme.textMuted, maxWidth: aside.w })
    ay += s(74)
  }
  if (hasQuiet) sub(c, `Quietest stretch: ${formatNumber(q.days)} ${plural(q.days, 'day')}. Even streaks need rest.`, ax, ay + s(10), s(24), 2.6, alP, aside.w)
}

/* ------------------------------------------------------------------ prs */
function prs(c: SceneCtx): void {
  const { env, L, lt, stats } = c
  const s = S(L)
  const b = body(L)
  const isWide = wide(L)
  const p = stats.prs
  const facts: { label: string; value: string; detail: string }[] = []
  if (p.fastestMerge) facts.push({ label: 'FASTEST MERGE', value: formatDurationHours(p.fastestMerge.hours), detail: `${p.fastestMerge.repo} #${p.fastestMerge.number}` })
  if (p.longestLived) facts.push({ label: 'LONGEST-LIVED PR', value: formatDurationHours(p.longestLived.hours), detail: `${p.longestLived.repo} #${p.longestLived.number}` })
  if (p.hottestThread) facts.push({ label: 'HOTTEST THREAD', value: `${formatNumber(p.hottestThread.comments)} comments`, detail: p.hottestThread.repo })
  const mr = stats.totals.mergeRate.value
  if (mr != null) facts.push({ label: 'MERGE RATE', value: formatPercent(mr, 0), detail: `${formatNumber(stats.totals.pullRequestsMerged.value)} merged` })
  if (stats.commitText.topWord) facts.push({ label: 'FAVOURITE COMMIT WORD', value: `“${stats.commitText.topWord}”`, detail: stats.commitText.emoji.slice(0, 4).map((e) => e.emoji).join(' ') })
  else if (stats.commitText.emoji.length > 0) facts.push({ label: 'FAVOURITE COMMIT EMOJI', value: stats.commitText.emoji[0].emoji, detail: `${formatNumber(stats.commitText.emoji[0].count)} commits` })
  const shown = facts.slice(0, 4)
  const area: Rect = { x: b.x, y: b.y + s(56), w: b.w, h: b.h - s(56) }
  const cols = isWide ? 2 : 1
  const rowsN = Math.ceil(shown.length / cols)
  const gap = s(20)
  const cw = (area.w - gap * (cols - 1)) / cols
  const ch = Math.min(s(250), (area.h - gap * (rowsN - 1)) / Math.max(1, rowsN))
  const dy = vShift(L, b, s(56) + rowsN * ch + (rowsN - 1) * gap)
  env.ctx.translate(0, dy)
  eyebrow(c, 'PULL REQUEST FACTS', b.x, b.y + s(14), 0.1)
  shown.forEach((f, i) => {
    const pp = rv(lt, 0.1 + i * 0.35, 0.5)
    const r: Rect = { x: area.x + (i % cols) * (cw + gap), y: area.y + Math.floor(i / cols) * (ch + gap) + (1 - pp) * s(40), w: cw, h: ch }
    env.ctx.save()
    env.ctx.globalAlpha = pp
    drawCard(env, r, { radius: s(24) })
    drawText(env, f.label, r.x + s(30), r.y + ch * 0.22, { size: s(20), weight: 600, family: 'mono', color: env.theme.textMuted, align: 'left', baseline: 'middle' }, { maxWidth: cw - s(60) })
    drawText(env, f.value, r.x + s(30), r.y + ch * 0.5, { size: Math.min(ch * 0.34, s(84)), weight: 800, color: env.theme.accent, align: 'left', baseline: 'middle' }, { maxWidth: cw - s(60), minSize: s(24) })
    drawText(env, f.detail, r.x + s(30), r.y + ch * 0.8, { size: s(24), color: env.theme.textMuted, align: 'left', baseline: 'middle' }, { maxWidth: cw - s(60), minSize: s(14) })
    env.ctx.restore()
  })
  env.ctx.translate(0, -dy)
  if (p.fastestMerge) footnote(c, 'Merge times are measured from PR open to merge', rv(lt, 2.0))
}

/* -------------------------------------------------------------- copilot */
function copilot(c: SceneCtx): void {
  const { env, L, lt, stats } = c
  const s = S(L)
  const b = body(L)
  const isWide = wide(L)
  const cp = stats.copilot
  const orbR = s(isWide ? 170 : L.tall ? 190 : 140)
  const ox = isWide ? b.x + b.w * 0.25 : b.x + b.w / 2
  const oy = isWide ? b.y + b.h / 2 : b.y + orbR + s(30)
  const op = pop(lt, 0, 0.6)
  env.ctx.save()
  env.ctx.translate(ox, oy)
  env.ctx.scale(Math.max(0.001, op), Math.max(0.001, op))
  drawMascot(env, 'pearl', 0, 0, orbR * 2.4, { image: c.assets.mascot, t: lt, glow: 1 })
  env.ctx.restore()
  drawConfetti(env, lt, c.seed + 11, { kind: 'twinkle', count: 26, origin: { x: ox, y: oy }, area: { x: b.x, y: b.y, w: b.w, h: b.h }, colors: [env.theme.accent, '#ffffff', env.theme.accentSoft], loop: true })
  const tx = isWide ? b.x + b.w * 0.52 : b.x + b.w / 2
  const al = isWide ? 'left' : 'center'
  const tw = isWide ? b.w * 0.48 : b.w
  const ty = isWide ? b.y + b.h * 0.14 : oy + orbR + s(50)
  if (!cp.detected) {
    eyebrow(c, 'YOUR YEAR WITH COPILOT', tx, ty, 0.5, al)
    headline(c, 'Copilot is waiting for you', tx, ty + s(80), s(isWide ? 74 : 84), 0.8, al, tw)
    sub(c, 'No agent runs or reviews yet. A fresh chapter is one prompt away.', tx, ty + s(170), s(30), 1.2, al, tw)
    drawPill(env, `Say hi in ${stats.year + 1}`, tx, ty + s(250), { size: s(30), weight: 700, align: isWide ? 'left' : 'center', alpha: rv(lt, 1.6, 0.5), dot: env.theme.accent, maxWidth: tw })
    return
  }
  eyebrow(c, 'YOUR YEAR WITH COPILOT', tx, ty, 0.5, al)
  headline(c, cp.archetype.title, tx, ty + s(76), s(isWide ? 72 : 80), 0.8, al, tw, env.theme.accent)
  sub(c, cp.archetype.tagline || copilotLine(stats), tx, ty + s(150), s(28), 1.1, al, tw)
  const local = stats.localCopilot ? localHighlights(stats.localCopilot) : null
  const tiles: { v: number; label: string; fmt?: (n: number) => string; text?: string }[] = []
  if (local) {
    tiles.push({ v: local.prompts, label: `prompts · ${formatNumber(local.sessions)} ${plural(local.sessions, 'session')}` })
    tiles.push({ v: local.tokens, label: local.modelCalls > 0 ? `tokens · ${formatCompact(local.modelCalls)} model calls` : 'tokens', fmt: formatCompact })
    if (cp.codingAgentPrs.value > 0) tiles.push({ v: cp.codingAgentPrs.value, label: cp.codingAgentPrsMerged.value > 0 ? `agent PRs · ${formatNumber(cp.codingAgentPrsMerged.value)} merged` : 'agent PRs' })
    else tiles.push({ v: local.activeDays, label: `active days with ${usageBrand(stats.localCopilot)}` })
    if (local.topModel) tiles.push({ v: 0, text: local.topModel.label, label: `top model · ${formatCompact(local.topModel.requests)} calls` })
  } else {
    tiles.push({ v: cp.codingAgentPrs.value, label: cp.codingAgentPrsMerged.value > 0 ? `agent PRs · ${formatNumber(cp.codingAgentPrsMerged.value)} merged` : 'agent PRs' })
    tiles.push({ v: cp.reviewedByCopilot.value, label: 'PRs reviewed by Copilot' })
    tiles.push({ v: cp.coAuthoredCommits.value, label: 'co-authored commits · detected' })
    if (cp.premium) tiles.push({ v: cp.premium.totalRequests, label: 'premium requests' })
  }
  const area: Rect = isWide ? { x: tx, y: ty + s(200), w: tw, h: b.y + b.h - ty - s(200) } : { x: b.x, y: ty + s(190), w: b.w, h: b.y + b.h - ty - s(190) }
  const cols = 2
  const rowsN = Math.ceil(tiles.length / cols)
  const gap = s(18)
  const cw = (area.w - gap) / cols
  const ch = Math.min(s(170), (area.h - gap * (rowsN - 1)) / rowsN)
  tiles.forEach((t, i) => {
    const pp = pop(lt, 1.5 + i * 0.4, 0.5)
    if (pp <= 0) return
    const r: Rect = { x: area.x + (i % cols) * (cw + gap), y: area.y + Math.floor(i / cols) * (ch + gap), w: cw, h: ch }
    env.ctx.save()
    env.ctx.translate(r.x + r.w / 2, r.y + r.h / 2)
    const sc = 0.75 + 0.25 * clamp(pp, 0, 1.15)
    env.ctx.scale(sc, sc)
    env.ctx.globalAlpha = clamp(pp, 0, 1)
    drawCard(env, { x: -r.w / 2, y: -r.h / 2, w: r.w, h: r.h }, { radius: s(22) })
    if (t.text) drawText(env, t.text, 0, -ch * 0.12, { size: ch * 0.3, weight: 800, color: env.theme.accent, align: 'center', baseline: 'middle' }, { maxWidth: cw * 0.85, minSize: s(18) })
    else drawBigNumber(env, t.v, 0, -ch * 0.12, { size: ch * 0.42, weight: 800, align: 'center', baseline: 'middle', color: env.theme.accent, progress: easeOutCubic(progress(lt, 1.5 + i * 0.4, 2.4 + i * 0.4)), maxWidth: cw * 0.85, ...(t.fmt ? { format: t.fmt } : {}) })
    drawText(env, t.label, 0, ch * 0.28, { size: s(21), color: env.theme.textMuted, align: 'center', baseline: 'middle' }, { maxWidth: cw * 0.92, minSize: s(12) })
    env.ctx.restore()
  })
  footnote(c, local ? `From your own ${usageBrand(stats.localCopilot)} usage. It never left this device.` : 'Co-authored commits are detected from commit trailers', rv(lt, 2.5))
}

/* ------------------------------------------------- copilot (your export) */
/** Opener of the Copilot-only cut: who, which year, and the headline count. */
function copilotOpen(c: SceneCtx): void {
  const usage = c.stats.localCopilot
  if (!usage) return
  const { env, L, lt, stats } = c
  const { ctx, theme } = env
  const s = S(L)
  const b = body(L)
  const isWide = wide(L)
  const high = localHighlights(usage)
  drawConfetti(env, lt, c.seed + 7, { kind: 'twinkle', count: 34, origin: { x: L.full.w / 2, y: L.full.h / 2 }, area: L.full, colors: [theme.accent, '#ffffff', theme.accentSoft], loop: true })

  const ax = isWide ? b.x + b.w * 0.24 : b.x + b.w / 2
  const ay = isWide ? b.y + b.h / 2 - s(20) : b.y + b.h * (L.tall ? 0.17 : 0.18)
  const ar = s(isWide ? 130 : L.tall ? 120 : 84)
  const ap = Math.max(0.35, pop(lt, 0, 0.45))
  drawGlow(env, ax, ay, ar * 2.6, theme.accent, 0.14 * ap, 'gaussian')
  ctx.save()
  ctx.translate(ax, ay)
  ctx.scale(Math.max(0.001, ap), Math.max(0.001, ap))
  drawAvatar(env, c.assets.avatar, 0, 0, ar, { ring: true, ringColor: theme.accent, monogram: stats.username })
  ctx.restore()
  sub(c, `@${stats.username}`, ax, ay + ar + s(52), s(isWide ? 44 : 50), 0.15, 'center', isWide ? b.w * 0.42 : b.w * 0.9, theme.text)

  const tx = isWide ? b.x + b.w * 0.56 : b.x + b.w / 2
  const al = isWide ? 'left' : 'center'
  const tw = isWide ? b.w * 0.44 : b.w
  const ty = isWide ? b.y + b.h / 2 - s(40) : b.y + b.h * (L.tall ? 0.58 : 0.57)
  const yearSize = s(isWide ? 230 : L.tall ? 200 : 160)
  headline(c, 'Your', tx, ty - yearSize * 0.62, s(isWide ? 70 : 72), 0.2, al, tw, theme.textMuted)
  const yp = pop(lt, 0.3, 0.55)
  ctx.save()
  ctx.translate(tx, ty)
  const sc = 0.6 + 0.4 * clamp(yp, 0, 1.2)
  ctx.scale(sc, sc)
  drawText(env, String(stats.year), 0, 0, { size: yearSize, weight: 800, color: theme.accent, align: al, baseline: 'middle', alpha: clamp(yp, 0, 1) }, { maxWidth: tw / sc })
  ctx.restore()
  headline(c, `with ${usageBrand(usage)}`, tx, ty + yearSize * 0.62, s(isWide ? 70 : 72), 0.55, al, tw)
  const cp = easeOutCubic(progress(lt, 1.2, 2.4))
  const pillY = ty + yearSize * 0.62 + s(60)
  drawPill(env, `${formatNumber(Math.round(high.prompts * cp))} ${plural(high.prompts, 'prompt')} · ${formatCompact(high.tokens * cp)} tokens`, tx, pillY, { size: s(isWide ? 30 : 28), weight: 700, align: isWide ? 'left' : 'center', alpha: rv(lt, 1.1, 0.4), dot: theme.accent, maxWidth: tw })
}

/** Where the prompts went: app, CLI and VS Code, busiest first. */
function copilotSurfaces(c: SceneCtx): void {
  const usage = c.stats.localCopilot
  const list = usage ? activeSurfaces(usage) : []
  const top = list[0]
  if (!top) return
  const { env, L, lt } = c
  const s = S(L)
  const b = body(L)
  const isWide = wide(L)
  const colorOf = (i: number): string => env.theme.chart[i % env.theme.chart.length] ?? env.theme.accent
  const segs = list.map((m, i) => ({ value: Math.max(0.0001, m.share), color: colorOf(i), label: m.label }))
  const rest = 1 - list.reduce((a, m) => a + m.share, 0)
  if (rest > 0.01) segs.push({ value: rest, color: withAlpha(env.theme.textMuted, 0.5), label: 'Other' })
  const dr = Math.min(isWide ? b.h * 0.42 : b.w * 0.3, isWide ? b.w * 0.22 : b.h * 0.19)
  const cx = isWide ? b.x + b.w * 0.24 : b.x + b.w / 2
  const cy = isWide ? b.y + b.h / 2 : b.y + dr + s(30)
  drawDonut(env, segs, cx, cy, dr, { thickness: dr * 0.34, progress: easeOutCubic(progress(lt, 0, 1.4)), gap: 0.012, roundCaps: false })
  drawText(env, formatPercent(top.share, 0), cx, cy, { size: dr * 0.5, weight: 800, align: 'center', baseline: 'middle', alpha: clamp(pop(lt, 1.2, 0.5), 0, 1) }, { maxWidth: dr * 1.2 })
  const tx = isWide ? b.x + b.w * 0.5 : b.x
  const tw = isWide ? b.w * 0.5 : b.w
  const al = isWide ? 'left' : 'center'
  const ax = isWide ? tx : tx + tw / 2
  const ty = isWide ? b.y + b.h * 0.14 : cy + dr + s(120)
  eyebrow(c, 'YOUR HOME BASE', ax, ty - s(92), 1.0, al)
  headline(c, top.label, ax, ty + s(24), s(isWide ? 100 : 112), 1.2, al, tw, colorOf(0))
  sub(c, `${formatNumber(top.prompts)} ${plural(top.prompts, 'prompt')} · ${formatNumber(top.sessions)} ${plural(top.sessions, 'session')}`, ax, ty + s(100), s(28), 1.5, al, tw)
  const barsTop = ty + s(150)
  const rect: Rect = { x: tx, y: barsTop, w: tw, h: Math.min(b.y + b.h - barsTop, list.length * s(120)) }
  const items = list.map((m, i) => ({ label: m.label, value: m.share, color: colorOf(i), valueLabel: formatPercent(m.share, 0) }))
  drawBars(env, items, rect, { orientation: 'horizontal', progress: easeOutCubic(progress(lt, 1.6, 3.0)), stagger: 0.6, labelSize: s(26), showValues: true, gap: 0.5, radius: 0.5, max: Math.max(0.01, top.share) })
  const tokens = list.reduce((a, m) => a + m.tokens, 0)
  footnote(c, `${formatCompact(tokens)} tokens across ${list.length} surfaces`, rv(lt, 2.4))
}

/** The model leaderboard, by calls. */
function copilotModels(c: SceneCtx): void {
  const usage = c.stats.localCopilot
  const m = usage ? modelsModel(usage, 5) : null
  if (!m) return
  const { env, L, lt } = c
  const s = S(L)
  const b = body(L)
  const isWide = wide(L)
  const al = isWide ? 'left' : 'center'
  const tx = isWide ? b.x : b.x + b.w / 2
  const tw = isWide ? b.w * 0.46 : b.w
  const rowH = s(isWide ? 118 : L.tall ? 132 : 104)
  const barsH = m.rows.length * rowH
  const textH = s(isWide ? 300 : 305)
  const shift = isWide ? 0 : vShift(L, b, textH + barsH, 160)
  const ty = isWide ? b.y + b.h / 2 - s(110) : b.y + shift + s(110)
  eyebrow(c, 'YOUR GO-TO MODEL', tx, ty - s(86), 0.2, al)
  headline(c, m.top.label, tx, ty + s(8), s(isWide ? 84 : 96), 0.4, al, tw, env.theme.accent)
  sub(c, `${formatPercent(m.top.share, 0)} of ${formatCompact(m.calls)} model calls`, tx, ty + s(92), s(30), 0.8, al, tw, env.theme.text)
  sub(c, `${formatNumber(m.count)} ${plural(m.count, 'model')} in your rotation`, tx, ty + s(138), s(26), 1.0, al, tw)
  const stackY = ty + s(190)
  const rect: Rect = isWide
    ? { x: b.x + b.w * 0.52, y: b.y + (b.h - barsH) / 2, w: b.w * 0.48, h: barsH }
    : { x: b.x, y: stackY, w: b.w, h: Math.max(s(200), Math.min(barsH, b.y + b.h - stackY)) }
  const items = m.rows.map((r) => ({ label: r.label, value: r.calls, valueLabel: formatCompact(r.calls) }))
  drawBars(env, items, rect, { orientation: 'horizontal', progress: easeOutCubic(progress(lt, 0.9, 2.4)), stagger: 0.7, labelSize: s(26), showValues: true, gap: 0.5, radius: 0.5, max: Math.max(1, m.top.calls) })
  footnote(c, `${formatCompact(m.tokens)} tokens moved through your models`, rv(lt, 2.2))
}

/* ------------------------------------------------------------ archetype */
function archetype(c: SceneCtx): void {
  const { env, L, lt, stats } = c
  const s = S(L)
  const b = body(L)
  const a = stats.archetype
  const isWide = wide(L)
  const cx = isWide ? b.x + b.w * 0.5 : b.x + b.w / 2
  const reveal = 1.6
  const rp = pop(lt, reveal, 0.7)
  const pre = progress(lt, 0, reveal)
  if (lt < reveal) {
    const pulse = 0.5 + 0.5 * Math.sin(lt * 9)
    drawGlow(env, cx, b.y + b.h / 2, s(260) * (0.5 + pre), env.theme.accent, 0.15 + 0.35 * pre * (0.6 + 0.4 * pulse), 'gaussian')
    drawText(env, 'Your developer archetype is…', cx, b.y + b.h / 2, { size: s(isWide ? 54 : 58), weight: 700, align: 'center', baseline: 'middle', alpha: rv(lt, 0.1, 0.5) * (1 - progress(lt, reveal - 0.2, reveal)) }, { maxWidth: b.w })
    return
  }
  const ev = a.evidence.slice(0, 3)
  const evOff = s(isWide ? 200 : 230)
  const rowH = s(isWide ? 76 : 96)
  const evGap = s(14)
  // Stacked layouts: centre the title + evidence block vertically (never above the original anchor).
  const baseTy = b.y + b.h * 0.3
  const stackH = s(165) + evOff + ev.length * rowH + Math.max(0, ev.length - 1) * evGap
  const ty = isWide ? baseTy : Math.min(baseTy + s(140), Math.max(baseTy, b.y + (b.h - stackH) / 2 + s(165)))
  drawGlow(env, cx, ty, s(isWide ? 300 : 420), env.theme.accent, 0.3 * easeOutCubic(progress(lt, reveal, reveal + 1)), 'gaussian')
  // Fan the confetti upward from the title so it never lands on the evidence rows below.
  drawConfetti(env, lt - reveal, c.seed + 5, { kind: 'burst', count: 64, origin: { x: cx, y: ty - s(10) }, arc: { center: -Math.PI / 2, half: 1.35 }, spread: 900, gravity: 1100, colors: env.theme.chart, duration: 1.9 })
  eyebrow(c, 'YOU ARE', cx, ty - s(150), reveal + 0.1, 'center')
  env.ctx.save()
  env.ctx.translate(cx, ty)
  const sc = 0.55 + 0.45 * clamp(rp, 0, 1.12)
  env.ctx.scale(sc, sc)
  drawText(env, a.title, 0, 0, { size: s(isWide ? 130 : 138), weight: 800, color: env.theme.accent, align: 'center', baseline: 'middle', alpha: clamp(rp, 0, 1) }, { maxWidth: (b.w * 0.96) / sc, minSize: s(40) })
  env.ctx.restore()
  sub(c, a.tagline, cx, ty + s(110), s(isWide ? 36 : 38), reveal + 0.5, 'center', b.w * 0.92, env.theme.text)
  const evTop = ty + evOff
  ev.forEach((line, i) => {
    const pp = rv(lt, reveal + 1.0 + i * 0.4, 0.5)
    const w = Math.min(b.w, s(isWide ? 1100 : 940))
    const r: Rect = { x: cx - w / 2 + (1 - pp) * s(50), y: evTop + i * (rowH + evGap), w, h: rowH }
    env.ctx.save()
    env.ctx.globalAlpha = pp
    drawCard(env, r, { radius: s(20) })
    fillRoundRect(env.ctx, { x: r.x + s(22), y: r.y + r.h / 2 - s(9), w: s(18), h: s(18) }, s(5), env.theme.accent)
    drawText(env, line, r.x + s(60), r.y + r.h / 2, { size: s(26), align: 'left', baseline: 'middle' }, { maxWidth: r.w - s(90), minSize: s(14) })
    env.ctx.restore()
  })
}

/* ---------------------------------------------------------------- outro */
function copilotSummary(usage: NonNullable<WrappedStats['localCopilot']>): { v: string; label: string }[] {
  const high = localHighlights(usage)
  const models = modelsModel(usage)
  return [
    { v: formatCompact(high.prompts), label: 'prompts' },
    { v: formatCompact(high.tokens), label: 'tokens' },
    { v: models ? formatNumber(models.count) : '—', label: 'models used' },
    { v: formatNumber(high.activeDays), label: 'active days' },
  ]
}

function outro(c: SceneCtx): void {
  const { env, L, lt, stats } = c
  const s = S(L)
  const b = body(L)
  const isWide = wide(L)
  drawConfetti(env, lt, c.seed + 21, { kind: 'fall', count: 60, area: L.full, colors: env.theme.chart, duration: 4, loop: true })
  const lp = pop(lt, 0.2, 0.6)
  const topLang = stats.languages[0]
  const local = c.kind === 'copilot' ? stats.localCopilot : undefined
  const sum: { v: string; label: string }[] = local
    ? copilotSummary(local)
    : [
        { v: formatCompact(stats.totals.contributions.value), label: 'contributions' },
        { v: formatCompact(stats.totals.commits.value), label: 'commits' },
        { v: `${stats.calendar.longestStreak.days}d`, label: 'best streak' },
        { v: topLang?.name ?? '—', label: 'top language' },
      ]
  // One centred stack (logo, hashtag, handle, [stats], CTA, URL) so the pill never collides with the URL and the block sits mid-frame.
  type Part = 'logo' | 'tag' | 'handle' | 'grid' | 'cta' | 'url'
  const parts: { id: Part; h: number; gap: number }[] = [
    { id: 'logo', h: isWide ? 150 : 116, gap: 0 },
    { id: 'tag', h: isWide ? 66 : 76, gap: 26 },
    { id: 'handle', h: 30, gap: 10 },
    ...(isWide ? [] : [{ id: 'grid' as const, h: L.tall ? 300 : 230, gap: 40 }]),
    { id: 'cta', h: 78, gap: isWide ? 44 : 52 },
    { id: 'url', h: 30, gap: 28 },
  ]
  const unit = s(1)
  const stackR: Rect = isWide ? { x: b.x + b.w * 0.5, y: b.y, w: b.w * 0.5, h: b.h } : b
  const need = parts.reduce((n, p) => n + p.h + p.gap, 0) * unit
  const k = Math.min(1, (stackR.h * 0.97) / need)
  let cursor = stackR.y + Math.max(0, (stackR.h - need * k) / 2)
  const at: Record<Part, { top: number; h: number }> = { logo: { top: 0, h: 0 }, tag: { top: 0, h: 0 }, handle: { top: 0, h: 0 }, grid: { top: 0, h: 0 }, cta: { top: 0, h: 0 }, url: { top: 0, h: 0 } }
  for (const p of parts) {
    cursor += p.gap * unit * k
    at[p.id] = { top: cursor, h: p.h * unit * k }
    cursor += p.h * unit * k
  }
  const mid = (p: Part): number => at[p].top + at[p].h / 2
  const rx = isWide ? b.x + b.w * 0.75 : b.x + b.w / 2
  const wTxt = isWide ? b.w * 0.46 : b.w

  const gridR: Rect = isWide ? { x: b.x, y: b.y + b.h * 0.1, w: b.w * 0.5, h: b.h * 0.8 } : { x: b.x, y: at.grid.top, w: b.w, h: at.grid.h }
  const gap = s(18) * (isWide ? 1 : k)
  const cw = (gridR.w - gap) / 2
  const ch = (gridR.h - gap) / 2
  sum.forEach((it, i) => {
    const pp = pop(lt, 0.2 + i * 0.18, 0.5)
    if (pp <= 0) return
    const r: Rect = { x: gridR.x + (i % 2) * (cw + gap), y: gridR.y + Math.floor(i / 2) * (ch + gap), w: cw, h: ch }
    env.ctx.save()
    env.ctx.translate(r.x + r.w / 2, r.y + r.h / 2)
    const sc = 0.7 + 0.3 * clamp(pp, 0, 1.15)
    env.ctx.scale(sc, sc)
    env.ctx.globalAlpha = clamp(pp, 0, 1)
    drawCard(env, { x: -r.w / 2, y: -r.h / 2, w: r.w, h: r.h }, { radius: s(24) })
    drawText(env, it.v, 0, -ch * 0.1, { size: Math.min(ch * 0.36, s(76)), weight: 800, color: env.theme.accent, align: 'center', baseline: 'middle' }, { maxWidth: cw * 0.86, minSize: s(20) })
    drawText(env, it.label, 0, ch * 0.28, { size: s(22), color: env.theme.textMuted, align: 'center', baseline: 'middle' }, { maxWidth: cw * 0.86, minSize: s(12) })
    env.ctx.restore()
  })
  env.ctx.save()
  env.ctx.translate(rx, mid('logo'))
  env.ctx.scale(Math.max(0.001, lp), Math.max(0.001, lp))
  drawLogo(env, 0, 0, at.logo.h * 0.95, { anchor: { x: 0.5, y: 0.5 } })
  env.ctx.restore()
  headline(c, brandConfig.hashtag, rx, mid('tag'), s(isWide ? 66 : 76) * k, 1.0, 'center', wTxt, env.theme.accent)
  sub(c, `@${stats.username} · ${stats.year}`, rx, mid('handle'), s(30) * k, 1.3, 'center', wTxt, env.theme.text)
  const cp = pop(lt, 1.5, 0.6)
  drawPill(env, 'Get yours →', rx, at.cta.top, { size: s(38) * k, weight: 800, align: 'center', alpha: clamp(cp, 0, 1), fill: env.theme.accent, color: env.theme.dark ? '#04120a' : '#ffffff', padX: s(40) * k, padY: s(20) * k, maxWidth: wTxt })
  sub(c, brandConfig.siteUrl.replace(/^https?:\/\//, ''), rx, mid('url'), s(30) * k, 1.9, 'center', wTxt, env.theme.text)
  void lerp
}

/* ---------------------------------------------------------------- years */
function years(c: SceneCtx): void {
  const m = yearsModel(c.stats)
  if (!m) return
  const { env, L, lt, stats } = c
  const { theme } = env
  const s = S(L)
  const b = body(L)
  const isWide = wide(L)
  const stacked = L.tall
  const al: 'left' | 'center' = stacked ? 'center' : 'left'
  const sel = m.selected >= 0 ? m.entries[m.selected] : undefined
  const sign = (n: number): string => (n >= 0 ? '+' : '−')
  const pills: string[] = [`Biggest year · ${m.peak.year} · ${formatNumber(m.peak.total)}`]
  if (sel && (m.delta || sel.year !== m.peak.year)) pills.push(m.delta ? `${stats.year} · ${sign(m.delta.pct)}${formatPercent(Math.abs(m.delta.pct), 0)} vs ${m.delta.previousYear}` : `${stats.year} · ${formatNumber(sel.total)}`)

  const hero: Rect = isWide ? { x: b.x, y: b.y, w: b.w * 0.34, h: b.h } : { x: b.x, y: b.y, w: b.w, h: b.h * (stacked ? 0.3 : 0.33) }
  const card: Rect = isWide
    ? { x: b.x + b.w * 0.38, y: b.y + s(6), w: b.w * 0.62, h: b.h - s(6) }
    : stacked
      ? { x: b.x, y: b.y + b.h * 0.33, w: b.w, h: b.h * 0.5 }
      : { x: b.x, y: b.y + b.h * 0.41, w: b.w, h: b.h * 0.59 }

  eyebrow(c, 'YOUR YEARS ON GITHUB', stacked ? b.x + b.w / 2 : b.x, b.y + s(14), 0.05, al)

  const numSize = s(isWide ? 240 : stacked ? 220 : 180)
  const nx = stacked ? b.x + b.w / 2 : b.x
  const ny = isWide ? b.y + b.h * 0.34 : stacked ? b.y + b.h * 0.14 : b.y + b.h * 0.19
  const countP = easeOutExpo(progress(lt, 0.1, 1.4))
  const slam = pop(lt, 1.35, 0.4)
  drawBigNumber(env, m.count, nx, ny, { size: numSize * (0.97 + 0.03 * clamp(slam, 0, 1.3)), weight: 800, align: al, baseline: 'middle', gradient: true, progress: countP, maxWidth: isWide ? hero.w : stacked ? b.w * 0.5 : b.w * 0.3, format: (n) => formatNumber(Math.round(n)) })

  const textX = isWide || stacked ? nx : b.x + b.w * 0.36
  const textW = isWide ? hero.w : stacked ? b.w : b.w * 0.64
  const lineY = isWide ? ny + numSize * 0.6 : stacked ? ny + numSize * 0.6 : ny - s(50)
  sub(c, `${plural(m.count, 'year')} on GitHub`, textX, lineY, s(isWide ? 42 : stacked ? 48 : 46), 0.9, al, textW, theme.text)
  sub(c, `since ${m.firstYear} · ${formatNumber(m.lifetime)} contributions`, textX, lineY + s(isWide ? 54 : stacked ? 56 : 50), s(isWide ? 26 : stacked ? 30 : 26), 1.15, al, textW)

  const cardP = rv(lt, 0.05, 0.5)
  env.ctx.save()
  env.ctx.globalAlpha = cardP
  drawCard(env, card, { radius: s(28) })
  env.ctx.restore()
  const pad = s(isWide ? 36 : 30)
  drawText(env, 'CONTRIBUTIONS PER YEAR', card.x + pad, card.y + pad + s(8), { size: s(20), weight: 600, family: 'mono', color: theme.textMuted, align: 'left', baseline: 'middle', alpha: rv(lt, 0.2, 0.4) }, { maxWidth: card.w - pad * 2 })
  const capH = s(44)
  const chart: Rect = { x: card.x + pad, y: card.y + pad + capH, w: card.w - pad * 2, h: card.h - pad * 2 - capH }
  drawYearsChart(env, m, chart, { progress: progress(lt, 0.3, 2.2), callouts: rv(lt, 1.95, 0.5), labelSize: s(isWide ? 23 : 22), unit: s(1) })

  const pillSize = s(isWide ? 27 : stacked ? 32 : 26)
  const pillGap = s(isWide ? 18 : stacked ? 16 : 12)
  const pillH = pillSize * 1.8
  const pillTop = isWide ? b.y + b.h * 0.7 : stacked ? card.y + card.h + s(40) : lineY + s(80)
  pills.forEach((text, i) => {
    const p = clamp(pop(lt, 2.0 + i * 0.25, 0.5), 0, 1)
    const y = pillTop + i * (pillH + pillGap) + (1 - p) * s(18)
    drawPill(env, text, textX, y, { size: pillSize, weight: 700, align: al, alpha: p, dot: i === 0 ? theme.text : theme.accent, maxWidth: textW })
  })
}

/* ---------------------------------------------------------------- boost */
function drawRuns(env: DrawEnv, runs: { text: string; color: string }[], x: number, y: number, size: number, maxW: number, gap: number, alpha: number): void {
  const widths = runs.map((r) => measureText(env, r.text, { size, weight: 700 }))
  const total = widths.reduce((a, w) => a + w, 0) + gap * (runs.length - 1)
  const k = total > maxW && total > 0 ? maxW / total : 1
  let cx = x
  runs.forEach((r, i) => {
    drawText(env, r.text, cx, y, { size: size * k, weight: 700, color: r.color, align: 'left', baseline: 'middle', alpha })
    cx += (widths[i] ?? 0) * k + gap * k
  })
}

function boost(c: SceneCtx): void {
  const bm = boostModel(c.stats)
  if (!bm) return
  const { env, L, lt } = c
  const { theme, ctx } = env
  const s = S(L)
  const b = body(L)
  const isWide = wide(L)
  const square = !isWide && !L.tall
  const added = addedColor(theme)
  const removed = removedColor(theme)
  const social = bm.reactions !== null || bm.discussions !== null
  type Id = 'priv' | 'lines' | 'pr' | 'reviews' | 'social'
  const has: Record<Id, boolean> = { priv: bm.privateContributions !== null, lines: bm.lines !== null, pr: bm.pr !== null, reviews: bm.reviews !== null, social }
  const spec: { weight: number; items: { id: Id; w: number }[] }[] = isWide
    ? [
        { weight: 0.45, items: [{ id: 'priv', w: 0.34 }, { id: 'lines', w: 0.66 }] },
        { weight: 0.55, items: [{ id: 'pr', w: 0.4 }, { id: 'reviews', w: 0.34 }, { id: 'social', w: 0.26 }] },
      ]
    : square
      ? [
          { weight: 0.27, items: [{ id: 'priv', w: 0.5 }, { id: 'social', w: 0.5 }] },
          { weight: 0.25, items: [{ id: 'lines', w: 1 }] },
          { weight: 0.48, items: [{ id: 'pr', w: 0.5 }, { id: 'reviews', w: 0.5 }] },
        ]
      : [
          { weight: 0.15, items: [{ id: 'priv', w: 1 }] },
          { weight: 0.235, items: [{ id: 'lines', w: 1 }] },
          { weight: 0.235, items: [{ id: 'pr', w: 1 }] },
          { weight: 0.25, items: [{ id: 'reviews', w: 1 }] },
          { weight: 0.13, items: [{ id: 'social', w: 1 }] },
        ]
  const rows = spec.map((r) => ({ weight: r.weight, items: r.items.filter((i) => has[i.id]) })).filter((r) => r.items.length > 0)

  eyebrow(c, 'THE EXACT NUMBERS', b.x, b.y + s(14), 0.05)
  drawPill(env, 'Boost', b.x + b.w, b.y + s(1), { size: s(21), weight: 700, align: 'right', alpha: rv(lt, 0.15, 0.4), dot: theme.accent })

  const gap = s(isWide ? 22 : square ? 20 : 16)
  const area: Rect = { x: b.x, y: b.y + s(isWide || square ? 64 : 56), w: b.w, h: b.h - s(isWide || square ? 64 : 56) }
  const maxRow = s(isWide ? 400 : 360)
  const rowRects = splitRect(area, rows.map((r) => r.weight), gap, 'y')
  const pad = s(28)
  let order = 0

  const label = (text: string, x: number, y: number, w: number, at: number, align: 'left' | 'right' = 'left'): void => {
    drawText(env, text, x, y, { size: s(20), weight: 600, family: 'mono', color: theme.textMuted, align, baseline: 'middle', alpha: rv(lt, at + 0.1, 0.4) }, { maxWidth: w, minSize: s(13) })
  }
  const countP = (at: number, a = 0.15, d = 1.1): number => easeOutCubic(progress(lt, at + a, at + a + d))

  const paint: Record<Id, (r: Rect, at: number) => void> = {
    priv: (r, at) => {
      label('PRIVATE CONTRIBUTIONS', r.x + pad, r.y + pad + s(6), r.w - pad * 2, at)
      drawBigNumber(env, bm.privateContributions ?? 0, r.x + pad, r.y + r.h * 0.66, { size: Math.min(r.h * 0.46, s(124)), weight: 800, align: 'left', baseline: 'middle', gradient: true, progress: countP(at, 0.15, 1.2), maxWidth: r.w - pad * 2, format: (n) => formatNumber(Math.round(n)) })
    },
    lines: (r, at) => {
      const ln = bm.lines
      if (!ln) return
      label('LINES OF CODE', r.x + pad, r.y + pad + s(6), r.w * 0.5, at)
      if (ln.added !== null && ln.deleted !== null) {
        const net = ln.added - ln.deleted
        label(`NET ${net >= 0 ? '+' : '−'}${formatNumber(Math.abs(net))}`, r.x + r.w - pad, r.y + pad + s(6), r.w * 0.4, at + 1.0, 'right')
      }
      const nSize = Math.min(r.h * 0.26, s(80))
      const numY = r.y + r.h * 0.39
      const half = (r.w - pad * 2) / 2
      if (ln.deleted !== null) {
        drawBigNumber(env, ln.deleted, r.x + pad, numY, { size: nSize, weight: 800, align: 'left', baseline: 'middle', color: removed, progress: countP(at, 0.15, 1.2), maxWidth: half * 0.94, format: (n) => `−${formatNumber(Math.round(n))}` })
        label('REMOVED', r.x + pad, numY + nSize * 0.78, half, at + 0.3)
      }
      if (ln.added !== null) {
        drawBigNumber(env, ln.added, r.x + r.w - pad, numY, { size: nSize, weight: 800, align: 'right', baseline: 'middle', color: added, progress: countP(at, 0.15, 1.2), maxWidth: half * 0.94, format: (n) => `+${formatNumber(Math.round(n))}` })
        label('ADDED', r.x + r.w - pad, numY + nSize * 0.78, half, at + 0.3, 'right')
      }
      const barH = Math.max(s(14), Math.min(r.h * 0.11, s(26)))
      const by = r.y + r.h - pad - barH
      const cx = r.x + r.w / 2
      const full = Math.max(ln.added ?? 0, ln.deleted ?? 0, 1)
      const grow = easeOutCubic(progress(lt, at + 0.35, at + 1.45))
      fillRoundRect(ctx, { x: r.x + pad, y: by, w: r.w - pad * 2, h: barH }, barH / 2, withAlpha(theme.text, theme.dark ? 0.08 : 0.07))
      const gapC = s(3)
      const dl = ((ln.deleted ?? 0) / full) * (half - gapC) * grow
      const al = ((ln.added ?? 0) / full) * (half - gapC) * grow
      if (dl > 0.5) fillRoundRect(ctx, { x: cx - gapC - dl, y: by, w: dl, h: barH }, [barH / 2, Math.min(barH / 4, 4), Math.min(barH / 4, 4), barH / 2], removed)
      if (al > 0.5) fillRoundRect(ctx, { x: cx + gapC, y: by, w: al, h: barH }, [Math.min(barH / 4, 4), barH / 2, barH / 2, Math.min(barH / 4, 4)], added)
      fillRoundRect(ctx, { x: cx - s(1.5), y: by - s(6), w: s(3), h: barH + s(12) }, s(1.5), withAlpha(theme.text, 0.55))
    },
    pr: (r, at) => {
      const pr = bm.pr
      if (!pr) return
      label('BIGGEST PULL REQUEST', r.x + pad, r.y + pad + s(6), r.w - pad * 2, at)
      const bottomH = s(isWide ? 96 : 90)
      const titleRect: Rect = { x: r.x + pad, y: r.y + pad + s(30), w: r.w - pad * 2, h: Math.max(s(40), r.h - pad * 2 - s(30) - bottomH) }
      const tp = rv(lt, at + 0.2, 0.5)
      drawTextBlock(env, pr.title, titleRect, { size: s(isWide ? 40 : 38), weight: 800, align: 'left', alpha: tp }, { maxLines: 3, lineHeight: 1.15, minSize: s(28), valign: 'top' })
      if (pr.repo) drawText(env, pr.repo, r.x + pad, r.y + r.h - pad - s(46), { size: s(22), weight: 500, family: 'mono', color: theme.textMuted, align: 'left', baseline: 'middle', alpha: rv(lt, at + 0.4, 0.4) },       { maxWidth: r.w - pad * 2, minSize: s(18) })
      const runs = [{ text: `+${formatNumber(pr.additions)}`, color: added }, { text: `−${formatNumber(pr.deletions)}`, color: removed }, ...(pr.changedFiles > 0 ? [{ text: `${formatNumber(pr.changedFiles)} ${plural(pr.changedFiles, 'file')}`, color: theme.textMuted }] : [])]
      drawRuns(env, runs, r.x + pad, r.y + r.h - pad - s(10), s(isWide ? 28 : 27), r.w - pad * 2, s(20), rv(lt, at + 0.55, 0.4))
    },
    reviews: (r, at) => {
      const rv2 = bm.reviews
      if (!rv2) return
      label('REVIEWS', r.x + pad, r.y + pad + s(6), r.w * 0.4, at)
      label(`${formatNumber(rv2.total)} TOTAL`, r.x + r.w - pad, r.y + pad + s(6), r.w * 0.4, at + 0.2, 'right')
      const colors = [added, theme.dark ? accents.orange.soft : accents.orange.deep, theme.dark ? accents.blue.main : accents.blue.deep]
      const rowsData = [
        { name: 'Approved', v: rv2.approved, color: colors[0] ?? added },
        { name: 'Changes requested', v: rv2.changesRequested, color: colors[1] ?? added },
        { name: 'Commented', v: rv2.commented, color: colors[2] ?? added },
      ].filter((x): x is { name: string; v: number; color: string } => x.v !== null)
      const top = r.y + pad + s(36)
      const slot = Math.min(s(96), (r.y + r.h - pad * 0.8 - top) / Math.max(1, rowsData.length))
      const max = Math.max(1, ...rowsData.map((x) => x.v))
      const barH = Math.min(s(18), slot * 0.2)
      const nameSize = Math.min(s(24), slot * 0.46)
      rowsData.forEach((row, i) => {
        const p = rv(lt, at + 0.2 + i * 0.12, 0.45)
        const y = top + i * slot
        const g = easeOutCubic(progress(lt, at + 0.3 + i * 0.12, at + 1.3 + i * 0.12))
        const ty = y + slot * 0.28
        drawText(env, row.name, r.x + pad, ty, { size: nameSize, weight: 500, color: theme.text, align: 'left', baseline: 'middle', alpha: p }, { maxWidth: (r.w - pad * 2) * 0.68, minSize: s(14) })
        drawBigNumber(env, row.v, r.x + r.w - pad, ty, { size: nameSize * 1.35, weight: 800, align: 'right', baseline: 'middle', color: theme.text, progress: countP(at, 0.3 + i * 0.12, 1.0), alpha: p, maxWidth: (r.w - pad * 2) * 0.3, format: (n) => formatNumber(Math.round(n)) })
        const by = y + slot * 0.62
        fillRoundRect(ctx, { x: r.x + pad, y: by, w: r.w - pad * 2, h: barH }, barH / 2, withAlpha(theme.text, theme.dark ? 0.08 : 0.07))
        const w = Math.max(barH, (r.w - pad * 2) * (row.v / max) * g)
        if (g > 0.01) fillRoundRect(ctx, { x: r.x + pad, y: by, w, h: barH }, barH / 2, row.color)
      })
    },
    social: (r, at) => {
      const items: { v: number; text: string }[] = []
      if (bm.reactions !== null) items.push({ v: bm.reactions, text: 'reactions received' })
      if (bm.discussions) {
        const d = bm.discussions
        if (d.answered !== null && d.answered > 0) items.push({ v: d.answered, text: 'discussions answered' })
        else if (d.started !== null && d.started > 0) items.push({ v: d.started, text: 'discussions started' })
      }
      const horizontal = r.w >= r.h * 1.9
      const padY = horizontal ? pad * 0.7 : pad
      const inner: Rect = { x: r.x + pad, y: r.y + padY, w: r.w - pad * 2, h: r.h - padY * 2 }
      const cells = splitRect(inner, items.map(() => 1), s(horizontal ? 30 : 18), horizontal ? 'x' : 'y')
      const capSize = s(22)
      items.forEach((it, i) => {
        const cell = cells[i]
        if (!cell) return
        const p = rv(lt, at + 0.15 + i * 0.15, 0.5)
        const nSize = Math.min(cell.h - capSize * 1.25, s(84))
        const blockH = nSize * 1.05 + capSize * 1.2
        const top = cell.y + Math.max(0, (cell.h - blockH) / 2)
        drawBigNumber(env, it.v, cell.x, top + nSize * 0.53, { size: nSize, weight: 800, align: 'left', baseline: 'middle', color: theme.text, progress: countP(at, 0.2 + i * 0.15, 1.1), alpha: p, maxWidth: cell.w, format: (n) => formatNumber(Math.round(n)) })
        drawText(env, it.text, cell.x, top + nSize * 1.05 + capSize * 0.6, { size: capSize, weight: 500, color: theme.textMuted, align: 'left', baseline: 'middle', alpha: p }, { maxWidth: cell.w, minSize: s(13) })
      })
    },
  }

  const reviewRows = bm.reviews ? [bm.reviews.approved, bm.reviews.changesRequested, bm.reviews.commented].filter((v) => v !== null).length : 0
  const reviewsCap = pad * 1.8 + s(36) + reviewRows * s(96)
  let cursor = area.y
  rows.forEach((row, ri) => {
    const rect = rowRects[ri]
    if (!rect) return
    const h = Math.min(rect.h, maxRow, !isWide && !square && row.items.some((i) => i.id === 'reviews') ? reviewsCap : Infinity)
    const cols = splitRect({ x: rect.x, y: cursor, w: rect.w, h }, row.items.map((i) => i.w), gap, 'x')
    cursor += h + gap
    row.items.forEach((item, ci) => {
      const r = cols[ci]
      if (!r) return
      const at = 0.1 + order * 0.18
      order++
      const p = rv(lt, at, 0.5)
      if (p <= 0.001) return
      ctx.save()
      ctx.globalAlpha *= clamp(p, 0, 1)
      ctx.translate(0, (1 - clamp(p, 0, 1)) * s(34))
      drawCard(env, r, { radius: s(24) })
      paint[item.id](r, at)
      ctx.restore()
    })
  })
}

export const SCENE_DRAW: Record<SceneId, (c: SceneCtx) => void> = {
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








