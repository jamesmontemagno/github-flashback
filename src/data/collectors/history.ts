/**
 * Lifetime contribution totals per year ("Your years on GitHub").
 *
 * GitHub has no official source for these without a token, so this comes from the third-party
 * github-contributions-api.jogruber.de service and is ONLY fetched when the visitor opted in to the exact calendar
 * (it learns the username). It must stay optional and never fail a run: `null` means "not available".
 *
 * `?y=all` answers with a `total` map of every year since the account was created ({"2019": 1715, ...}) in ONE
 * request (the day-by-day `contributions` array it ships alongside is ignored), so that is the primary path. If
 * `y=all` is unusable (an unexpected body, a rejected parameter) we fall back to a bounded run of per-year requests,
 * newest first. If the service itself is down, rate limited or does not know the user, we give up quietly instead of
 * hammering it with more requests.
 */
import { isAbortError, type GitHubClient } from '../client.ts'
import { HttpError, NetworkError } from '../errors.ts'
import { expectRecord, isRecord } from '../json.ts'
import type { YearHistoryEntry } from '../../stats/types.ts'
import { CALENDAR_ORIGIN } from './calendar.ts'

/** Most per-year requests the fallback may make (the newest years win). */
export const FALLBACK_YEAR_CAP = 8
/** GitHub accounts exist from 2007; anything earlier in a payload is noise. */
const EARLIEST_YEAR = 2007

export interface HistoryOptions {
  /** Injectable clock (tests). Years after this one are ignored. */
  now?: Date
}

/** `total` of a contributions payload as year -> count. Throws when there is nothing usable. */
export function parseYearTotals(json: unknown): Map<number, number> {
  const root = expectRecord(json, 'contribution history')
  if (!isRecord(root.total)) throw new TypeError('Expected total to be an object')
  const totals = new Map<number, number>()
  for (const [key, value] of Object.entries(root.total)) {
    if (!/^\d{4}$/.test(key)) continue
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) continue
    totals.set(Number(key), Math.round(value))
  }
  if (totals.size === 0) throw new TypeError('No yearly totals in contribution history')
  return totals
}

/**
 * Oldest-first entries with implausible years dropped and the leading run of empty years (before the first
 * contribution) trimmed. `null` when nothing is left, i.e. the account has no contributions to chart.
 */
export function toYearHistory(totals: ReadonlyMap<number, number>, nowYear: number): YearHistoryEntry[] | null {
  const entries = [...totals]
    .filter(([year]) => year >= EARLIEST_YEAR && year <= nowYear)
    .map(([year, total]) => ({ year, total }))
    .sort((a, b) => a.year - b.year)
  const firstActive = entries.findIndex((entry) => entry.total > 0)
  return firstActive === -1 ? null : entries.slice(firstActive)
}

/** The service is down, throttling us or does not know this user: more requests would not help. */
function isServiceUnavailable(error: unknown): boolean {
  if (error instanceof NetworkError) return true
  return error instanceof HttpError && (error.status === 404 || error.status === 429 || error.status >= 500)
}

/** Newest-first per-year requests; stops at the first failure so the chart never has a hole in the middle. */
async function fetchPerYear(client: GitHubClient, base: string, nowYear: number): Promise<YearHistoryEntry[] | null> {
  const years = Array.from({ length: FALLBACK_YEAR_CAP }, (_, index) => nowYear - index)
  const results = await Promise.allSettled(years.map((year) => client.getExternal(`${base}?y=${year}`, parseYearTotals)))
  const totals = new Map<number, number>()
  for (const [index, result] of results.entries()) {
    if (result.status === 'rejected' && isAbortError(result.reason)) throw result.reason
    const year = years[index] as number
    const total = result.status === 'fulfilled' ? result.value.get(year) : undefined
    if (total === undefined) break
    totals.set(year, total)
  }
  return toYearHistory(totals, nowYear)
}

/** `null` when the service is unavailable or has nothing to chart; only cancellation propagates. */
export async function fetchYearHistory(
  client: GitHubClient,
  login: string,
  options: HistoryOptions = {},
): Promise<YearHistoryEntry[] | null> {
  const nowYear = (options.now ?? new Date()).getUTCFullYear()
  const base = `${CALENDAR_ORIGIN}/v4/${encodeURIComponent(login)}`
  try {
    return toYearHistory(await client.getExternal(`${base}?y=all`, parseYearTotals), nowYear)
  } catch (error) {
    if (isAbortError(error)) throw error
    if (isServiceUnavailable(error)) return null
  }
  return fetchPerYear(client, base, nowYear)
}
