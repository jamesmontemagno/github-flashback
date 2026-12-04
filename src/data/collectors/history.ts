/**
 * Lifetime contribution totals per year ("Your years on GitHub").
 *
 * Only a Boost token can read these: GraphQL's `contributionsCollection` gives one year's calendar total, so a single
 * query asks for every year since the account was created, one alias per year. It must stay optional and never fail
 * a run: `null` means "not available".
 */
import { dig, isRecord } from '../json.ts'
import type { YearHistoryEntry } from '../../stats/types.ts'
import type { CollectContext } from './context.ts'

/** GitHub accounts exist from 2007; anything earlier is noise. */
const EARLIEST_YEAR = 2007

/** One aliased `contributionsCollection` per year, oldest first. */
export function historyQuery(years: readonly number[]): string {
  const fields = years
    .map((year) => `y${year}: contributionsCollection(from:"${year}-01-01T00:00:00Z",to:"${year}-12-31T23:59:59Z"){ contributionCalendar{ totalContributions } }`)
    .join('\n    ')
  return `query($login:String!){\n  user(login:$login){\n    ${fields}\n  }\n}`
}

/** `user.y{year}.contributionCalendar.totalContributions` as year -> count. Throws when there is nothing usable. */
export function parseYearTotals(json: unknown): Map<number, number> {
  const user = dig(json, 'user')
  if (!isRecord(user)) throw new TypeError('Expected a user')
  const totals = new Map<number, number>()
  for (const [key, value] of Object.entries(user)) {
    const match = /^y(\d{4})$/.exec(key)
    const total = dig(value, 'contributionCalendar', 'totalContributions')
    if (!match || typeof total !== 'number' || !Number.isFinite(total) || total < 0) continue
    totals.set(Number(match[1]), Math.round(total))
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

/** Token runs only. Every year from the one the account was created through `ctx.year`. */
export async function fetchYearHistory(ctx: CollectContext, createdAt: string): Promise<YearHistoryEntry[] | null> {
  const joined = new Date(createdAt).getUTCFullYear()
  const first = Number.isFinite(joined) ? Math.max(EARLIEST_YEAR, joined) : ctx.year
  const years = Array.from({ length: Math.max(0, ctx.year - first + 1) }, (_, index) => first + index)
  if (years.length === 0) return null
  const result = await ctx.client.graphql(historyQuery(years), { login: ctx.login }, parseYearTotals, { step: 'history' })
  return toYearHistory(result.data, ctx.year)
}
