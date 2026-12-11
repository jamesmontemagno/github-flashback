/** GitHub-style contribution heatmap: pure grid maths + an animated, theme-coloured renderer. */
import type { DayCount } from '../stats/types.ts'
import { mixColors, withAlpha } from './color.ts'
import { type DrawEnv, withState } from './env.ts'
import type { Rect } from './layout.ts'
import { clamp, easeOutBack, easeOutCubic, lerp, progress as windowProgress } from './motion.ts'
import { fillRoundRect, roundRect } from './shapes.ts'
import { drawText } from './text.ts'
import { hashSeed, mulberry32 } from '../util/rng.ts'

export interface HeatmapCell {
  date: string
  count: number
  level: number
  /** Column index in 'weeks-columns' orientation (week number from the first day). */
  week: number
  /** Row index 0..6 within the week, relative to `weekStart`. */
  weekday: number
  /** Index in the input array. */
  index: number
}

export interface HeatmapGrid {
  cells: HeatmapCell[]
  /** Number of week columns. */
  weeks: number
}

const DAY_MS = 86_400_000

function utcDay(date: string): number {
  return Date.parse(`${date}T00:00:00Z`) / DAY_MS
}

/**
 * Places days on a week grid. `weekStart` 0 = Sunday-first rows (GitHub default), 1 = Monday-first. Gaps in the
 * input keep their true position (placement uses date arithmetic, not array index). Invalid dates are skipped.
 */
export function computeHeatmapGrid(days: readonly DayCount[], weekStart: 0 | 1 = 0): HeatmapGrid {
  const valid = days.map((d, index) => ({ d, index, day: utcDay(d.date) })).filter((v) => Number.isFinite(v.day))
  const first = valid[0]
  if (!first) return { cells: [], weeks: 0 }
  const firstDow = (((first.day + 4) % 7) + 7) % 7 // 1970-01-01 was a Thursday (4)
  const firstRow = (firstDow - weekStart + 7) % 7
  const cells: HeatmapCell[] = []
  let weeks = 0
  for (const { d, index, day } of valid) {
    const offset = day - first.day + firstRow
    if (offset < 0) continue
    const week = Math.floor(offset / 7)
    cells.push({ date: d.date, count: d.count, level: clamp(Math.round(d.level), 0, 4), week, weekday: offset % 7, index })
    weeks = Math.max(weeks, week + 1)
  }
  return { cells, weeks }
}

/** One meter column per calendar week, using the same alignment and gaps as the day cells. */
export function weeklyContributions(days: readonly DayCount[]): number[] {
  const grid = computeHeatmapGrid(days)
  const totals = new Array<number>(grid.weeks).fill(0)
  for (const cell of grid.cells) totals[cell.week] += cell.count
  return totals
}

export interface HeatmapOptions {
  /** 'weeks-columns' = GitHub layout (weeks left to right, 7 rows). 'weeks-rows' = transposed (7 columns, weeks down). */
  orientation?: 'weeks-columns' | 'weeks-rows'
  /** 0..1 reveal. The empty grid fades in first, then cells pop in a wave (default 1). */
  progress?: number
  /** 'sweep' = wave from the first week to the last, 'scatter' = seeded random order. */
  reveal?: 'sweep' | 'scatter'
  /** Gap between cells as a fraction of the cell size (default 0.2). */
  gap?: number
  /** Corner radius as a fraction of the cell size (default 0.24). */
  radius?: number
  weekStart?: 0 | 1
  /** Draws month labels above the columns ('weeks-columns' only). */
  monthLabels?: boolean
  /** Where the grid sits inside `rect` when it does not fill it. Default 'center'. */
  align?: 'center' | 'start'
  /** Ring + glow around one date (e.g. the busiest day). `progress` 0..1 animates it in. */
  highlight?: { date: string; color?: string; progress?: number }
  seed?: number
}

export interface HeatmapLayout {
  /** Bounding box of the cells (excludes month labels). */
  grid: Rect
  cell: number
  gap: number
  cols: number
  rows: number
  /** Height reserved for month labels above `grid`. */
  labelH: number
}

/** Pure sizing: the largest cell that fits `grid` into `rect` with the requested gap ratio. */
export function heatmapLayout(weeks: number, rect: Rect, opts: Pick<HeatmapOptions, 'orientation' | 'gap' | 'monthLabels' | 'align'> = {}): HeatmapLayout {
  const g = opts.gap ?? 0.2
  const transposed = opts.orientation === 'weeks-rows'
  const cols = transposed ? 7 : Math.max(1, weeks)
  const rows = transposed ? Math.max(1, weeks) : 7
  const labels = opts.monthLabels === true && !transposed
  const labelUnits = labels ? 1.7 : 0
  const cell = Math.max(0, Math.min(rect.w / (cols + g * (cols - 1)), rect.h / (rows + g * (rows - 1) + labelUnits)))
  const gap = cell * g
  const labelH = cell * labelUnits
  const gw = cols * cell + (cols - 1) * gap
  const gh = rows * cell + (rows - 1) * gap
  const start = opts.align === 'start'
  const x = start ? rect.x : rect.x + (rect.w - gw) / 2
  const y = (start ? rect.y : rect.y + (rect.h - gh - labelH) / 2) + labelH
  return { grid: { x, y, w: gw, h: gh }, cell, gap, cols, rows, labelH }
}

export interface HeatmapResult extends HeatmapLayout {
  /** Rect of the cell for a date, or undefined when the date is not in the data. */
  rectOfDate(date: string): Rect | undefined
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/**
 * Week columns that get a month label: the column holding the 1st of each month (plus the first column), with labels
 * closer than 3 columns to the previous one dropped so they never collide. `month` is 0-based (0 = January).
 */
export function monthLabelColumns(grid: HeatmapGrid): { week: number; month: number }[] {
  const out: { week: number; month: number }[] = []
  const firstCell = grid.cells[0]
  if (!firstCell) return out
  out.push({ week: firstCell.week, month: Number(firstCell.date.slice(5, 7)) - 1 })
  for (const c of grid.cells) {
    if (c.date.slice(8, 10) !== '01') continue
    const last = out[out.length - 1]
    if (last && c.week - last.week < 3) {
      if (last.week === firstCell.week && out.length === 1) out.pop()
      else continue
    }
    out.push({ week: c.week, month: Number(c.date.slice(5, 7)) - 1 })
  }
  return out
}

/**
 * Draws the contribution heatmap into `rect` (px, top-left origin), coloured by `theme.heat[level]`. Cells are sized
 * square and centred. `progress` 0..1: first 12% fades the empty grid in, then each active cell pops (overshoot
 * ease) following the `reveal` order. Returns the layout and a `rectOfDate` lookup for callouts.
 */
export function drawHeatmap(env: DrawEnv, days: readonly DayCount[], rect: Rect, opts: HeatmapOptions = {}): HeatmapResult {
  const { ctx, theme } = env
  const grid = computeHeatmapGrid(days, opts.weekStart ?? 0)
  const lay = heatmapLayout(grid.weeks, rect, opts)
  const transposed = opts.orientation === 'weeks-rows'
  const p = clamp(opts.progress ?? 1)
  const radius = lay.cell * (opts.radius ?? 0.24)
  const pitch = lay.cell + lay.gap

  const cellRect = (c: HeatmapCell): Rect => ({
    x: lay.grid.x + (transposed ? c.weekday : c.week) * pitch,
    y: lay.grid.y + (transposed ? c.week : c.weekday) * pitch,
    w: lay.cell,
    h: lay.cell,
  })
  const byDate = new Map<string, HeatmapCell>()
  for (const c of grid.cells) byDate.set(c.date, c)
  const rectOfDate = (date: string): Rect | undefined => {
    const c = byDate.get(date)
    return c ? cellRect(c) : undefined
  }
  const result: HeatmapResult = { ...lay, rectOfDate }
  if (p <= 0 || grid.cells.length === 0 || lay.cell <= 0) return result

  const order = new Float64Array(grid.cells.length)
  if (opts.reveal === 'scatter') {
    const rng = mulberry32(hashSeed(`heatmap:${opts.seed ?? 1}`))
    for (let i = 0; i < order.length; i++) order[i] = rng()
  } else {
    const maxWeek = Math.max(1, grid.weeks - 1)
    grid.cells.forEach((c, i) => {
      order[i] = clamp((c.week + c.weekday / 14) / maxWeek)
    })
  }

  const baseFade = easeOutCubic(windowProgress(p, 0, 0.12))
  const POP = 0.22
  withState(ctx, () => {
    if (opts.monthLabels && !transposed) {
      const size = Math.max(6, lay.cell * 0.82)
      for (const m of monthLabelColumns(grid)) {
        drawText(env, MONTHS[m.month] ?? '', lay.grid.x + m.week * pitch, lay.grid.y - lay.cell * 0.55, { size, weight: 500, color: theme.textMuted, alpha: baseFade })
      }
    }

    const empty = theme.heat[0] ?? theme.cardBorder
    grid.cells.forEach((c, i) => {
      const r = cellRect(c)
      const cp = c.level > 0 ? windowProgress(p, 0.1 + (order[i] ?? 0) * (0.9 - POP - 0.1), 0.1 + (order[i] ?? 0) * (0.9 - POP - 0.1) + POP + 0.1) : 1
      const base = withAlpha(empty, baseFade)
      if (c.level === 0 || cp <= 0) {
        fillRoundRect(ctx, r, radius, base)
        return
      }
      const color = mixColors(empty, theme.heat[c.level] ?? empty, easeOutCubic(cp))
      const s = clamp(lerp(0.55, 1, easeOutBack(cp, 2.2)), 0, 1.35)
      const w = r.w * s
      const h = r.h * s
      fillRoundRect(ctx, { x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h }, radius * s, color)
    })

    const hl = opts.highlight
    const target = hl ? rectOfDate(hl.date) : undefined
    if (hl && target) {
      const hp = easeOutCubic(clamp(hl.progress ?? 1))
      if (hp > 0) {
        const color = hl.color ?? theme.accent
        const pad = lay.cell * (0.22 + (1 - hp) * 0.5)
        const glow = ctx.createRadialGradient(target.x + target.w / 2, target.y + target.h / 2, lay.cell * 0.4, target.x + target.w / 2, target.y + target.h / 2, lay.cell * 3.2)
        glow.addColorStop(0, withAlpha(color, 0.4 * hp))
        glow.addColorStop(1, withAlpha(color, 0))
        ctx.fillStyle = glow
        ctx.fillRect(target.x - lay.cell * 3.2, target.y - lay.cell * 3.2, lay.cell * 7.4, lay.cell * 7.4)
        ctx.beginPath()
        roundRect(ctx, target.x - pad, target.y - pad, target.w + pad * 2, target.h + pad * 2, radius + pad)
        ctx.lineWidth = Math.max(1.5, lay.cell * 0.12)
        ctx.strokeStyle = withAlpha(color, hp)
        ctx.stroke()
      }
    }
  })
  return result
}
