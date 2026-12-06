import { utcDate } from '../dates.ts'
import { expectArray, isRecord, str } from '../json.ts'
import type { CollectedData } from '../types.ts'
import { attempt, type CollectContext } from './context.ts'

export const STAR_PAGE_SIZE = 100
export const STAR_MAX_PAGES = 5
const PAGE_SIZE = STAR_PAGE_SIZE
const MAX_PAGES = STAR_MAX_PAGES
/** Media type that adds `starred_at` to each entry. */
const STAR_ACCEPT = 'application/vnd.github.star+json'

interface StarPage {
  /** Entries on the page, whether or not their date parsed. */
  length: number
  dates: string[]
}

function parseStarPage(json: unknown): StarPage {
  const entries = expectArray(json, 'starred repos')
  const dates = entries.flatMap((entry) => {
    const starredAt = isRecord(entry) ? str(entry.starred_at) : null
    const date = starredAt ? utcDate(starredAt) : null
    return date ? [date] : []
  })
  return { length: entries.length, dates }
}

/**
 * Repos the user starred during the year. The API lists stars newest first, so we page until we pass Jan 1 or
 * hit the page cap (500 stars). Hitting the cap before reaching the year marks the number incomplete; never
 * reaching the year at all (a past year with >500 newer stars) means we simply do not know.
 */
export async function fetchStarsGiven(ctx: CollectContext): Promise<CollectedData['starsGiven']> {
  const result = await attempt(ctx, 'the repositories you starred', async () => {
    let total = 0
    let reachedYear = false
    for (let page = 1; page <= MAX_PAGES; page++) {
      const path = `/users/${encodeURIComponent(ctx.login)}/starred?per_page=${PAGE_SIZE}&page=${page}`
      const batch = await ctx.client.get(path, parseStarPage, { accept: STAR_ACCEPT, step: 'stars' })
      for (const date of batch.dates) {
        if (date > ctx.span.to) continue
        reachedYear = true
        if (date >= ctx.span.from) total++
      }
      const oldest = batch.dates.at(-1)
      if (batch.length < PAGE_SIZE || (oldest !== undefined && oldest < ctx.span.from)) {
        return { total, ok: true, incomplete: false }
      }
    }
    return { total, ok: reachedYear, incomplete: true }
  })
  return result ?? { total: 0, ok: false, incomplete: false }
}
