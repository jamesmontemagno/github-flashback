import { type Layout, type Rect, type RenderEnv, drawBars, drawBigNumber, drawText, drawTextBlock, formatNumber, isSunsetPrint, splitRect } from '../../render/index.ts'
import { busiestDayLine, busiestMonthLine } from '../../stats/copy.ts'
import { formatLongDate, formatWeekdayDate, monthName, weekdayName } from '../../stats/format.ts'
import type { WrappedStats } from '../../stats/types.ts'
import { type Frame, beginFrame, caption, eyebrow, panel } from './kit.ts'

function chartPanel(fr: Frame, rect: Rect, title: string, sub: string, values: number[], labels: string[], hi: number | undefined): void {
  const { env, theme, f } = fr
  panel(fr, rect)
  const pad = Math.min(f(28), rect.w * 0.06)
  const ts = Math.min(f(23), rect.h * 0.09)
  caption(fr, title, rect.x + pad, rect.y + pad + ts / 2, { size: ts, maxWidth: rect.w - pad * 2 })
  drawText(env, sub, rect.x + pad, rect.y + pad + ts * 2.1, { size: Math.min(f(34), rect.h * 0.13), weight: 700, baseline: 'middle' }, { maxWidth: rect.w - pad * 2, minSize: f(20) })
  const top = rect.y + pad + ts * 3.6
  const area: Rect = { x: rect.x + pad, y: top, w: rect.w - pad * 2, h: rect.y + rect.h - pad - top }
  const narrow = area.w / values.length < f(60)
  const printed = isSunsetPrint(theme) || !!theme.fx
  drawBars(
    env,
    values.map((v, i) => ({ label: narrow ? (labels[i] ?? '').slice(0, 1) : (labels[i] ?? ''), value: v, color: i === hi ? theme.accent : undefined })),
    area,
    { orientation: 'vertical', highlight: printed ? undefined : hi, showValues: false, labelSize: Math.min(f(22), area.w / values.length * 0.62),
      gap: 0.4, radius: printed ? 0.12 : 0.5, colors: printed ? theme.chart.slice(1, 6) : [theme.chart[0] ?? theme.accent] },
  )
}

export function drawBusiest(env: RenderEnv, stats: WrappedStats, L: Layout): void {
  const fr = beginFrame(env, stats, L)
  const { body, f, theme } = fr
  const cal = stats.calendar
  const day = cal.busiestDay && cal.busiestDay.count > 0 ? cal.busiestDay : null
  const dateText = day ? formatLongDate(day.date) : 'Waiting for day one'
  const hero = (x: number, y: number, w: number, numSize: number, dateSize: number): number => {
    eyebrow(fr, 'Your busiest day', x, y + f(12), w)
    const blk: Rect = { x, y: y + f(44), w, h: dateSize * 2.5 }
    const t = drawTextBlock(env, dateText, blk, { size: dateSize, weight: 760 }, { lineHeight: 1.05, maxLines: 2, minSize: dateSize * 0.6 })
    const top = Math.max(t.rect.y + t.rect.h, blk.y + dateSize * 1.2) + f(22)
    const num = drawBigNumber(env, day?.count ?? 0, x, top + numSize * 0.74, { size: numSize, weight: 800, gradient: true, tabular: false, maxWidth: w })
    const line = day ? `contributions · ${formatWeekdayDate(day.date).split(',')[0]}` : 'contributions so far'
    drawText(env, line,     x, num.baseline + numSize * 0.17 + f(36), { size: f(34), weight: 560, color: theme.textMuted }, { maxWidth: w, minSize: f(22) })
    return num.baseline + numSize * 0.17 + f(46)
  }
  const monthVals = cal.byMonth
  const monthLabels = monthVals.map((_, i) => monthName(i, true))
  const wdVals = [1, 2, 3, 4, 5, 6, 0].map((i) => cal.byWeekday[i] ?? 0)
  const wdLabels = [1, 2, 3, 4, 5, 6, 0].map((i) => weekdayName(i, true))
  const bm = cal.busiestMonth && cal.busiestMonth.count > 0 ? cal.busiestMonth : null
  const bw = cal.busiestWeekday && cal.busiestWeekday.count > 0 ? cal.busiestWeekday : null
  const mSub = bm ? `${monthName(bm.month)} · ${formatNumber(bm.count)}` : 'No activity yet'
  const wSub = bw ? `${weekdayName(bw.weekday)}s lead` : 'No pattern yet'
  const wHi = bw ? [1, 2, 3, 4, 5, 6, 0].indexOf(bw.weekday) : undefined
  if (fr.landscape) {
    const [left, right] = splitRect(body, [0.4, 0.6], f(30), 'x') as [Rect, Rect]
    hero(left.x, left.y + f(20), left.w, f(190), f(64))
    const [a, b] = splitRect(right, [0.5, 0.5], f(18), 'x') as [Rect, Rect]
    chartPanel(fr, a, 'Busiest month', mSub, monthVals, monthLabels, bm?.month)
    chartPanel(fr, b, 'Busiest day of the week', wSub, wdVals, wdLabels, wHi)
    return
  }
  const bottom = hero(body.x, body.y, body.w, f(L.orientation === 'square' ? 210 : 260), f(L.orientation === 'square' ? 80 : 92))
  const rest: Rect = { x: body.x, y: bottom + f(26), w: body.w, h: body.y + body.h - bottom - f(26) }
  if (L.orientation === 'square') {
    const [a, b] = splitRect(rest, [0.56, 0.44], f(18), 'x') as [Rect, Rect]
    chartPanel(fr, a, 'Busiest month', mSub, monthVals, monthLabels, bm?.month)
    chartPanel(fr, b, 'Busiest day of the week', wSub, wdVals, wdLabels, wHi)
  } else {
    const [a, b] = splitRect(rest, [0.5, 0.5], f(20), 'y') as [Rect, Rect]
    chartPanel(fr, a, 'Busiest month', mSub, monthVals, monthLabels, bm?.month)
    chartPanel(fr, b, 'Busiest day of the week', wSub, wdVals, wdLabels, wHi)
  }
}

export function busiestAlt(stats: WrappedStats): string {
  return `Busiest day for @${stats.username} in ${stats.year}. ${busiestDayLine(stats)} ${busiestMonthLine(stats)}`.trim()
}
