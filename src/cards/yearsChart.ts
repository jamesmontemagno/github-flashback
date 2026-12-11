/** Contributions-per-year bar chart shared by the Years card and the Years video scene. Pure: no layout of its own. */
import { type DrawEnv, type Rect, clamp, drawGlow, drawText, easeOutCubic, fillRoundRect, formatCompact, isSunsetPrint, measureText, spreadProgress, withAlpha, withState } from '../render/index.ts'
import type { YearsModel } from './mediaModel.ts'

export interface YearsChartOptions {
  /** Bar growth 0..1, oldest year first (default 1). */
  progress?: number
  /** Value labels and glow on the selected / peak bars, 0..1 (default = progress). */
  callouts?: number
  /** Year label size px. */
  labelSize: number
  /** One design unit in px (strokes, minimum stub). */
  unit: number
  /** Colour of the selected year (default `theme.accent`). */
  highlight?: string
}

export interface YearsChartResult {
  plot: Rect
  /** Bar rect per entry at the current progress. */
  bars: Rect[]
  /** Selected year's bar, or null when it is not in the history. */
  selected: Rect | null
}

/** Full "2025" labels when they fit, then "’25", then every Nth label (anchored on the newest year). */
export function yearLabelPlan(pitch: number, fullW: number, shortW: number, gap: number): { short: boolean; step: number } {
  const stepFor = (w: number): number => Math.max(1, Math.ceil((w + gap) / Math.max(1, pitch)))
  const full = stepFor(fullW)
  if (full === 1) return { short: false, step: 1 }
  const short = stepFor(shortW)
  return { short: true, step: short }
}

export function drawYearsChart(env: DrawEnv, m: YearsModel, rect: Rect, o: YearsChartOptions): YearsChartResult {
  const { ctx, theme } = env
  const p = clamp(o.progress ?? 1)
  const callouts = clamp(o.callouts ?? p)
  const u = o.unit
  const n = m.count
  const labelSize = o.labelSize
  const valueSize = labelSize * 1.05
  const valueH = valueSize * 1.8
  const labelH = labelSize * 2
  const plot: Rect = { x: rect.x, y: rect.y + valueH, w: rect.w, h: Math.max(0, rect.h - valueH - labelH) }
  const base = plot.y + plot.h
  const pitch = plot.w / n
  const barW = Math.max(u * 2, Math.min(pitch * 0.68, u * 120))
  const radius = Math.min(barW * 0.32, u * 18)
  const max = Math.max(1, m.peak.total)
  const stub = Math.max(u * 5, 3)
  const highlight = o.highlight ?? theme.accent
  const muted = isSunsetPrint(theme) ? theme.heat[1] : withAlpha(theme.text, theme.dark ? 0.24 : 0.2)
  const peakTone = isSunsetPrint(theme) ? theme.accentSoft : withAlpha(theme.text, theme.dark ? 0.46 : 0.4)
  const cx = (i: number): number => plot.x + pitch * (i + 0.5)

  const bars: Rect[] = m.entries.map((e, i) => {
    const grow = easeOutCubic(spreadProgress(i, n, p, 0.55))
    const full = e.total > 0 ? stub + (plot.h - stub) * (e.total / max) : stub * 0.6
    const h = full * grow
    return { x: cx(i) - barW / 2, y: base - h, w: barW, h }
  })
  const sel = m.selected >= 0 ? (bars[m.selected] ?? null) : null

  withState(ctx, () => {
    ctx.lineWidth = Math.max(1.5, u * 2)
    ctx.strokeStyle = withAlpha(theme.text, theme.dark ? 0.2 : 0.16)
    ctx.beginPath()
    ctx.moveTo(plot.x, base + ctx.lineWidth / 2)
    ctx.lineTo(plot.x + plot.w, base + ctx.lineWidth / 2)
    ctx.stroke()
  })

  if (sel && callouts > 0) {
    withState(ctx, () => {
      ctx.beginPath()
      ctx.rect(rect.x - u * 24, rect.y - u * 24, rect.w + u * 48, rect.h + u * 24)
      ctx.clip()
      drawGlow(env, sel.x + sel.w / 2, sel.y + Math.min(sel.h, u * 40), barW * 2.6, highlight, (theme.dark ? 0.42 : 0.24) * callouts)
    })
  }

  bars.forEach((b, i) => {
    if (b.h <= 0.5) return
    const selectedBar = i === m.selected
    const fill = selectedBar ? highlight : i === m.peakIndex ? peakTone : muted
    fillRoundRect(ctx, b, [radius, radius, Math.min(radius, u * 3), Math.min(radius, u * 3)], fill)
  })

  const callout = (i: number, text: string, color: string, weight: number): Rect | null => {
    const b = bars[i]
    if (!b || callouts <= 0) return null
    const w = measureText(env, text, { size: valueSize, weight })
    const x = clamp(b.x + b.w / 2, plot.x + w / 2, plot.x + plot.w - w / 2)
    const y = b.y - valueSize * 0.72 - (1 - callouts) * u * 12
    drawText(env, text, x, y, { size: valueSize, weight, color, align: 'center', baseline: 'middle', alpha: callouts })
    return { x: x - w / 2, y: y - valueSize / 2, w, h: valueSize }
  }
  const taken: Rect[] = []
  if (m.selected >= 0) {
    const s = m.entries[m.selected]
    const r = s && callout(m.selected, formatCompact(s.total), highlight, 800)
    if (r) taken.push(r)
  }
  if (m.peakIndex !== m.selected) {
    const probe = formatCompact(m.peak.total)
    const w = measureText(env, probe, { size: valueSize, weight: 700 })
    const px = cx(m.peakIndex)
    const clash = taken.some((r) => Math.abs(r.x + r.w / 2 - px) < (r.w + w) / 2 + u * 6)
    if (!clash) callout(m.peakIndex, probe, theme.text, 700)
  }

  const fullW = measureText(env, '2025', { size: labelSize, weight: 650 })
  const shortW = measureText(env, '’25', { size: labelSize, weight: 650 })
  const plan = yearLabelPlan(pitch, fullW, shortW, labelSize * 0.5)
  const shown = new Set<number>()
  for (let i = n - 1; i >= 0; i -= plan.step) shown.add(i)
  if (m.selected >= 0) {
    for (const i of [...shown]) if (i !== m.selected && Math.abs(i - m.selected) < plan.step) shown.delete(i)
    shown.add(m.selected)
  }
  const labelAlpha = clamp(p * 3)
  for (const i of shown) {
    const e = m.entries[i]
    if (!e) continue
    const isSel = i === m.selected
    const text = plan.short ? `’${String(e.year % 100).padStart(2, '0')}` : String(e.year)
    drawText(env, text, cx(i), base + labelSize * 1.15, { size: labelSize, weight: isSel ? 800 : 600, color: isSel ? highlight : theme.textMuted, align: 'center', baseline: 'middle', alpha: labelAlpha })
  }
  return { plot, bars, selected: sel }
}
