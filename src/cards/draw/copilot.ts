import { type Layout, type Rect, type RenderEnv, drawMascot, drawText, drawTextBlock, formatNumber, splitRect } from '../../render/index.ts'
import { localCopilotLines, localHighlights } from '../../copilotCli/blend.ts'
import { copilotLine, formatStatNumber } from '../../stats/copy.ts'
import { formatCompact, formatList } from '../../stats/format.ts'
import type { Stat, WrappedStats } from '../../stats/types.ts'
import { type Frame, beginFrame, bigStat, eyebrow, known, panel, statLabel, tileHeader } from './kit.ts'

interface Metric {
  label: string
  stat?: Stat<number>
  value?: number
  /** Pre-formatted big text, e.g. "12.4M" or a model name. Wins over `value`. */
  text?: string
  note?: string
}

function localMetrics(stats: WrappedStats): Metric[] {
  const c = stats.copilot
  const h = localHighlights(stats.localCopilot!)
  const agentPrs = known(c.codingAgentPrs) && c.codingAgentPrs.value > 0
  const list: Metric[] = [
    { label: 'Prompts', value: h.prompts, note: `${formatNumber(h.sessions)} sessions` },
    { label: 'Tokens', text: formatCompact(h.tokens), note: h.modelCalls > 0 ? `${formatCompact(h.modelCalls)} model calls` : undefined },
    agentPrs
      ? { label: 'Coding agent PRs', stat: c.codingAgentPrs, note: known(c.codingAgentPrsMerged) && c.codingAgentPrsMerged.value > 0 ? `${formatNumber(c.codingAgentPrsMerged.value)} merged` : undefined }
      : { label: 'Active days', value: h.activeDays, note: 'with Copilot' },
  ]
  if (h.topModel) list.push({ label: 'Top model', text: h.topModel.label, note: `${formatCompact(h.topModel.requests)} calls` })
  return list
}

function metrics(stats: WrappedStats): Metric[] {
  if (stats.localCopilot) return localMetrics(stats)
  const c = stats.copilot
  const list: Metric[] = [
    { label: 'Coding agent PRs', stat: c.codingAgentPrs, note: known(c.codingAgentPrsMerged) && c.codingAgentPrsMerged.value > 0 ? `${formatNumber(c.codingAgentPrsMerged.value)} merged` : undefined },
    { label: 'Reviewed by Copilot', stat: c.reviewedByCopilot },
    { label: 'Co-authored commits', stat: c.coAuthoredCommits, note: 'detected' },
  ]
  if (c.premium) list.push({ label: 'Premium requests', value: c.premium.totalRequests, note: c.premium.favoriteModel ?? undefined })
  return list
}

function drawMetric(fr: Frame, m: Metric, rect: Rect, index: number): void {
  const { env, theme, f } = fr
  panel(fr, rect)
  const pad = Math.min(f(26), rect.h * 0.16)
  const ls = Math.min(f(23), rect.h * 0.12)
  const note = (m.stat ? statLabel(m.stat) : '') || m.note || ''
  tileHeader(fr, rect, pad, ls, fr.landscape && m.label.length > 14 ? m.label.replace('Co-authored commits', 'Co-authored').replace('Premium requests', 'Premium reqs').replace('Coding agent PRs', 'Agent PRs').replace('Reviewed by Copilot', 'Reviewed') : m.label, note, theme.chart[index % theme.chart.length] ?? theme.accent)
  const size = Math.min(f(96), (rect.h - pad * 2 - ls * 1.6) / 0.74)
  const x = rect.x + pad
  const y = rect.y + rect.h - pad - size * 0.04
  const color = theme.chart[index % theme.chart.length]
  if (m.stat) bigStat(fr, m.stat, x, y, { size, weight: 780, color, maxWidth: rect.w - pad * 2 })
  else if (m.text !== undefined) drawText(env, m.text, x, y, { size: m.text.length > 8 ? size * 0.62 : size, weight: 780, color }, { maxWidth: rect.w - pad * 2, minSize: f(24) })
  else drawText(env, m.value === undefined ? 'n/a' : formatNumber(m.value), x, y, { size, weight: 780, color }, { maxWidth: rect.w - pad * 2 })
}

function orb(fr: Frame, cx: number, cy: number, size: number): void {
  drawMascot(fr.env, 'pearl', cx, cy, size, { glow: 0.32 })
}

function zero(fr: Frame): void {
  const { env, stats, body, theme, f, L } = fr
  const invites = ['Assign an issue to the coding agent', 'Ask Copilot to review a pull request', 'Pair with Copilot in your editor']
  const rowH = f(L.tall ? 92 : 84)
  const rowsH = rowH * 3 + f(16) * 2
  const orbSize = Math.min(body.w * (fr.landscape ? 0.3 : 0.62), (body.h - rowsH) * 0.5)
  if (fr.landscape) {
    const [l, r] = splitRect(body, [0.4, 0.6], f(30), 'x') as [Rect, Rect]
    orb(fr, l.x + l.w / 2, l.y + l.h / 2, Math.min(l.w, l.h) * 0.95)
    eyebrow(fr, 'Your year with Copilot', r.x, r.y + f(40), r.w)
    drawTextBlock(env, 'Copilot is waiting for you', { x: r.x, y: r.y + f(66), w: r.w, h: f(150) }, { size: f(64), weight: 780 }, { lineHeight: 1.05, maxLines: 2 })
    invites.forEach((t, i) => invite(fr, t, { x: r.x, y: r.y + r.h - rowsH + i * (rowH + f(16)), w: r.w, h: rowH }))
    return
  }
  orb(fr, body.x + body.w / 2, body.y + orbSize * 0.58, orbSize)
  const ty = body.y + orbSize * 1.2 + f(10)
  const roomy = fr.tall
  eyebrow(fr, 'Your year with Copilot', body.x, ty, body.w)
  drawTextBlock(env, 'Copilot is waiting for you', { x: body.x, y: ty + f(24), w: body.w, h: f(roomy ? 190 : 80) }, { size: f(roomy ? 86 : 62), weight: 780 }, { lineHeight: 1.04, maxLines: 2 })
  drawText(env, stats.copilot.archetype.tagline || copilotLine(stats), body.x, ty + f(roomy ? 262 : 140), { size: f(30), weight: 520, color: theme.textMuted }, { maxWidth: body.w, minSize: f(20) })
  invites.forEach((t, i) => invite(fr, t, { x: body.x, y: body.y + body.h - rowsH + i * (rowH + f(16)), w: body.w, h: rowH }))
}

function invite(fr: Frame, text: string, rect: Rect): void {
  const { env, theme, f } = fr
  const { ctx } = env
  ctx.save()
  ctx.setLineDash([f(10), f(8)])
  ctx.lineWidth = Math.max(1.5, f(2))
  ctx.strokeStyle = theme.cardBorder
  ctx.beginPath()
  ctx.roundRect(rect.x, rect.y, rect.w, rect.h, rect.h * 0.3)
  ctx.stroke()
  ctx.restore()
  ctx.fillStyle = theme.accent
  ctx.beginPath()
  ctx.arc(rect.x + rect.h * 0.5, rect.y + rect.h / 2, rect.h * 0.11, 0, Math.PI * 2)
  ctx.fill()
  drawText(env, text, rect.x + rect.h * 0.85, rect.y + rect.h / 2, { size: Math.min(f(30), rect.h * 0.36), weight: 600, baseline: 'middle' }, { maxWidth: rect.w - rect.h * 1.2, minSize: f(16) })
}

export function drawCopilot(env: RenderEnv, stats: WrappedStats, L: Layout): void {
  const fr = beginFrame(env, stats, L, { chip: `AI usage ${stats.year}` })
  const { body, f, theme } = fr
  if (!stats.copilot.detected) {
    zero(fr)
    return
  }
  const list = metrics(stats)
  const a = stats.copilot.archetype
  const titleBlock = (x: number, y: number, w: number, size: number, h: number): number => {
    eyebrow(fr, 'Your year with Copilot', x, y + f(12), w)
    drawTextBlock(env, a.title, { x, y: y + f(40), w, h }, { size, weight: 780 }, { lineHeight: 1.04, maxLines: 2, minSize: size * 0.55 })
    drawTextBlock(env, a.tagline, { x, y: y + f(40) + h + f(10), w, h: f(110) }, { size: f(30), weight: 520, color: theme.textMuted }, { lineHeight: 1.3, maxLines: 3, minSize: f(18) })
    return y + f(40) + h + f(10) + f(110)
  }
  if (fr.landscape) {
    const [l, r] = splitRect(body, [0.46, 0.54], f(30), 'x') as [Rect, Rect]
    const orbL = Math.min(l.w, l.h) * 0.36
    orb(fr, l.x + l.w - orbL * 0.6, l.y + orbL * 0.5, orbL)
    titleBlock(l.x, l.y + f(160), l.w, f(60), f(130))
    const cols = list.length > 3 ? 2 : 1
    const cells = fr.L.grid(cols, Math.ceil(list.length / cols), f(16), r)
    list.forEach((m, i) => drawMetric(fr, m, cells[i] as Rect, i))
    return
  }
  const orbS = Math.min(body.w * 0.5, body.h * 0.3)
  orb(fr, body.x + body.w - orbS * 0.5, body.y + orbS * 0.5, orbS)
  const bottom = titleBlock(body.x, body.y + orbS * 0.95, body.w * 0.96, f(L.orientation === 'square' ? 70 : 84), f(L.orientation === 'square' ? 150 : 190))
  const grid: Rect = { x: body.x, y: bottom + f(20), w: body.w, h: body.y + body.h - bottom - f(20) }
  const twoCols = L.orientation === 'square' || list.length === 4
  const cells = L.grid(twoCols ? 2 : 1, Math.ceil(list.length / (twoCols ? 2 : 1)), f(16), grid)
  list.forEach((m, i) => drawMetric(fr, m, cells[i] as Rect, i))
}

export function copilotAlt(stats: WrappedStats): string {
  const c = stats.copilot
  if (stats.localCopilot) {
    const lines = localCopilotLines(stats.localCopilot)
    return `Your year with Copilot for @${stats.username} in ${stats.year}: ${c.archetype.title}. ${lines.map((l) => `${l}.`).join(' ')}`.trim()
  }
  if (!c.detected) return `Copilot card for @${stats.username} in ${stats.year}: ${copilotLine(stats)}`
  const parts = [`${formatStatNumber(c.codingAgentPrs)} coding agent pull requests`, `${formatStatNumber(c.reviewedByCopilot)} reviewed by Copilot`, `${formatStatNumber(c.coAuthoredCommits)} Copilot co-authored commits detected`]
  if (c.premium) parts.push(`${formatNumber(c.premium.totalRequests)} premium requests`)
  return `Your year with Copilot for @${stats.username} in ${stats.year}: ${c.archetype.title}. ${c.archetype.tagline} ${formatList(parts)}.`
}
