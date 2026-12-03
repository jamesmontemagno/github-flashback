import { type Layout, type Rect, type RenderEnv, drawBigNumber, drawHeatmap, drawText, fillRoundRect, formatNumber } from '../../render/index.ts'
import { formatLongDate, monthName, plural } from '../../stats/format.ts'
import type { WrappedStats } from '../../stats/types.ts'
import { type Frame, beginFrame, caption, eyebrow } from './kit.ts'

function miniStat(fr: Frame, label: string, value: string, x: number, y: number, w: number, size: number): void {
  caption(fr, label, x, y, { size: size * 0.42, maxWidth: w })
  drawText(fr.env, value, x, y + size * 0.95, { size, weight: 750, baseline: 'middle' }, { maxWidth: w, minSize: size * 0.6 })
}

/** 12 month mini-calendars (7 cols, week rows) with the busiest day ringed. */
function calendarWall(fr: Frame, rect: Rect, cols: number, rows: number): void {
  const { env, stats, theme, f } = fr
  const { ctx } = env
  const gapX = f(26)
  const gapY = f(22)
  const cw = (rect.w - gapX * (cols - 1)) / cols
  const ch = (rect.h - gapY * (rows - 1)) / rows
  const labelH = Math.min(f(34), ch * 0.17)
  const pitch = Math.min(cw / 7, (ch - labelH - f(10)) / 6)
  const gridW = pitch * 7
  const byDate = new Map(stats.calendar.days.map((d) => [d.date, d]))
  const busiest = stats.calendar.busiestDay?.date
  for (let m = 0; m < 12; m++) {
    const cx = rect.x + (m % cols) * (cw + gapX) + (cw - gridW) / 2
    const cy = rect.y + Math.floor(m / cols) * (ch + gapY)
    drawText(env, monthName(m, true).toUpperCase(), cx, cy + labelH / 2, { size: labelH * 0.62, weight: 700, family: 'mono', color: theme.textMuted, baseline: 'middle' })
    drawText(env, formatNumber(stats.calendar.byMonth[m] ?? 0), cx + gridW, cy + labelH / 2, { size: labelH * 0.62, weight: 700, family: 'mono', color: theme.text, align: 'right', baseline: 'middle', alpha: 0.8 })
    const first = new Date(Date.UTC(stats.year, m, 1))
    const lead = first.getUTCDay()
    const dim = new Date(Date.UTC(stats.year, m + 1, 0)).getUTCDate()
    const gy = cy + labelH + f(10)
    const cell = pitch * 0.82
    const r = cell * 0.26
    for (let d = 1; d <= dim; d++) {
      const idx = lead + d - 1
      const x = cx + (idx % 7) * pitch + (pitch - cell) / 2
      const y = gy + Math.floor(idx / 7) * pitch + (pitch - cell) / 2
      const iso = `${stats.year}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      const day = byDate.get(iso)
      fillRoundRect(ctx, { x, y, w: cell, h: cell }, r, theme.heat[day ? day.level : 0] ?? theme.heat[0] ?? '#222')
      if (iso === busiest && (stats.calendar.busiestDay?.count ?? 0) > 0) {
        ctx.save()
        ctx.lineWidth = Math.max(2, cell * 0.14)
        ctx.strokeStyle = theme.text
        ctx.beginPath()
        ctx.roundRect(x - cell * 0.18, y - cell * 0.18, cell * 1.36, cell * 1.36, r * 1.6)
        ctx.stroke()
        ctx.restore()
      }
    }
  }
}

export function drawHeatmapCard(env: RenderEnv, stats: WrappedStats, L: Layout): void {
  const fr = beginFrame(env, stats, L, { dots: 0.2 })
  const { body, f, theme } = fr
  const cal = stats.calendar
  const streak = cal.longestStreak.days
  if (fr.landscape) {
    const gridH = Math.min(body.h * 0.6, body.w * 0.2)
    const topH = body.h - gridH - f(10)
    const heroSize = Math.min(f(190), topH * 0.78)
    eyebrow(fr, 'Your year, in contributions', body.x, body.y + f(12), body.w * 0.6)
    drawBigNumber(env, cal.total, body.x, body.y + f(12) + f(26) + heroSize * 0.74, { size: heroSize, weight: 800, gradient: true, tabular: false, maxWidth: body.w * 0.5 })
    const statX = body.x + body.w * 0.55
    const sw = body.w * 0.18
    const ms = Math.min(f(76), topH * 0.34)
    miniStat(fr, 'Active days', formatNumber(cal.activeDays), statX, body.y + topH * 0.3, sw, ms)
    miniStat(fr, 'Longest streak', `${formatNumber(streak)} ${plural(streak, 'day')}`, statX + sw + f(30), body.y + topH * 0.3, sw * 1.5, ms)
    const area: Rect = { x: body.x, y: body.y + topH, w: body.w, h: gridH + f(10) }
    drawHeatmap(env, cal.days, area, { orientation: 'weeks-columns', gap: 0.2, monthLabels: true, align: 'center', highlight: cal.busiestDay ? { date: cal.busiestDay.date } : undefined })
    return
  }
  const heroSize = f(L.orientation === 'square' ? 200 : 240)
  eyebrow(fr, 'Your year, in contributions', body.x, body.y + f(12), body.w)
  const num = drawBigNumber(env, cal.total, body.x, body.y + f(40) + heroSize * 0.74, { size: heroSize, weight: 800, gradient: true, tabular: false, maxWidth: body.w })
  const sub = num.baseline + heroSize * 0.17 + f(36)
  drawText(env, `${formatNumber(cal.activeDays)} active ${plural(cal.activeDays, 'day')} · ${formatNumber(streak)}-day best streak`, body.x, sub, { size: f(34), weight: 560, color: theme.textMuted }, { maxWidth: body.w, minSize: f(22) })
  const top = sub + f(40)
  const wall: Rect = { x: body.x, y: top, w: body.w, h: body.y + body.h - top }
  if (L.orientation === 'square') calendarWall(fr, wall, 4, 3)
  else calendarWall(fr, wall, 3, 4)
}

export function heatmapAlt(stats: WrappedStats): string {
  const cal = stats.calendar
  const day = cal.busiestDay && cal.busiestDay.count > 0 ? ` Busiest day: ${formatLongDate(cal.busiestDay.date)}.` : ''
  return `Contribution heatmap for @${stats.username} in ${stats.year}: ${formatNumber(cal.total)} contributions across ${formatNumber(cal.activeDays)} active days, longest streak ${formatNumber(cal.longestStreak.days)} days.${day}`
}
