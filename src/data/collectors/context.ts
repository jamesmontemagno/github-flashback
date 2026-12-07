import type { GitHubClient } from '../client.ts'
import { rangeQuery, type DateSpan } from '../dates.ts'
import { AbortedError, HttpError, InvalidTokenError, NetworkError, RateLimitError } from '../errors.ts'
import type { Counted } from '../types.ts'
import { SearchBatcher } from './graphqlSearch.ts'

/** Everything a collector needs; built once per run by `collectAll`. */
export interface CollectContext {
  client: GitHubClient
  /** Canonical login as returned by GitHub. */
  login: string
  year: number
  /** Jan 1 .. through. */
  span: DateSpan
  /** `span` as a GitHub search date range. */
  range: string
  warn: (message: string) => void
  /** Called whenever a rate limit made a collector give up on something. */
  noteRateLimited: () => void
  /**
   * True for a token run that must stay strictly public: every search is limited to public repositories
   * (`is:public`) and nothing derived from private repositories is collected.
   */
  publicOnly: boolean
  /** Known token owner, when sign-in has already resolved it. */
  viewer: string | null
  /** Token runs: batches issue/repository searches through GraphQL (REST Search is the fallback). */
  searchBatch: SearchBatcher | null
}

export function makeContext(
  client: GitHubClient,
  login: string,
  year: number,
  span: DateSpan,
  hooks: Pick<CollectContext, 'warn' | 'noteRateLimited'> & { publicOnly?: boolean; graphqlSearch?: boolean; viewer?: string | null },
): CollectContext {
  const { publicOnly = false, graphqlSearch = false, viewer = null, ...rest } = hooks
  const searchBatch = graphqlSearch && client.authenticated ? new SearchBatcher(client) : null
  return { client, login, year, span, range: rangeQuery(span), publicOnly, viewer, searchBatch, ...rest }
}

export const failedCount = (): Counted => ({ total: 0, ok: false, incomplete: false })

function describeFailure(error: unknown): string {
  if (error instanceof RateLimitError) return "GitHub's rate limit was reached"
  if (error instanceof NetworkError) return 'the network connection dropped'
  if (error instanceof HttpError) {
    return error.status === 422 ? "GitHub couldn't run that search" : `GitHub answered with HTTP ${error.status}`
  }
  return 'something unexpected happened'
}

/** Errors the user (or their browser) must resolve; they are never swallowed into a warning. */
export function isFatal(error: unknown): error is AbortedError | InvalidTokenError {
  return error instanceof AbortedError || error instanceof InvalidTokenError
}

/**
 * Runs one optional piece of the collection. Failures become a warning and `null`; only cancellation and an
 * invalid token (which the user must fix) still propagate.
 */
export async function attempt<T>(ctx: CollectContext, what: string, run: () => Promise<T>): Promise<T | null> {
  try {
    return await run()
  } catch (error) {
    if (isFatal(error)) throw error
    if (error instanceof RateLimitError) ctx.noteRateLimited()
    ctx.warn(`Couldn't get ${what}: ${describeFailure(error)}.`)
    return null
  }
}

export interface Settled<T> {
  values: T[]
  failed: number
}

/**
 * Awaits several requests that together make up one stat. Failed requests are dropped and reported with a
 * single warning (not one per request); only cancellation and an invalid token propagate.
 */
export async function settleAll<T>(ctx: CollectContext, what: string, jobs: Promise<T>[]): Promise<Settled<T>> {
  const results = await Promise.allSettled(jobs)
  const values: T[] = []
  const errors: unknown[] = []
  for (const result of results) {
    if (result.status === 'fulfilled') values.push(result.value)
    else errors.push(result.reason)
  }
  const fatal = errors.find(isFatal)
  if (fatal) throw fatal
  if (errors.length > 0) {
    if (errors.some((error) => error instanceof RateLimitError)) ctx.noteRateLimited()
    const reason = describeFailure(errors[0])
    ctx.warn(
      values.length === 0
        ? `Couldn't get ${what}: ${reason}.`
        : `Only part of ${what} could be fetched (${errors.length} of ${jobs.length} searches failed: ${reason}).`,
    )
  }
  return { values, failed: errors.length }
}
