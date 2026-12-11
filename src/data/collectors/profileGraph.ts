/**
 * The contribution graph on a GitHub profile page, read from `github.com/<login>.contribs`: the JSON GitHub draws
 * that graph from. It needs no sign-in, covers only the last 53 weeks (it ignores any other range), and counts what
 * the profile shows, including private contributions when the owner turned that setting on. It is not a documented
 * API, so any surprise returns null and the run keeps its search estimate.
 */
import type { DayCount, IsoDate } from '../../stats/types.ts'
import { addDays, daysBetween, type DateSpan } from '../dates.ts'
import { AbortedError } from '../errors.ts'
import { isRecord } from '../json.ts'
import { normaliseDays } from './calendar.ts'

export const PROFILE_GRAPH_ORIGIN = 'https://github.com'
/** 52 weeks back from today, then back to that week's Sunday: the graph never starts earlier than this. */
const MAX_REACH_DAYS = 370
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export interface ProfileGraph {
  /** Every day of the span, as the profile graph counts it. */
  days: DayCount[]
}

/** Whether the graph could reach back to the first day of `span`. Saves a request for older years. */
export function graphCanCover(span: DateSpan, today: IsoDate): boolean {
  return daysBetween(span.from, today) <= MAX_REACH_DAYS
}

const isIsoDate = (value: unknown): value is IsoDate => typeof value === 'string' && ISO_DATE.test(value)
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0
const isSunday = (date: IsoDate) => new Date(`${date}T00:00:00Z`).getUTCDay() === 0

/** The days of `span` from a `.contribs` body, or null unless it covers the span and adds up to its own total. */
export function parseProfileGraph(body: unknown, span: DateSpan): ProfileGraph | null {
  if (!isRecord(body) || !Array.isArray(body.weeks)) return null
  const { from, to, total_contributions: total } = body
  if (!isIsoDate(from) || !isIsoDate(to) || !isCount(total)) return null
  // It has to start by Jan 1 and reach the day before `through`, since GitHub's "today" can trail ours by a time zone.
  if (from > span.from || to < addDays(span.to, -1)) return null

  const days = new Map<string, { count: number; level: number }>()
  let sum = 0
  for (const week of body.weeks) {
    if (!isRecord(week) || !isIsoDate(week.first_day) || !isSunday(week.first_day) || !Array.isArray(week.contribution_days)) {
      return null
    }
    for (const day of week.contribution_days) {
      if (!isRecord(day) || !isCount(day.weekday) || day.weekday > 6 || !isCount(day.count)) return null
      days.set(addDays(week.first_day, day.weekday), { count: day.count, level: isCount(day.level) ? day.level : 0 })
      sum += day.count
    }
  }
  // Days that don't add up to the graph's own total mean the format changed, so none of it can be trusted.
  if (sum !== total) return null
  return { days: normaliseDays(days, span) }
}

/** Reads the graph without credentials or a token. Null on any failure except cancellation. */
export async function fetchProfileGraph(
  fetchImpl: typeof fetch,
  login: string,
  span: DateSpan,
  signal?: AbortSignal,
): Promise<ProfileGraph | null> {
  try {
    const response = await fetchImpl(`${PROFILE_GRAPH_ORIGIN}/${encodeURIComponent(login)}.contribs`, {
      signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
    if (!response.ok) return null
    return parseProfileGraph(await response.json(), span)
  } catch {
    if (signal?.aborted) throw new AbortedError()
    return null
  }
}
