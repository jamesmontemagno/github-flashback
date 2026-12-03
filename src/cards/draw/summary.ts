import { type Layout, type Rect, type RenderEnv, drawBigNumber, drawText, formatNumber, splitRect } from '../../render/index.ts'
import { formatWeekdayDate, formatLongDate, plural } from '../../stats/format.ts'
import type { WrappedStats } from '../../stats/types.ts'
import { type Frame, beginFrame, bigStat, eyebrow, flowChips, known, panel, statLabel, tileHeader } from './kit.ts'

interface Tile {
  label: string
  stat: WrappedStats['totals']['commits']
  note?: string
}

function tilesOf(stats: WrappedStats): Tile[] {
  const t = stats.totals
  return [
    { label: 'Commits', stat: t.commits },
    { label: 'Pull requests', stat: t.pullRequests, note: known(t.pullRequestsMerged) && t.pullRequestsMerged.value > 0 ? `${formatNumber(t.pullRequestsMerged.value)} merged` : undefined },
    { label: 'Issues opened', stat: t.issuesOpened },
    { label: 'Reviews', stat: t.reviews },
    { label: 'Conversations joined', stat: t.commentedThreads },
    { label: 'Stars earned', stat: t.starsEarned, note: 'all-time' },
  ]
}

function drawTile(fr: Frame, tile: Tile, rect: Rect, index: number): void {
  const { theme, f } = fr
  panel(fr, rect)
  const pad = Math.min(f(26), rect.h * 0.16)
  const labelSize = Math.min(f(23), rect.h * 0.12)
  const accent = theme.chart[index % theme.chart.length] ?? theme.accent
  const note = statLabel(tile.stat) || tile.note || ''
  tileHeader(fr, rect, pad, labelSize, fr.landscape && tile.label === 'Conversations joined' ? 'Conversations' : tile.label, note, accent)
  const avail = rect.h - pad * 2 - labelSize * 1.6
  const size = Math.min(f(96), avail / 0.74)
  bigStat(fr, tile.stat, rect.x + pad, rect.y + rect.h - pad - size * 0.04, { size, weight: 780, maxWidth: rect.w - pad * 2 })
}

function heroBlock(fr: Frame, x: number, y: number, w: number, size: number): number {
  const { env, stats, f } = fr
  const cy = y + f(12)
  eyebrow(fr, 'Your year in code', x, cy, w)
  const top = cy + f(26)
  const num = drawBigNumber(env, stats.calendar.total, x, top + size * 0.74, {
    size,
    weight: 800,
    gradient: true,
    tabular: false,
    maxWidth: w,
    format: (n) => formatNumber(n),
  })
  drawText(env, `${plural(stats.calendar.total, 'contribution')} in ${stats.year}`,   x, num.baseline + size * 0.17 + f(36), { size: f(38), weight: 560, color: env.theme.textMuted }, { maxWidth: w, minSize: f(24) })
    return num.baseline + size * 0.17 + f(48)
}

function chipsFor(fr: Frame): Parameters<typeof flowChips>[1] {
  const { stats, theme } = fr
  const chips: Parameters<typeof flowChips>[1][number][] = []
  const day = stats.calendar.busiestDay
  if (day && day.count > 0) chips.push({ text: `Busiest day ${formatLongDate(day.date)} · ${formatNumber(day.count)}`, dot: theme.accent })
  chips.push({ text: stats.archetype.title, dot: theme.chart[2] ?? theme.accent })
  if (stats.calendar.activeDays > 0) chips.push({ text: `${formatNumber(stats.calendar.activeDays)} active ${plural(stats.calendar.activeDays, 'day')}`, dot: theme.chart[1] ?? theme.accent })
  return chips
}

export function drawSummary(env: RenderEnv, stats: WrappedStats, L: Layout): void {
  const fr = beginFrame(env, stats, L)
  const { body, f } = fr
  const tiles = tilesOf(stats)
  const gap = f(18)
  if (fr.landscape) {
    const [left, right] = splitRect(body, [0.36, 0.64], f(36), 'x') as [Rect, Rect]
    const bottom = heroBlock(fr, left.x, left.y + f(8), left.w, f(190))
    flowChips(fr, chipsFor(fr), left.x, Math.max(bottom + f(14), left.y + left.h - f(150)), left.w, f(20), f(10))
    const cells = L.grid(3, 2, gap, right)
    tiles.forEach((tile, i) => drawTile(fr, tile, cells[i] as Rect, i))
    return
  }
  const heroSize = L.orientation === 'square' ? 230 : 270
  const heroBottom = heroBlock(fr, body.x, body.y, body.w, f(heroSize))
  const chipSize = f(24)
  const chipRows = L.tall ? 2 : 1
  const chipsH = chipRows * chipSize * 1.8 + (chipRows - 1) * chipSize * 0.55
  const chipsY = body.y + body.h - chipsH
  const gridTop = heroBottom + f(22)
  const grid: Rect = { x: body.x, y: gridTop, w: body.w, h: Math.max(0, chipsY - f(22) - gridTop) }
  const cells = L.grid(2, 3, gap, grid)
  tiles.forEach((tile, i) => drawTile(fr, tile, cells[i] as Rect, i))
  flowChips(fr, chipsFor(fr), body.x, chipsY, body.w, chipSize)
}

export function summaryAlt(stats: WrappedStats): string {
  const day = stats.calendar.busiestDay
  const dayText = day && day.count > 0 ? ` Busiest day ${formatWeekdayDate(day.date)} with ${formatNumber(day.count)} contributions.` : ''
  return `GitHub Wrapped ${stats.year} summary for @${stats.username}: ${formatNumber(stats.calendar.total)} contributions, ${formatNumber(stats.totals.commits.value)} commits, ${formatNumber(stats.totals.pullRequests.value)} pull requests, ${formatNumber(stats.totals.reviews.value)} reviews.${dayText} Archetype: ${stats.archetype.title}.`
}
