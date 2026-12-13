/**
 * The contribution graph on a GitHub profile page, read from `github.com/<login>.contribs`: the JSON GitHub draws
 * that graph from. It needs no sign-in, covers only the last 53 weeks (it ignores any other range), and counts what
 * the profile shows, including private contributions when the owner turned that setting on. It is not a documented
 * API, so an unusable response leaves the signed-in calendar or the search estimate in place.
 */
import type { DayCount, IsoDate } from '../../stats/types.ts'
import { addDays, daysBetween, utcDate, type DateSpan } from '../dates.ts'
import { AbortedError } from '../errors.ts'
import { isRecord } from '../json.ts'
import { normaliseDays } from './calendar.ts'

export const PROFILE_GRAPH_ORIGIN = 'https://github.com'
const GRAPH_GRACE_MS = 10_000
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

const isIsoDate = (value: unknown): value is IsoDate => typeof value === 'string' && ISO_DATE.test(value) && utcDate(value) === value
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const isSunday = (date: IsoDate) => new Date(`${date}T00:00:00Z`).getUTCDay() === 0

/** The days of `span` from a `.contribs` body, or null unless it has every day of the span and its days fit its own total. */
export function parseProfileGraph(body: unknown, span: DateSpan): ProfileGraph | null {
  if (!isRecord(body) || !Array.isArray(body.weeks)) return null
  const { from, to, total_contributions: total } = body
  if (!isIsoDate(from) || !isIsoDate(to) || !isCount(total)) return null
  if (from > span.from || to < span.to) return null
  const windowDays = daysBetween(from, to) + 1
  if (body.range_days !== undefined && body.range_days !== windowDays) return null

  const days = new Map<string, { count: number; level: number }>()
  let sum = 0
  for (const week of body.weeks) {
    if (!isRecord(week) || !isIsoDate(week.first_day) || !isSunday(week.first_day) || !Array.isArray(week.contribution_days)) {
      return null
    }
    for (const day of week.contribution_days) {
      if (!isRecord(day) || !isCount(day.weekday) || day.weekday > 6 || !isCount(day.count)) return null
      const date = addDays(week.first_day, day.weekday)
      if (date < from || date > to || days.has(date)) return null
      days.set(date, { count: day.count, level: isCount(day.level) ? day.level : 0 })
      sum += day.count
    }
  }
  // Check before normalisation can turn a missing date into a zero. GitHub sometimes omits the window's first
  // week; that is fine when it falls before the span, but every day of the span must be there.
  const spanDays = daysBetween(span.from, span.to) + 1
  let covered = 0
  for (const date of days.keys()) if (date >= span.from && date <= span.to) covered++
  if (covered !== spanDays) return null
  if (days.size === windowDays ? sum !== total : sum > total) return null
  return { days: normaliseDays(days, span) }
}

/** Reads the graph without credentials or a token. Null on any failure except cancellation. */
export async function fetchProfileGraph(
  fetchImpl: typeof fetch,
  login: string,
  span: DateSpan,
  signal?: AbortSignal,
  otherRequests: Promise<unknown> = Promise.resolve(),
): Promise<ProfileGraph | null> {
  if (signal?.aborted) throw new AbortedError()
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  let pending = true
  const abort = () => {
    if (pending) controller.abort()
  }
  // Only time spent holding up the report counts against the graph's grace period.
  void otherRequests.then(() => {
    if (pending) timer = setTimeout(abort, GRAPH_GRACE_MS)
  }, abort)
  signal?.addEventListener('abort', abort, { once: true })
  try {
    // Bound both the request and the body read, even if the transport is slow to honour cancellation.
    const interrupted = new Promise<never>((_, reject) => {
      controller.signal.addEventListener('abort', () => reject(new AbortedError()), { once: true })
    })
    const request = fetchImpl(`${PROFILE_GRAPH_ORIGIN}/${encodeURIComponent(login)}.contribs`, {
      signal: controller.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    }).then((response) => response.ok ? response.json() : null)
    return parseProfileGraph(await Promise.race([request, interrupted]), span)
  } catch (error) {
    if (signal?.aborted) throw new AbortedError()
    if (controller.signal.aborted || error instanceof TypeError || error instanceof SyntaxError || error instanceof DOMException) return null
    throw error
  } finally {
    pending = false
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
}
