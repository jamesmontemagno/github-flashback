import { type Layout, type Rect, type RenderEnv, drawBigNumber, drawChip, drawMascot, drawText, drawTextBlock, fillRoundRect, formatNumber, splitRect, withAlpha } from '../../render/index.ts'
import { COPILOT_SURFACE_LABELS } from '../../copilotCli/types.ts'
import { usageBrand } from '../../copilotCli/blend.ts'
import { type MainCopilotSurface, type ModelRow, type ModelsModel, type SurfaceModel, MAIN_COPILOT_SURFACES, modelsModel, surfaceModel } from '../../copilotCli/mediaModel.ts'
import { formatCompact, hourLabel, plural } from '../../stats/format.ts'
import type { WrappedStats } from '../../stats/types.ts'
import { cachedPearlMascot } from '../assets.ts'
import { type ChipSpec, type Frame, type RankRow, beginFrame, caption, drawRankRows, eyebrow, flowChips, panel } from './kit.ts'

/** Cards built from the visitor's own Copilot export. Without one they draw a designed prompt, so a render never throws. */

const pct = (share: number): string => (share > 0 && share < 0.005 ? '<1%' : `${Math.round(share * 100)}%`)

function fallback(fr: Frame, title: string, brand: 'Copilot' | 'AI'): void {
  const { env, body, theme, f } = fr
  const orbS = Math.min(body.w * 0.5, body.h * 0.5)
  drawMascot(env, 'pearl', body.x + body.w - orbS * 0.5, body.y + orbS * 0.5, orbS, { image: cachedPearlMascot(), glow: 1 })
  const w = body.w * (fr.landscape ? 0.6 : 0.96)
  eyebrow(fr, `Your year with ${brand}`, body.x, body.y + f(12), w)
  drawTextBlock(env, title, { x: body.x, y: body.y + f(40) + (fr.landscape ? 0 : orbS * 0.9), w, h: f(200) }, { size: f(64), weight: 780 }, { lineHeight: 1.05, maxLines: 3, minSize: f(30) })
  drawTextBlock(env, brand === 'Copilot' ? 'Add your Copilot export on the first page to unlock this card.' : 'Add your AI usage on the first page to unlock this card.', { x: body.x, y: body.y + f(260) + (fr.landscape ? 0 : orbS * 0.9), w, h: f(120) }, { size: f(30), weight: 520, color: theme.textMuted }, { lineHeight: 1.3, maxLines: 3, minSize: f(18) })
}

/** Height a flowed chip block will take, so the content above can be laid out around it. */
function chipsHeight(fr: Frame, chips: readonly ChipSpec[], maxW: number, size: number): number {
  const gap = size * 0.55
  const h = size * 1.8
  let cx = 0
  let rows = chips.length > 0 ? 1 : 0
  for (const c of chips) {
    const w = drawChip(fr.env, c.text, 0, 0, { size, dot: c.dot, maxWidth: maxW, alpha: 0 }).w
    if (cx > 0 && cx + w > maxW) {
      cx = 0
      rows++
    }
    cx += w + gap
  }
  return rows === 0 ? 0 : rows * h + (rows - 1) * gap
}

interface HeroContent {
  eyebrow: string
  /** Optional line of large type under the eyebrow (the model name). */
  title?: string
  value: number
  format?: (n: number) => string
  unit: string
  note?: string
  chips: ChipSpec[]
}

function hero(fr: Frame, c: HeroContent, rect: Rect, numSize: number): void {
  const { env, theme, f } = fr
  panel(fr, rect, f(36))
  const pad = Math.min(f(36), rect.w * 0.07)
  const x = rect.x + pad
  const w = rect.w - pad * 2
  eyebrow(fr, c.eyebrow, x, rect.y + pad + f(10), w)
  let top = rect.y + pad + f(50)
  if (c.title) {
    const h = f(fr.landscape ? 92 : 150)
    drawTextBlock(env, c.title, { x, y: top, w, h }, { size: f(fr.landscape ? 54 : 80), weight: 780 }, { lineHeight: 1.04, maxLines: 2, minSize: f(30) })
    top += h + f(8)
  }
  const chipSize = f(22)
  const chipsH = chipsHeight(fr, c.chips, w, chipSize)
  const chipsY = rect.y + rect.h - pad - chipsH
  if (c.chips.length > 0) flowChips(fr, c.chips, x, chipsY, w, chipSize)
  const noteH = c.note ? f(52) : 0
  const regionH = Math.max(0, chipsY - f(22) - top)
  const size = Math.max(f(40), Math.min(numSize, (regionH - noteH - f(10)) / 0.8))
  const stackH = size * 0.78 + noteH
  const base = top + Math.max(0, (regionH - stackH) / 2) + size * 0.78
  const num = drawBigNumber(env, c.value, x, base, { size, weight: 800, gradient: true, tabular: false, maxWidth: w * 0.62, format: c.format })
  drawText(env, c.unit, x + num.rect.w + f(16), base, { size: Math.min(f(40), size * 0.36), weight: 600, color: theme.textMuted }, { maxWidth: Math.max(f(60), w - num.rect.w - f(16)), minSize: f(18) })
  if (c.note) drawText(env, c.note, x, base + f(26) + f(26), { size: f(30), weight: 560, color: theme.textMuted }, { maxWidth: w, minSize: f(18) })
}

const modelRows = (fr: Frame, rows: readonly ModelRow[], top: ModelRow, offset = 0): RankRow[] =>
  rows.map((r, i) => ({ label: r.label, value: pct(r.share), frac: top.calls > 0 ? r.calls / top.calls : 0, color: fr.theme.chart[(i + offset) % fr.theme.chart.length] ?? fr.theme.accent }))

function modelsBlock(fr: Frame, m: SurfaceModel, rect: Rect): void {
  const head = fr.f(34)
  caption(fr, 'Top models', rect.x, rect.y + head / 2, { size: fr.f(21) })
  const first = m.models[0]
  if (!first) return
  drawRankRows(fr, modelRows(fr, m.models, first), { x: rect.x, y: rect.y + head, w: rect.w, h: Math.max(0, rect.h - head) }, { numbered: true })
}

/** 24 hourly bars with the peak hour lit, for "when you prompt". */
function hoursPanel(fr: Frame, m: SurfaceModel, rect: Rect, color: string): void {
  const { env, theme, f } = fr
  const { ctx } = env
  panel(fr, rect)
  const pad = Math.min(f(26), rect.h * 0.14)
  const head = f(22)
  caption(fr, 'When you prompt', rect.x + pad, rect.y + pad + head / 2, { size: head, maxWidth: rect.w * 0.55 })
  if (m.peakHour !== null) caption(fr, `Peak ${hourLabel(m.peakHour)}`, rect.x + rect.w - pad, rect.y + pad + head / 2, { size: head, align: 'right', color, maxWidth: rect.w * 0.4 })
  const labelH = f(26)
  const area: Rect = { x: rect.x + pad, y: rect.y + pad + head + f(18), w: rect.w - pad * 2, h: Math.max(0, rect.h - pad * 2 - head - f(18) - labelH) }
  if (area.h <= 0) return
  const max = Math.max(...m.hours, 1)
  const pitch = area.w / 24
  const bw = pitch * 0.66
  m.hours.forEach((n, h) => {
    const bh = n > 0 ? Math.max(bw * 0.7, area.h * (n / max)) : Math.max(f(4), bw * 0.3)
    const lit = h === m.peakHour
    const fill = n > 0 ? (lit ? color : withAlpha(color, 0.55)) : withAlpha(theme.text, theme.dark ? 0.12 : 0.1)
    fillRoundRect(ctx, { x: area.x + h * pitch + (pitch - bw) / 2, y: area.y + area.h - bh, w: bw, h: bh }, Math.min(bw / 2, bh / 2), fill)
  })
  const ticks: [number, string][] = [[0, '12a'], [6, '6a'], [12, '12p'], [18, '6p']]
  for (const [h, label] of ticks) caption(fr, label, area.x + h * pitch + pitch / 2, rect.y + rect.h - pad - labelH * 0.2, { size: f(19), align: 'center' })
}

const SURFACE_COLOR: Record<MainCopilotSurface, number> = { app: 0, cli: 1, vscode: 2 }

function surfaceChips(m: SurfaceModel, color: string): ChipSpec[] {
  const chips: ChipSpec[] = [{ text: `${formatNumber(m.sessions)} ${plural(m.sessions, 'session')}`, dot: color }]
  if (m.activeDays > 0) chips.push({ text: `${formatNumber(m.activeDays)} active ${plural(m.activeDays, 'day')}`, dot: color })
  if (m.tokens > 0) chips.push({ text: `${formatCompact(m.tokens)} tokens`, dot: color })
  return chips
}

export function drawCopilotSurface(id: MainCopilotSurface): (env: RenderEnv, stats: WrappedStats, L: Layout) => void {
  return (env, stats, L) => {
    const fr = beginFrame(env, stats, L, { dots: 0.3, scrim: 0.28 })
    const { body, f, theme } = fr
    const m = stats.localCopilot ? surfaceModel(stats.localCopilot, id) : null
    if (!m) {
      fallback(fr, `Your ${COPILOT_SURFACE_LABELS[id]} year`, 'Copilot')
      return
    }
    const color = theme.chart[SURFACE_COLOR[id]] ?? theme.accent
    const content: HeroContent = {
      eyebrow: m.label,
      value: m.prompts,
      unit: plural(m.prompts, 'prompt'),
      note: m.shared ? `${pct(m.share)} of your ${usageBrand(stats.localCopilot)} prompts` : `All of your ${usageBrand(stats.localCopilot)} prompts`,
      chips: surfaceChips(m, color),
    }
    const hasModels = m.models.length > 0
    if (fr.landscape) {
      const [l, r] = splitRect(body, [0.46, 0.54], f(30), 'x') as [Rect, Rect]
      hero(fr, content, l, f(120))
      const histH = hasModels ? r.h * 0.5 : r.h
      hoursPanel(fr, m, { x: r.x, y: r.y, w: r.w, h: histH }, color)
      if (hasModels) modelsBlock(fr, m, { x: r.x, y: r.y + histH + f(16), w: r.w, h: r.h - histH - f(16) })
      return
    }
    const gap = f(24)
    const heroH = body.h * (L.tall ? 0.36 : 0.4)
    hero(fr, content, { x: body.x, y: body.y, w: body.w, h: heroH }, f(L.tall ? 170 : 130))
    const histTop = body.y + heroH + gap
    const histH = hasModels ? body.h * (L.tall ? 0.25 : 0.26) : body.y + body.h - histTop
    hoursPanel(fr, m, { x: body.x, y: histTop, w: body.w, h: histH }, color)
    if (hasModels) modelsBlock(fr, m, { x: body.x, y: histTop + histH + gap, w: body.w, h: body.y + body.h - histTop - histH - gap })
  }
}

export function copilotSurfaceAlt(id: MainCopilotSurface): (stats: WrappedStats) => string {
  return (stats) => {
    const m = stats.localCopilot ? surfaceModel(stats.localCopilot, id) : null
    const label = COPILOT_SURFACE_LABELS[id]
    if (!m) return `${label} card for @${stats.username} in ${stats.year}: add your Copilot export to see it.`
    const parts = [`${formatNumber(m.prompts)} ${plural(m.prompts, 'prompt')} across ${formatNumber(m.sessions)} ${plural(m.sessions, 'session')}`]
    if (m.shared) parts.push(`${pct(m.share)} of all ${usageBrand(stats.localCopilot)} prompts`)
    if (m.peakHour !== null) parts.push(`busiest around ${hourLabel(m.peakHour)}`)
    const top = m.models[0]
    if (top) parts.push(`most-used model ${top.label}`)
    return `${label} for @${stats.username} in ${stats.year}: ${parts.join(', ')}.`
  }
}

function modelHero(fr: Frame, m: ModelsModel, rect: Rect, numSize: number): void {
  const chips: ChipSpec[] = [{ text: `${formatCompact(m.top.calls)} model calls`, dot: fr.theme.chart[0] }]
  if (m.top.tokens > 0) chips.push({ text: `${formatCompact(m.top.tokens)} tokens`, dot: fr.theme.chart[0] })
  if (m.count > 1) chips.push({ text: `${formatNumber(m.count)} models used`, dot: fr.theme.chart[0] })
  if (m.hydraFusionPrompts > 0) chips.push({ text: `${formatNumber(m.hydraFusionPrompts)} HydraFusion ${plural(m.hydraFusionPrompts, 'prompt')}`, dot: fr.theme.accent })
  if (m.fusionPicks > 0) chips.push({ text: `${formatNumber(m.fusionPicks)} Copilot Fusion ${plural(m.fusionPicks, 'pick')}`, dot: fr.theme.accent })
  if (m.autoPicks > 0) chips.push({ text: `${formatNumber(m.autoPicks)} Auto ${plural(m.autoPicks, 'pick')}`, dot: fr.theme.accent })
  hero(
    fr,
    { eyebrow: 'Most-used model', title: m.top.label, value: Math.max(1, Math.round(m.top.share * 100)), format: (n) => `${formatNumber(n)}%`, unit: 'of model calls', chips },
    rect,
    numSize,
  )
}

export function drawCopilotModels(env: RenderEnv, stats: WrappedStats, L: Layout): void {
  const fr = beginFrame(env, stats, L, { dots: 0.3, scrim: 0.28 })
  const { body, f } = fr
  const m = stats.localCopilot ? modelsModel(stats.localCopilot) : null
  if (!m) {
    fallback(fr, 'Your models', 'AI')
    return
  }
  const rest = m.rows.slice(1)
  const rows = modelRows(fr, rest, m.top, 1)
  if (fr.landscape) {
    if (rest.length === 0) {
      modelHero(fr, m, body, f(140))
      return
    }
    const [left, right] = splitRect(body, [0.5, 0.5], f(30), 'x') as [Rect, Rect]
    modelHero(fr, m, left, f(110))
    drawRankRows(fr, rows, { x: right.x, y: right.y + f(6), w: right.w, h: Math.min(right.h - f(12), rows.length * f(160)) }, { numbered: true, startRank: 2 })
    return
  }
  const gap = f(26)
  const heroH = rest.length === 0 ? body.h : body.h * (L.tall ? 0.46 : L.orientation === 'square' ? 0.52 : 0.45)
  modelHero(fr, m, { x: body.x, y: body.y, w: body.w, h: heroH }, f(L.orientation === 'square' ? 110 : 150))
  if (rest.length > 0) drawRankRows(fr, rows, { x: body.x, y: body.y + heroH + gap, w: body.w, h: Math.min(body.h - heroH - gap, rows.length * f(160)) }, { numbered: true, startRank: 2 })
}

export function copilotModelsAlt(stats: WrappedStats): string {
  const m = stats.localCopilot ? modelsModel(stats.localCopilot) : null
  if (!m) return `Models card for @${stats.username} in ${stats.year}: add your AI usage to see it.`
  const routing = [
    m.hydraFusionPrompts > 0 ? ` HydraFusion ran ${formatNumber(m.hydraFusionPrompts)} multi-model ${plural(m.hydraFusionPrompts, 'prompt')}.` : '',
    m.fusionPicks > 0 ? ` Copilot Fusion picked the model ${formatNumber(m.fusionPicks)} ${plural(m.fusionPicks, 'time')}.` : '',
    m.autoPicks > 0 ? ` Auto picked the model ${formatNumber(m.autoPicks)} ${plural(m.autoPicks, 'time')}.` : '',
  ].join('')
  return `Your ${usageBrand(stats.localCopilot)} models for @${stats.username} in ${stats.year}: ${m.rows.map((r, i) => `${i + 1}. ${r.label} (${pct(r.share)})`).join(', ')}.${routing}`
}

export { MAIN_COPILOT_SURFACES }
