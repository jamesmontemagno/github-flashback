/**
 * Budget awareness for two uncached profiles. Unauthenticated GitHub allows 60 core requests an hour and one profile
 * costs several of them, so we peek at `/rate_limit` (free: it does not count against the limit) before starting.
 */

const RATE_LIMIT_URL = 'https://api.github.com/rate_limit'

/** Conservative core-request cost of loading one uncached profile without a token. */
export const CORE_COST_PER_USER = 10

/** Searches one profile makes in a quick comparison, however busy it is (see `quick` in `data/collect.ts`). */
export const QUICK_SEARCHES_PER_USER = 11

/** Anonymous Search is capped at 10 a minute, so each search takes about this long including the response. */
export const ANONYMOUS_SEARCH_SECONDS = 8

/** A fresh profile takes roughly this long without a token. */
export const SECONDS_PER_UNCACHED_USER = QUICK_SEARCHES_PER_USER * ANONYMOUS_SEARCH_SECONDS

export interface RateLimitSnapshot {
  remaining: number
  limit: number
  /** Epoch seconds when the window resets. */
  resetAt: number
}

export interface BudgetAssessment {
  ok: boolean
  /** Core requests the uncached profiles are expected to need. */
  needed: number
  remaining: number
  limit: number
  resetAt: number | null
  uncached: number
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export function parseRateLimit(body: unknown): RateLimitSnapshot | null {
  if (typeof body !== 'object' || body === null) return null
  const resources = (body as { resources?: { core?: Record<string, unknown> } }).resources
  const core = resources?.core
  if (!core) return null
  const remaining = num(core.remaining)
  const limit = num(core.limit)
  const resetAt = num(core.reset)
  if (remaining === null || limit === null || resetAt === null) return null
  return { remaining, limit, resetAt }
}

/** Returns null on any failure: a flaky preflight must never block a comparison. */
export async function fetchRateLimit(fetchImpl: FetchLike = (input, init) => fetch(input, init), signal?: AbortSignal): Promise<RateLimitSnapshot | null> {
  try {
    const response = await fetchImpl(RATE_LIMIT_URL, { headers: { Accept: 'application/vnd.github+json' }, signal })
    if (!response.ok) return null
    return parseRateLimit(await response.json())
  } catch {
    return null
  }
}

export interface AssessInput {
  snapshot: RateLimitSnapshot | null
  /** Profiles that are not already cached and so must be fetched. */
  uncached: number
  authenticated: boolean
}

export function assessBudget({ snapshot, uncached, authenticated }: AssessInput): BudgetAssessment {
  const needed = uncached * CORE_COST_PER_USER
  const base = {
    needed,
    remaining: snapshot?.remaining ?? 0,
    limit: snapshot?.limit ?? 0,
    resetAt: snapshot?.resetAt ?? null,
    uncached,
  }
  if (authenticated || uncached === 0 || snapshot === null) return { ...base, ok: true }
  return { ...base, ok: snapshot.remaining >= needed }
}

/** Rough wait for profiles still to load, shown as the time left. Zero with a token, which overlaps both sides. */
export function estimateSeconds(uncached: number, authenticated: boolean): number {
  return authenticated ? 0 : uncached * SECONDS_PER_UNCACHED_USER
}
