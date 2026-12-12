import { daysBetween, rangeQuery, splitSpan, type DateSpan } from '../dates.ts'
import { SkippedError } from '../errors.ts'
import { attempt, type CollectContext } from './context.ts'
import { searchPage, type SearchPage, type SearchRequest } from './search.ts'

const PAGE_SIZE = 100
const SEARCH_LIMIT = 1_000

/** Split days first, then seconds, so even a day with over 1,000 matches can be paged completely. */
function splitRange(span: DateSpan): DateSpan[] {
  if (span.from.length === 10 && span.to.length === 10 && daysBetween(span.from, span.to) > 0) return splitSpan(span, 2)
  const from = Date.parse(span.from.length === 10 ? `${span.from}T00:00:00Z` : span.from) / 1000
  const to = Date.parse(span.to.length === 10 ? `${span.to}T23:59:59Z` : span.to) / 1000
  if (from >= to) return []
  const middle = Math.floor((from + to) / 2)
  const iso = (seconds: number) => new Date(seconds * 1000).toISOString().replace('.000Z', 'Z')
  return [{ from: iso(from), to: iso(middle) }, { from: iso(middle + 1), to: iso(to) }]
}

interface FullSearch<T> {
  kind: 'commits' | 'issues'
  terms: string[]
  date: 'created' | 'author-date'
  sort: string
  step: string
  what: string
  parse: (item: unknown) => T | null
  key: (item: T) => string
  onPage?: (page: SearchPage<T>) => void
  /** Aborting this stops paging and subdividing, and keeps what was read (see `CollectContext.settle`). */
  settle?: AbortSignal | null
  /** Called with 1 as a page the visitor could skip is requested, and with -1 once it is answered or dropped. */
  onRequest?: (change: 1 | -1) => void
}

export interface FullSearchResult<T> extends SearchPage<T> {
  complete: boolean
  /** `settle` stopped the search early and every page read was full and consistent, so the rest can be projected. */
  settled?: boolean
}

function requestFor<T>(span: DateSpan, options: FullSearch<T>): SearchRequest {
  return {
    kind: options.kind,
    terms: [...options.terms, `${options.date}:${rangeQuery(span)}`],
    sort: options.sort,
    step: options.step,
    perPage: PAGE_SIZE,
  }
}

/** A page beyond a range's first one. It is dropped, unsent, once the visitor skips the rest. */
async function skippablePage<T>(ctx: CollectContext, request: SearchRequest, options: FullSearch<T>): Promise<SearchPage<T> | 'skipped'> {
  options.onRequest?.(1)
  try {
    return await searchPage(ctx, { ...request, cancel: options.settle ?? undefined }, options.parse)
  } catch (error) {
    if (error instanceof SkippedError) return 'skipped'
    throw error
  } finally {
    options.onRequest?.(-1)
  }
}

/** Read every accessible result, subdividing the query instead of stopping at GitHub's 1,000-result cap. */
export async function fullSearch<T>(ctx: CollectContext, span: DateSpan, options: FullSearch<T>): Promise<FullSearchResult<T>> {
  const request = requestFor(span, options)
  return readRange(ctx, span, options, request, await searchPage(ctx, request, options.parse))
}

async function readRange<T>(
  ctx: CollectContext,
  span: DateSpan,
  options: FullSearch<T>,
  request: SearchRequest,
  first: SearchPage<T>,
): Promise<FullSearchResult<T>> {
  const { settle } = options
  options.onPage?.(first)
  if (first.total > SEARCH_LIMIT && !settle?.aborted) {
    const ranges = splitRange(span)
    if (ranges.length) {
      // Keep the parent response as a lower-bound fallback if a child query fails.
      const children = await Promise.all(ranges.map((range) =>
        attempt(ctx, options.what, async () => {
          const childRequest = requestFor(range, options)
          const page = await skippablePage(ctx, childRequest, options)
          return page === 'skipped' ? page : readRange(ctx, range, options, childRequest, page)
        }),
      ))
      const read = children.filter((child): child is FullSearchResult<T> => child !== null && child !== 'skipped')
      const allRead = read.length === children.length
      const items = new Map<string, T>()
      for (const item of [...first.items, ...read.flatMap((child) => child.items)]) items.set(options.key(item), item)
      const total = allRead ? read.reduce((sum, child) => sum + child.total, 0) : first.total
      const incomplete = first.incomplete || total !== first.total || children.some((child) => !child) || read.some((child) => child.incomplete)
      const cutShort = children.includes('skipped') || read.some((child) => child.settled)
      return {
        total,
        items: [...items.values()],
        incomplete,
        complete: allRead && read.every((child) => child.complete) && items.size === total && !incomplete,
        ...(cutShort && !incomplete && read.every((child) => child.complete || child.settled) ? { settled: true } : {}),
      }
    }
  }

  const items = new Map<string, T>()
  let incomplete = first.incomplete
  let received = 0
  let pagesRead = 0
  const record = (page: SearchPage<T>) => {
    incomplete ||= page.incomplete || page.total !== first.total
    received += page.items.length
    pagesRead++
    for (const item of page.items) items.set(options.key(item), item)
  }
  record(first)
  const cursors = new Set<string>()
  let previous = first
  let cutShort = false
  const pages = Math.ceil(Math.min(first.total, SEARCH_LIMIT) / PAGE_SIZE)
  for (let page = 2; page <= pages; page++) {
    if (previous.items.length === 0 || previous.nextCursor === null) break
    const after = previous.nextCursor
    if (after && cursors.has(after)) break
    if (after) cursors.add(after)
    if (settle?.aborted) {
      cutShort = true
      break
    }
    const next = await attempt(ctx, options.what, () => skippablePage(ctx, { ...request, page, after }, options))
    if (next === 'skipped') {
      cutShort = true
      break
    }
    if (!next) break
    record(next)
    options.onPage?.(next)
    previous = next
  }
  const complete = !incomplete && items.size === first.total
  // A short or repeated page means GitHub held results back or they shifted, so the unread part cannot be projected.
  const settled = cutShort && !incomplete && items.size === received && received === pagesRead * PAGE_SIZE
  if (!complete && !settled) ctx.warn(`Not all of ${options.what} could be loaded; counts and repository activity may be incomplete.`)
  return { total: first.total, incomplete, items: [...items.values()], complete, ...(settled ? { settled } : {}) }
}
