import { describe, expect, it } from 'vitest'
import { countStarsGained, STAR_HISTORY_PAGE_SIZE, type StarHistoryWeek } from './stars.ts'

const DAY = 86_400_000
const WEEK = 7 * DAY
const at = (iso: string): number => Date.parse(`${iso}T00:00:00Z`)

const NOW = at('2026-03-18') + 9 * 3_600_000 // a Wednesday
const CREATED = at('2021-06-09')

/** Weeks newest first, from the week of `newestWeek` back to the creation week, with `perDay` stars on listed days. */
function history(perDay: Record<string, number>, newestWeek = at('2026-03-15')): StarHistoryWeek[] {
  const weeks: StarHistoryWeek[] = []
  for (let start = newestWeek; start >= at('2021-06-06'); start -= WEEK) {
    weeks.push({ startMs: start, days: Array.from({ length: 7 }, (_, d) => perDay[new Date(start + d * DAY).toISOString().slice(0, 10)] ?? 0) })
  }
  return weeks
}

function server(weeks: StarHistoryWeek[]) {
  const requested: number[] = []
  const fetchPage = async (page: number): Promise<StarHistoryWeek[]> => {
    requested.push(page)
    return weeks.slice((page - 1) * STAR_HISTORY_PAGE_SIZE, page * STAR_HISTORY_PAGE_SIZE)
  }
  return { fetchPage, requested }
}

const window2025 = { startMs: at('2025-01-01'), endMs: at('2026-01-01'), createdMs: CREATED, nowMs: NOW, maxPages: 4 }

describe('countStarsGained', () => {
  it('jumps straight to the pages that hold the year and counts exact days at the edges', async () => {
    // 2022-12-31 and 2024-01-01 sit in the same calendar weeks as the first and last day of 2023.
    const { fetchPage, requested } = server(history({ '2022-12-31': 7, '2023-01-01': 2, '2023-06-15': 5, '2023-12-31': 3, '2024-01-01': 9 }))
    const result = await countStarsGained({ ...window2025, startMs: at('2023-01-01'), endMs: at('2024-01-01'), fetchPage })
    expect(result).toEqual({ gained: 10, pages: 3 })
    expect([...requested].sort()).toEqual([4, 5, 6])
  })

  it('needs one page for the current year and counts through today', async () => {
    const { fetchPage, requested } = server(history({ '2025-12-31': 4, '2026-01-02': 1, '2026-03-16': 6, '2026-03-18': 2 }))
    const result = await countStarsGained({ startMs: at('2026-01-01'), endMs: at('2026-03-19'), createdMs: CREATED, nowMs: NOW, maxPages: 4, fetchPage })
    expect(result).toEqual({ gained: 9, pages: 1 })
    expect(requested).toEqual([1])
  })

  it('re-anchors once when GitHub’s newest week is not the one our clock expects', async () => {
    // A browser clock 30 weeks behind makes the first guess land one page short.
    const { fetchPage, requested } = server(history({ '2025-02-02': 4, '2025-11-30': 1 }, at('2026-10-11')))
    const result = await countStarsGained({ ...window2025, fetchPage })
    expect(result?.gained).toBe(5)
    expect([...requested].sort()).toEqual([1, 2, 3, 4])
  })

  it('accepts a history that ends inside the year for a young repository', async () => {
    const weeks = history({ '2025-09-10': 3, '2025-10-01': 2 }).filter((w) => w.startMs >= at('2025-09-07'))
    const { fetchPage } = server(weeks)
    const result = await countStarsGained({ ...window2025, createdMs: at('2025-09-09'), fetchPage })
    expect(result?.gained).toBe(5)
  })

  it('answers 0 without a request when the window is outside the repository’s life', async () => {
    const { fetchPage, requested } = server(history({}))
    expect(await countStarsGained({ ...window2025, startMs: at('2019-01-01'), endMs: at('2020-01-01'), fetchPage })).toEqual({ gained: 0, pages: 0 })
    expect(await countStarsGained({ ...window2025, startMs: at('2027-01-01'), endMs: at('2028-01-01'), fetchPage })).toEqual({ gained: 0, pages: 0 })
    expect(requested).toEqual([])
  })

  it('gives up (null) rather than exceeding the page budget, or when the pages never line up', async () => {
    const { fetchPage } = server(history({ '2025-06-15': 5 }))
    expect(await countStarsGained({ ...window2025, maxPages: 2, fetchPage })).toBeNull()
    expect(await countStarsGained({ ...window2025, fetchPage: async () => [] })).toBeNull()
  })
})
