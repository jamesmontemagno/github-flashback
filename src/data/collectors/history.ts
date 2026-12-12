/**
 * Lifetime contribution totals per year ("Your years on GitHub").
 *
 * Signed-in runs use GraphQL's `contributionsCollection`, one alias per year. Keep the selected calendar and
 * its year-over-year comparison separate from older history: long histories can time out on busy accounts.
 */
import { dig, isRecord } from '../json.ts'
import type { YearHistoryEntry } from '../../stats/types.ts'
import type { CollectedData } from '../types.ts'
import { CALENDAR_FIELDS, parseGraphqlCalendar } from './calendar.ts'
import { attempt, type CollectContext } from './context.ts'

/** GitHub accounts exist from 2007; anything earlier is noise. */
const EARLIEST_YEAR = 2007
const YEARS_PER_QUERY = 5

/** One aliased `contributionsCollection` per year, oldest first. */
export function historyQuery(years: readonly number[], calendarThrough?: string): string {
  const fields = years
    .map((year) => {
      const daily = calendarThrough && year === years.at(-1)
      const end = daily ? calendarThrough : `${year}-12-31`
      const calendar = daily ? CALENDAR_FIELDS : 'totalContributions'
      return `y${year}: contributionsCollection(from:"${year}-01-01T00:00:00Z",to:"${end}T23:59:59Z"){ contributionCalendar{ ${calendar} } }`
    })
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

interface HistoryResult {
  history: YearHistoryEntry[] | null
  calendar: CollectedData['calendar'] | null
}

/** For other profiles, get the daily calendar here instead of requesting any owner-only Boost fields. */
export async function fetchYearHistory(ctx: CollectContext, createdAt: string): Promise<HistoryResult | null> {
  const joined = new Date(createdAt).getUTCFullYear()
  const first = Number.isFinite(joined) ? Math.max(EARLIEST_YEAR, joined) : ctx.year
  const years = Array.from({ length: Math.max(0, ctx.year - first + 1) }, (_, index) => first + index)
  if (years.length === 0) return null
  const needDays = ctx.viewer?.toLowerCase() !== ctx.login.toLowerCase()
  const earlier = needDays ? years.slice(0, -2) : years
  const loadTotals = async () => {
    const totals = new Map<number, number>()
    for (let start = 0; start < earlier.length; start += YEARS_PER_QUERY) {
      const query = historyQuery(earlier.slice(start, start + YEARS_PER_QUERY))
      const { data } = await ctx.client.graphql(query, { login: ctx.login }, parseYearTotals, { step: 'history' })
      for (const [year, count] of data) totals.set(year, count)
    }
    if (totals.size !== earlier.length) throw new TypeError('Incomplete contribution history')
    return totals
  }
  if (!needDays) return { history: toYearHistory(await loadTotals(), ctx.year), calendar: null }

  const query = historyQuery(years.slice(-2), ctx.span.to)
  const [recent, older] = await Promise.all([
    attempt(ctx, 'the signed-in calendar', () =>
      ctx.client.graphql(query, { login: ctx.login }, (data) => ({
        totals: parseYearTotals(data),
        days: parseGraphqlCalendar(dig(data, 'user', `y${ctx.year}`, 'contributionCalendar'), ctx.span),
      }), { step: 'history' }),
    ),
    earlier.length ? attempt(ctx, 'earlier contribution history', loadTotals) : null,
  ])
  if (recent && !recent.data.days) ctx.warn('GitHub returned an incomplete signed-in calendar.')
  const totals = new Map(older)
  for (const [year, count] of recent?.data.totals ?? []) totals.set(year, count)
  const days = recent?.data.days
  return {
    // Do not turn partial history into a lifetime total or a streak of consecutive years.
    history: totals.size === years.length ? toYearHistory(totals, ctx.year) : null,
    calendar: days ? { days, source: 'graphql', previousYearTotal: totals.get(ctx.year - 1) ?? null } : null,
  }
}
