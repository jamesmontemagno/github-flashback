/**
 * Counts the stars a repository gained in a window from GitHub's star history
 * (`GET /repos/{o}/{r}/stargazers/history`).
 *
 * The history is a list of calendar weeks, newest first, 30 per page, each with the stars of its seven days (Sunday
 * first). Quiet weeks are included, so a week's position is just how far behind the newest week it is. That lets us jump
 * straight to the (at most three) pages that hold the window instead of walking back from today. The stargazer list
 * itself is limited to repository admins and collaborators, so this is the only public source for star dates.
 */

import { formatDate, formatInt, MONTH_NAMES } from '../app/fmt.ts'

export const STAR_HISTORY_PAGE_SIZE = 30

const DAY = 86_400_000
const WEEK = 7 * DAY

export interface StarHistoryWeek {
  /** Epoch ms of the first day of the week. */
  startMs: number
  /** Stars on each day of the week, first day first. */
  days: number[]
}

export interface StarGainInput {
  /** Window start, epoch ms (inclusive). */
  startMs: number
  /** Window end, epoch ms (exclusive). */
  endMs: number
  createdMs: number
  nowMs: number
  /** One 1-based page of the history, newest week first. May be short or empty past the repository's first week. */
  fetchPage: (page: number) => Promise<StarHistoryWeek[]>
  maxPages: number
}

export interface StarGainResult {
  gained: number
  pages: number
  series?: StarSeries
}

export interface StarSeries {
  from: string
  points: { through: string; total: number }[]
}

export interface RepoStarHistory {
  year: StarSeries | null
  lifetime: StarSeries | null
}

type StarRange = keyof RepoStarHistory
interface StarTick { x: number; label: string }

const dateAt = (ms: number): string => new Date(ms).toISOString().slice(0, 10)
const dayFloor = (ms: number): number => Math.floor(ms / DAY) * DAY

/** Group calendar months into at most 24 cumulative points, including the last covered day. */
export function starSeries(from: number, last: number, buckets: ReadonlyMap<string, number> = new Map()): StarSeries {
  const start = new Date(from)
  const end = new Date(last)
  const months = (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + end.getUTCMonth() - start.getUTCMonth() + 1
  const stride = Math.ceil(months / 24)
  const points: StarSeries['points'] = []
  let total = 0
  for (let i = 0; i < months; i++) {
    const month = start.getUTCMonth() + i
    total += buckets.get(dateAt(Date.UTC(start.getUTCFullYear(), month, 1)).slice(0, 7)) ?? 0
    if ((i + 1) % stride === 0 || i === months - 1) {
      points.push({ through: dateAt(Math.min(last, Date.UTC(start.getUTCFullYear(), month + 1, 1) - 1)), total })
    }
  }
  return { from: dateAt(from), points }
}

export function starHistoryRanges(history: RepoStarHistory | undefined, year: number): { range: StarRange; label: string; series: StarSeries | null | undefined }[] {
  return [
    { range: 'year', label: `${year} stars gained`, series: history?.year },
    { range: 'lifetime', label: 'Stars since creation', series: history?.lifetime },
  ]
}

export const STAR_HISTORY_BASIS = 'Stars still counted by GitHub'

export function starHistorySummary(history: RepoStarHistory | undefined, year: number): string {
  return starHistoryRanges(history, year).map(({ label, series }) => {
    const last = series?.points.at(-1)
    return `${label}: ${last ? `${formatInt(last.total)} through ${formatDate(last.through, 'short')}` : 'history unavailable'}.`
  }).join(' ')
}

export function starPlot({ from, points }: StarSeries, range: StarRange) {
  const start = Date.parse(from)
  const last = points.at(-1)!
  const end = Date.parse(last.through)
  const span = end + DAY - start
  const xAt = (ms: number) => (ms - start) / span
  const max = Math.max(1, last.total)
  const dots = points.map((point) => ({ ...point, x: xAt(Date.parse(point.through) + DAY), y: point.total / max }))
  const ticks: StarTick[] = []
  if (range === 'year') {
    for (const { through, x } of dots) {
      ticks.push({ x, label: MONTH_NAMES[Number(through.slice(5, 7)) - 1]!.slice(0, 3) })
    }
  } else {
    for (let year = new Date(start).getUTCFullYear(); Date.UTC(year, 0, 1) <= end; year++) {
      ticks.push({ x: xAt(Math.max(start, Date.UTC(year, 0, 1))), label: String(year) })
    }
  }
  return { dots, ticks }
}

/** Leave room for the range's last label without dropping any measured points. */
export function spaceStarTicks(ticks: StarTick[], gap: number): StarTick[] {
  const first = ticks[0], last = ticks.at(-1)
  if (!first || !last) return []
  const spaced = [first]
  if (last.x - first.x < gap) return spaced
  for (const tick of ticks.slice(1, -1)) {
    if (tick.x - spaced.at(-1)!.x >= gap && last.x - tick.x >= gap) spaced.push(tick)
  }
  return [...spaced, last]
}

/** Sunday 00:00 UTC of the week holding `ms` (1970-01-01 was a Thursday). */
const weekStartMs = (ms: number): number => {
  const day = Math.floor(ms / DAY)
  return (day - ((day + 4) % 7)) * DAY
}

/** How many weeks behind the newest listed week `ms` falls (0 = newest). */
const positionOf = (anchorMs: number, ms: number): number => Math.max(0, Math.ceil((anchorMs - ms) / WEEK))

const pageOf = (position: number): number => Math.floor(position / STAR_HISTORY_PAGE_SIZE) + 1

/**
 * `null` when the pages could not be lined up with the window (or would exceed `maxPages`), so the caller can degrade.
 * A first guess assumes GitHub's newest week is the current UTC week; if the pages disagree, it re-anchors once.
 */
export async function countStarsGained(input: StarGainInput): Promise<StarGainResult | null> {
  const start = Math.max(input.startMs, dayFloor(input.createdMs))
  const last = Math.min(input.endMs - 1, input.nowMs)
  if (last < start) return { gained: 0, pages: 0 }

  const weeks = new Map<number, number[]>()
  const fetched = new Set<number>()
  let anchor = weekStartMs(input.nowMs)

  for (let round = 0; round < 2; round++) {
    const first = pageOf(positionOf(anchor, last))
    const lastPage = pageOf(positionOf(anchor, start))
    const wanted: number[] = []
    for (let page = first; page <= lastPage; page++) if (!fetched.has(page)) wanted.push(page)
    if (fetched.size + wanted.length > input.maxPages) return null

    const results: { page: number; history: StarHistoryWeek[] }[] = []
    for (let i = 0; i < wanted.length; i += 4) {
      results.push(...await Promise.all(wanted.slice(i, i + 4).map(async (page) => ({ page, history: await input.fetchPage(page) }))))
    }
    for (const { page, history } of results) {
      fetched.add(page)
      for (const week of history) weeks.set(week.startMs, week.days)
    }

    let covered = true
    for (let week = weekStartMs(start); week <= last; week += WEEK) {
      if (!weeks.has(week)) {
        covered = false
        break
      }
    }
    if (covered) break
    if (round === 1) return null

    const head = results.find((r) => r.history.length > 0)
    if (!head) return null
    const reanchored = head.history[0]!.startMs + (head.page - 1) * STAR_HISTORY_PAGE_SIZE * WEEK
    if (reanchored === anchor) return null
    anchor = reanchored
  }

  const buckets = new Map<string, number>()
  for (const [weekStart, days] of weeks) {
    days.forEach((stars, d) => {
      const dayStart = weekStart + d * DAY
      if (stars > 0 && dayStart >= start && dayStart <= last) {
        const month = dateAt(dayStart).slice(0, 7)
        buckets.set(month, (buckets.get(month) ?? 0) + stars)
      }
    })
  }
  const series = starSeries(start, last, buckets)
  return { gained: series.points.at(-1)!.total, pages: fetched.size, series }
}
