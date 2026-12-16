import { formatCompact, formatDate, formatInt } from '../app/fmt.ts'
import { drawText, withAlpha, withState, type Rect, type RenderEnv } from '../render/index.ts'
import { spaceStarTicks, STAR_HISTORY_BASIS, starHistoryRanges, starPlot, type RepoStarHistory } from './stars.ts'

export function drawStarHistory(env: RenderEnv, area: Rect, history: RepoStarHistory | undefined, year: number, reveal = 1) {
  const { ctx, theme } = env
  const wide = area.w > 1.5 * area.h
  const unit = Math.min(area.w / (wide ? 28 : 15), area.h / (wide ? 10 : 18))
  const gap = unit * 0.65
  const h = area.h - unit * 1.35
  const w = wide ? (area.w - gap) / 2 : area.w
  const panelH = wide ? h : (h - gap) / 2

  withState(ctx, () => {
    starHistoryRanges(history, year).forEach(({ range, label, series }, i) => {
      const x = area.x + (wide ? i * (w + gap) : 0)
      const y = area.y + (wide ? 0 : i * (panelH + gap))
      const left = x + gap, right = x + w - gap
      const accent = theme.chart[i + 1] ?? theme.accent
      const last = series?.points.at(-1)
      ctx.fillStyle = theme.card
      ctx.fillRect(x, y, w, panelH)
      drawText(env, label, left, y + gap, { size: unit * 0.78, color: theme.text, weight: 720, baseline: 'top' }, { maxWidth: right - left })
      if (!series || !last) {
        drawText(env, 'History unavailable', left, y + panelH / 2, { size: unit * 0.68, color: theme.textMuted }, { maxWidth: right - left })
        return
      }
      drawText(env, formatInt(last.total), left, y + unit * 1.6, { size: unit * 1.16, color: theme.text, weight: 800, baseline: 'top' })
      const top = y + unit * 3.27, bottom = y + panelH - unit * 2.18
      const plotLeft = left + unit * 2.1, plotRight = right - unit * 0.68
      const plotW = plotRight - plotLeft
      const { dots, ticks } = starPlot(series, range)
      const xAt = (px: number) => plotLeft + px * plotW
      const yAt = (py: number) => bottom - py * (bottom - top)
      const axisStyle = { size: unit * 0.58, color: theme.textMuted, baseline: 'middle' as const, family: 'mono' as const }
      const visibleTicks = spaceStarTicks(ticks, unit * (range === 'year' ? 1.42 : 1.82) / plotW)
      ctx.strokeStyle = theme.cardBorder
      ctx.lineWidth = 1.5
      ctx.beginPath()
      for (const grid of [top, (top + bottom) / 2, bottom]) {
        ctx.moveTo(plotLeft, grid)
        ctx.lineTo(plotRight, grid)
      }
      for (const { x } of visibleTicks) {
        ctx.moveTo(xAt(x), bottom)
        ctx.lineTo(xAt(x), bottom + unit * 0.24)
      }
      ctx.stroke()

      const scaleX = plotLeft - unit * 0.27
      if (last.total > 0) drawText(env, formatCompact(last.total), scaleX, top, { ...axisStyle, align: 'right' }, { maxWidth: scaleX - left })
      drawText(env, '0', scaleX, bottom, { ...axisStyle, align: 'right' })
      for (const { x, label: tick } of visibleTicks) {
        drawText(env, tick, xAt(x), bottom + unit * 0.62, { ...axisStyle, align: 'center' })
      }

      withState(ctx, () => {
        ctx.beginPath()
        ctx.rect(plotLeft - unit * 0.12, top - unit * 0.2, plotW * reveal + unit * 0.24, bottom - top + unit * 0.4)
        ctx.clip()
        ctx.beginPath()
        ctx.moveTo(plotLeft, bottom)
        for (const { x, y: value } of dots) ctx.lineTo(xAt(x), yAt(value))
        ctx.strokeStyle = accent
        ctx.lineWidth = unit * 0.08
        ctx.lineJoin = 'round'
        ctx.lineCap = 'round'
        ctx.stroke()
      })
      ctx.strokeStyle = accent
      ctx.lineWidth = unit * 0.07
      for (const { x, y: value } of dots) {
        if (x > reveal) break
        ctx.beginPath()
        ctx.arc(xAt(x), yAt(value), unit * (x === 1 ? 0.14 : 0.10), 0, Math.PI * 2)
        ctx.fillStyle = x === 1 ? accent : theme.card
        ctx.fill()
        ctx.stroke()
      }
      const dateStyle = { size: unit * 0.57, color: theme.textMuted, baseline: 'middle' as const }
      const dateY = bottom + unit * 1.49
      drawText(env, formatDate(series.from, 'short'), left, dateY, dateStyle, { maxWidth: (right - left) * 0.47 })
      drawText(env, formatDate(last.through, 'short'), right, dateY, { ...dateStyle, align: 'right' }, { maxWidth: (right - left) * 0.47 })
    })
    drawText(env, STAR_HISTORY_BASIS, area.x + area.w / 2, area.y + area.h - unit * 0.56,
      { size: unit * 0.63, color: withAlpha(theme.text, 0.9), align: 'center', baseline: 'middle' }, { maxWidth: area.w })
  })
}
