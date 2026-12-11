import { type Layout, type Rect, type RenderEnv, drawText, formatNumber, isAnalogPrint, isSunsetPrint, weeklyContributions, withAlpha } from '../../render/index.ts'
import { equalizer, speedType } from '../../render/sunset.ts'
import { formatStatNumber } from '../../stats/copy.ts'
import { formatWeekdayDate } from '../../stats/format.ts'
import type { Stat, WrappedStats } from '../../stats/types.ts'
import { type Frame, beginFrame, bigStat } from './kit.ts'

interface Metric {
  label: string
  stat: Stat<number>
}

function metricsOf(stats: WrappedStats): Metric[] {
  return [
    { label: 'Contributions', stat: stats.totals.contributions },
    { label: 'Commits', stat: stats.totals.commits },
    { label: 'Pull requests', stat: stats.totals.pullRequests },
    { label: 'Reviews', stat: stats.totals.reviews },
  ]
}

function drawRule(fr: Frame, x1: number, y1: number, x2: number, y2: number): void {
  const { ctx } = fr.env
  ctx.save()
  ctx.strokeStyle = withAlpha(fr.theme.text, fr.theme.dark ? 0.14 : 0.18)
  ctx.lineWidth = Math.max(1, fr.f(1))
  ctx.beginPath()
  ctx.moveTo(x1, y1)
  ctx.lineTo(x2, y2)
  ctx.stroke()
  ctx.restore()
}

function drawMetric(fr: Frame, rect: Rect, metric: Metric): void {
  const { env, f } = fr
  const valueY = rect.y + rect.h * 0.55
  const size = Math.min(f(132), rect.w * 0.78, rect.h * 0.45)
  bigStat(fr, metric.stat, rect.x + rect.w / 2, valueY, {
    size,
    weight: 740,
    align: 'center',
    maxWidth: rect.w * 0.86,
  })
  drawText(env, metric.label, rect.x + rect.w / 2, rect.y + rect.h * 0.82, {
    size: Math.min(f(30), rect.h * 0.12),
    weight: 600,
    color: fr.theme.textMuted,
    align: 'center',
  }, { maxWidth: rect.w * 0.9, minSize: f(18) })
}

function drawSleeve(fr: Frame, [lead, ...more]: Metric[]) {
  const { env, body: b, stats, f, landscape, theme, L } = fr
  const weekly = weeklyContributions(stats.calendar.days)
  const hasMeter = weekly.some((v) => v > 0) && lead.stat.provenance !== 'unavailable'
  const wide = landscape && hasMeter
  const title = { ...b, w: b.w * (wide ? 0.49 : 1), h: b.h * (landscape ? 0.43 : 0.32) }
  speedType(env, formatStatNumber(lead.stat), title, Math.min(title.h, f(262)), theme.accent, !wide)
  drawText(env, lead.label.toUpperCase(), wide ? title.x : b.x + b.w / 2, title.y + title.h + f(35),
    { size: f(31), family: 'mono', weight: 680, color: theme.text, align: wide ? 'left' : 'center' })
  if (hasMeter) {
    const meter = wide
      ? { x: b.x + b.w * 0.54, y: b.y + b.h * 0.05, w: b.w * 0.46, h: b.h * 0.38 }
      : { x: b.x, y: b.y + b.h * 0.43, w: b.w, h: b.h * 0.17 }
    equalizer(env, weekly, meter, 1, theme.chart)
    drawText(env, 'BY WEEK', meter.x + meter.w, meter.y + meter.h + f(30), { size: f(21), color: theme.textMuted, family: 'mono', align: 'right' })
  }
  const row = { x: b.x, y: b.y + b.h * (landscape ? 0.61 : 0.66), w: b.w * (landscape ? 0.73 : 1), h: b.h * 0.22 }
  const cells = L.cols(more.length, f(16), row)
  more.forEach(({ label, stat }, i) => {
    const cell = cells[i]
    const cx = cell.x + cell.w / 2
    bigStat(fr, stat, cx, cell.y + cell.h * 0.32, {
      size: Math.min(f(91), cell.h * 0.67), weight: 810, align: 'center', baseline: 'middle',
      color: theme.chart[i + 1], maxWidth: cell.w * 0.94,
    })
    drawText(env, label, cx, cell.y + cell.h * 0.89, { size: f(30), weight: 640, align: 'center', baseline: 'middle' }, { maxWidth: cell.w })
  })
}

export function drawSummary(env: RenderEnv, stats: WrappedStats, L: Layout): void {
  const metrics = metricsOf(stats)
  if (isAnalogPrint(env.theme)) {
    beginFrame(env, stats, L, { cover: metrics.map(({ label, stat }) => ({ label, value: formatStatNumber(stat) })) })
    return
  }
  const fr = beginFrame(env, stats, L, { openHorizon: L.orientation === 'landscape' })
  const { body, f } = fr
  if (isSunsetPrint(fr.theme)) return drawSleeve(fr, metrics)

  if (fr.landscape) {
    const columns = L.cols(metrics.length, f(28), body)
    metrics.forEach((metric, index) => {
      const rect = columns[index]
      if (!rect) return
      drawMetric(fr, rect, metric)
      if (index > 0) {
        const x = rect.x - f(14)
        drawRule(fr, x, body.y + body.h * 0.18, x, body.y + body.h * 0.84)
      }
    })
    return
  }

  if (fr.tall) {
    const rows = L.rows(metrics.length, f(20), body)
    metrics.forEach((metric, index) => {
      const rect = rows[index]
      if (!rect) return
      drawMetric(fr, rect, metric)
      if (index > 0) {
        const y = rect.y - f(10)
        drawRule(fr, body.x + body.w * 0.08, y, body.x + body.w * 0.92, y)
      }
    })
    return
  }

  const cells = L.grid(2, 2, f(28), body)
  metrics.forEach((metric, index) => {
    const rect = cells[index]
    if (!rect) return
    drawMetric(fr, rect, metric)
  })
  drawRule(fr, body.x + body.w / 2, body.y + f(12), body.x + body.w / 2, body.y + body.h - f(12))
  drawRule(fr, body.x + f(12), body.y + body.h / 2, body.x + body.w - f(12), body.y + body.h / 2)
}

export function summaryAlt(stats: WrappedStats): string {
  const day = stats.calendar.busiestDay
  const dayText = day && day.count > 0 ? ` Busiest day ${formatWeekdayDate(day.date)} with ${formatNumber(day.count)} contributions.` : ''
  return `GitHub Flashback ${stats.year} summary for @${stats.username}: ${formatStatNumber(stats.totals.contributions)} contributions, ${formatStatNumber(stats.totals.commits)} commits, ${formatStatNumber(stats.totals.pullRequests)} pull requests, and ${formatStatNumber(stats.totals.reviews)} reviews.${dayText} Archetype: ${stats.archetype.title}.`
}
