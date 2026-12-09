import { type Layout, type Rect, type RenderEnv, drawText, formatNumber, withAlpha } from '../../render/index.ts'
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

export function drawSummary(env: RenderEnv, stats: WrappedStats, L: Layout): void {
  const fr = beginFrame(env, stats, L)
  const { body, f } = fr
  const metrics = metricsOf(stats)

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
  return `GitHub Unwrapped ${stats.year} summary for @${stats.username}: ${formatNumber(stats.totals.contributions.value)} contributions, ${formatNumber(stats.totals.commits.value)} commits, ${formatNumber(stats.totals.pullRequests.value)} pull requests, ${formatNumber(stats.totals.reviews.value)} reviews.${dayText} Archetype: ${stats.archetype.title}.`
}
