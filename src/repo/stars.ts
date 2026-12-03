/**
 * Counts the stars a repository gained in a window from GitHub's star history
 * (`GET /repos/{o}/{r}/stargazers/history`).
 *
 * The history is a list of calendar weeks, newest first, 30 per page, each with the stars of its seven days (Sunday
 * first). Quiet weeks are included, so a week's position is just how far behind the newest week it is. That lets us jump
 * straight to the (at most three) pages that hold the window instead of walking back from today. The stargazer list
 * itself is limited to repository admins and collaborators, so this is the only public source for star dates.
 */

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
  const start = Math.max(input.startMs, input.createdMs)
  const last = Math.min(input.endMs - 1, input.nowMs)
  if (last < start) return { gained: 0, pages: 0 }

  const weeks = new Map<number, number[]>()
  const fetched = new Set<number>()
  let seriesEnded = false
  let anchor = weekStartMs(input.nowMs)

  for (let round = 0; round < 2; round++) {
    const first = pageOf(positionOf(anchor, last))
    const lastPage = pageOf(positionOf(anchor, start))
    const wanted: number[] = []
    for (let page = first; page <= lastPage; page++) if (!fetched.has(page)) wanted.push(page)
    if (fetched.size + wanted.length > input.maxPages) return null

    const results = await Promise.all(wanted.map(async (page) => ({ page, history: await input.fetchPage(page) })))
    for (const { page, history } of results) {
      fetched.add(page)
      if (history.length < STAR_HISTORY_PAGE_SIZE) seriesEnded = true
      for (const week of history) weeks.set(week.startMs, week.days)
    }

    const starts = [...weeks.keys()]
    const reachesStart = seriesEnded || (starts.length > 0 && Math.min(...starts) <= start)
    const reachesEnd = starts.length > 0 && Math.max(...starts) + WEEK > last
    if (reachesStart && reachesEnd) break
    if (round === 1) return null

    const head = results.find((r) => r.history.length > 0)
    if (!head) return null
    const reanchored = head.history[0]!.startMs + (head.page - 1) * STAR_HISTORY_PAGE_SIZE * WEEK
    if (reanchored === anchor) return null
    anchor = reanchored
  }

  let gained = 0
  for (const [weekStart, days] of weeks) {
    days.forEach((stars, d) => {
      const dayStart = weekStart + d * DAY
      if (dayStart >= input.startMs && dayStart < input.endMs) gained += stars
    })
  }
  return { gained, pages: fetched.size }
}
