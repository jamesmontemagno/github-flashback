import { type Layout, type Rect, type RenderEnv, drawBigNumber, drawText, fillRoundRect, formatNumber, splitRect, withAlpha } from '../../render/index.ts'
import { formatList, formatPercent, plural } from '../../stats/format.ts'
import type { WrappedStats } from '../../stats/types.ts'
import { type YearsModel, yearsModel } from '../mediaModel.ts'
import { drawYearsChart } from '../yearsChart.ts'
import { type ChipSpec, type Frame, beginFrame, caption, eyebrow, flowChips, panel } from './kit.ts'

const signed = (pct: number): string => `${pct >= 0 ? '+' : '−'}${formatPercent(Math.abs(pct))}`

function chips(fr: Frame, m: YearsModel): ChipSpec[] {
  const { theme, stats } = fr
  const out: ChipSpec[] = [{ text: `Biggest year · ${m.peak.year} · ${formatNumber(m.peak.total)}`, dot: m.peak.year === stats.year ? theme.accent : theme.textMuted }]
  const here = m.selected >= 0 ? m.entries[m.selected] : undefined
  if (here && (m.delta || here.year !== m.peak.year)) {
    out.push(
      m.delta
        ? { text: `${here.year} · ${signed(m.delta.pct)} vs ${m.delta.previousYear}`, dot: m.delta.pct >= 0 ? theme.accent : theme.textMuted }
        : { text: `${here.year} · ${formatNumber(here.total)}`, dot: theme.accent },
    )
  }
  return out
}

function chart(fr: Frame, rect: Rect, m: YearsModel | null): void {
  const { env, theme, f } = fr
  panel(fr, rect)
  const pad = Math.min(f(30), rect.w * 0.06)
  const ts = Math.min(f(22), rect.h * 0.075)
  caption(fr, 'Contributions per year', rect.x + pad, rect.y + pad + ts / 2, { size: ts, maxWidth: rect.w - pad * 2 })
  const top = rect.y + pad + ts * 2.2
  const area: Rect = { x: rect.x + pad, y: top, w: rect.w - pad * 2, h: Math.max(0, rect.y + rect.h - pad - top) }
  if (m) {
    drawYearsChart(env, m, area, { labelSize: Math.min(f(24), area.h * 0.1), unit: f(1) })
    return
  }
  const ghost = [0.28, 0.4, 0.55, 0.74, 1]
  const gap = area.w * 0.04
  const bw = (area.w - gap * (ghost.length - 1)) / ghost.length
  ghost.forEach((v, i) => {
    const h = area.h * 0.8 * v
    fillRoundRect(env.ctx, { x: area.x + i * (bw + gap), y: area.y + area.h - h, w: bw, h }, bw * 0.2, withAlpha(theme.accent, 0.18 + i * 0.05))
  })
}

export function drawYears(env: RenderEnv, stats: WrappedStats, L: Layout): void {
  const fr = beginFrame(env, stats, L)
  const { body, f, theme } = fr
  const m = yearsModel(stats)
  const hero = (x: number, y: number, w: number, numSize: number): number => {
    eyebrow(fr, 'Your years on GitHub', x, y + f(12), w)
    const base = y + f(40) + numSize * 0.78
    if (!m) {
      drawText(env, 'Just getting started', x, base, { size: numSize * 0.36, weight: 780 }, { maxWidth: w, minSize: f(30) })
      drawText(env, 'Your growth chart appears once you have two years of history', x, base + f(46), { size: f(30), weight: 560, color: theme.textMuted }, { maxWidth: w, minSize: f(20) })
      return base + f(70)
    }
    const num = drawBigNumber(env, m.count, x, base, { size: numSize, weight: 800, gradient: true, tabular: false, unit: plural(m.count, 'year'), unitScale: 0.24, maxWidth: w })
    drawText(env, `Since ${m.firstYear} · ${formatNumber(m.lifetime)} contributions`, x, num.baseline + numSize * 0.17 + f(36), { size: f(34), weight: 560, color: theme.textMuted }, { maxWidth: w, minSize: f(20) })
    return num.baseline + numSize * 0.17 + f(56)
  }
  const chipRow = (x: number, y: number, w: number, size: number): number => (m ? flowChips(fr, chips(fr, m), x, y, w, size) : y)
  if (fr.landscape) {
    const [left, right] = splitRect(body, [0.38, 0.62], f(30), 'x') as [Rect, Rect]
    const bottom = hero(left.x, left.y + f(20), left.w, f(150))
    chipRow(left.x, bottom + f(8), left.w, f(20))
    chart(fr, right, m)
    return
  }
  const sq = L.orientation === 'square'
  const bottom = hero(body.x, body.y, body.w, f(sq ? 170 : 210))
  const chipsBottom = chipRow(body.x, bottom + f(6), body.w, f(sq ? 24 : 27))
  const top = chipsBottom + f(sq ? 24 : 34)
  chart(fr, { x: body.x, y: top, w: body.w, h: Math.max(0, body.y + body.h - top) }, m)
}

export function yearsAlt(stats: WrappedStats): string {
  const m = yearsModel(stats)
  if (!m) return `Years on GitHub for @${stats.username}: the growth chart appears once there are two years of history.`
  const recent = m.entries.slice(-8).map((e) => `${e.year} ${formatNumber(e.total)}`)
  const here = m.selected >= 0 ? m.entries[m.selected] : undefined
  const parts = [
    `Contributions per year for @${stats.username}: ${m.count} ${plural(m.count, 'year')} on GitHub since ${m.firstYear}, ${formatNumber(m.lifetime)} contributions in total.`,
    `Biggest year: ${m.peak.year} with ${formatNumber(m.peak.total)}.`,
    here ? `${here.year}: ${formatNumber(here.total)}${m.delta ? `, ${signed(m.delta.pct)} versus ${m.delta.previousYear}` : ''}.` : '',
    `Recent years: ${formatList(recent)}.`,
  ]
  return parts.filter(Boolean).join(' ')
}
