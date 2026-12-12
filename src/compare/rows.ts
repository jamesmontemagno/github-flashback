/**
 * Row builder: turns two `WrappedStats` into the head-to-head table. Pure and honest about provenance:
 * missing data shows "n/a" (never 0), estimates get a "≈", and an edge is only awarded when both sides are comparable.
 */
import { formatStatNumber } from '../stats/copy.ts'
import { formatNumber, formatShortDate, monthName } from '../stats/format.ts'
import type { CopilotStats, Provenance, Stat, WrappedStats } from '../stats/types.ts'

export type Side = 'a' | 'b'
export type Edge = Side | 'tie' | 'none'

export type RowGroup = 'output' | 'collab' | 'rhythm' | 'style' | 'copilot'

export const groupTitles: Record<RowGroup, string> = {
  output: 'The output',
  collab: 'The conversation',
  rhythm: 'The rhythm',
  style: 'The style',
  copilot: 'With Copilot',
}

export const groupOrder: readonly RowGroup[] = ['output', 'collab', 'rhythm', 'style', 'copilot']

export type RowId =
  | 'contributions'
  | 'commits'
  | 'prs-merged'
  | 'issues'
  | 'new-repos'
  | 'reviews'
  | 'conversations'
  | 'stars-given'
  | 'active-days'
  | 'streak'
  | 'busiest-day'
  | 'busiest-month'
  | 'top-language'
  | 'yoy'
  | 'copilot-agent-prs'
  | 'copilot-reviewed'
  | 'copilot-coauthored'

export interface RowSide {
  /** Headline text: "1,010", "≈420", "n/a", a month name, or a language. */
  display: string
  /** Quieter second line: "134 opened", "Mar 4 to Mar 22", "34%". */
  sub?: string
  /** Comparable number, or null for text rows and unavailable data. */
  value: number | null
  /** Estimated or sampled: shown with "≈" and compared with a small tolerance. */
  approx: boolean
  /** Projected from the first pages of search results: a leader is only named when the gap is clear. */
  projected?: boolean
  /** Lower bounds do not earn points. */
  atLeast?: boolean
  /** Found by pattern search; may miss a few. */
  detected: boolean
  available: boolean
  /** Bar fill 0..1 relative to the larger side. */
  share: number
  /** Language dot colour. */
  color?: string
}

export interface CompareRow {
  id: RowId
  group: RowGroup
  label: string
  kind: 'bars' | 'text'
  a: RowSide
  b: RowSide
  edge: Edge
  /** Counts toward the scoreboard and the verdict. */
  scored: boolean
  footnote?: string
}

export interface Tally {
  a: number
  b: number
  tie: number
  /** Rows that were scored and comparable. */
  total: number
}

/** Two values this close are a dead heat when either one is an estimate. */
export const APPROX_TIE_TOLERANCE = 0.02
/** A projected commit count can be off by more than a sampled one, so only a clear gap names a leader. */
export const PROJECTED_TIE_TOLERANCE = 0.3

interface Raw extends Stat<number | null> {
  /** Extra availability gate (e.g. a Copilot block with nothing detected). */
  available?: boolean
  /** The number is a projection from a partial read, not a sample of everything. */
  projected?: boolean
  display?: (n: number) => string
  /** Follows the number and its `+` or `≈` mark: " days". */
  unit?: (n: number) => string
  sub?: string
}

const isApprox = (p: Provenance): boolean => p === 'sampled' || p === 'estimated'

function makeSide(raw: Raw): RowSide {
  const available = raw.available !== false && raw.provenance !== 'unavailable' && raw.value !== null && Number.isFinite(raw.value)
  if (!available) {
    return { display: 'n/a', sub: raw.sub, value: null, approx: false, detected: false, available: false, share: 0 }
  }
  const value = raw.value as number
  const approx = !raw.atLeast && isApprox(raw.provenance)
  const text = (raw.display ?? formatNumber)(value)
  const unit = raw.unit?.(value) ?? ''
  return {
    display: `${raw.atLeast ? `${text}+` : approx ? `≈${text}` : text}${unit}`,
    atLeast: raw.atLeast,
    ...(approx && raw.projected ? { projected: true } : {}),
    sub: raw.sub,
    value,
    approx,
    detected: raw.provenance === 'detected',
    available: true,
    share: 0,
  }
}

export function decideEdge(a: RowSide, b: RowSide): Edge {
  if (!a.available || !b.available || a.atLeast || b.atLeast || a.value === null || b.value === null) return 'none'
  if (a.value === b.value) return 'tie'
  const max = Math.max(Math.abs(a.value), Math.abs(b.value))
  const tolerance = a.projected || b.projected ? PROJECTED_TIE_TOLERANCE : APPROX_TIE_TOLERANCE
  if ((a.approx || b.approx) && Math.abs(a.value - b.value) <= max * tolerance) return 'tie'
  return a.value > b.value ? 'a' : 'b'
}

function withShares(a: RowSide, b: RowSide): void {
  const max = Math.max(a.value ?? 0, b.value ?? 0)
  if (!(max > 0)) return
  a.share = Math.max(0, (a.value ?? 0) / max)
  b.share = Math.max(0, (b.value ?? 0) / max)
}

const FOOTNOTE_APPROX = '≈ is an estimate built from a capped sample of GitHub results.'
const FOOTNOTE_PROJECTED = '≈ is a quick estimate from the first pages of GitHub results, so a leader is only named when the gap is clear.'
const FOOTNOTE_DETECTED = 'Detected by text pattern, so it can miss a few.'
const FOOTNOTE_PARTIAL_CALENDAR = 'Daily activity was rebuilt from the search results that were read, so some days are missing.'

function footnoteFor(a: RowSide, b: RowSide, extra?: string): string | undefined {
  const parts: string[] = []
  if (a.atLeast || b.atLeast) parts.push('A + means at least this many. This row is not scored.')
  if (a.projected || b.projected) parts.push(FOOTNOTE_PROJECTED)
  else if (a.approx || b.approx) parts.push(FOOTNOTE_APPROX)
  if (a.detected || b.detected) parts.push(FOOTNOTE_DETECTED)
  if (extra) parts.push(extra)
  return parts.length ? parts.join(' ') : undefined
}

interface NumberSpec {
  id: RowId
  group: RowGroup
  label: string
  scored: boolean
  a: Raw
  b: Raw
  note?: string
}

function numberRow(spec: NumberSpec): CompareRow {
  const a = makeSide(spec.a)
  const b = makeSide(spec.b)
  withShares(a, b)
  return {
    id: spec.id,
    group: spec.group,
    label: spec.label,
    kind: 'bars',
    a,
    b,
    edge: decideEdge(a, b),
    scored: spec.scored,
    footnote: footnoteFor(a, b, spec.note),
  }
}

/** The calendar is a close estimate when it came from the search fallback instead of the contribution graph. */
const calendarProvenance = (s: WrappedStats): Provenance => (s.calendar.source === 'search-fallback' ? 'estimated' : 'exact')

const daysCovered = (s: WrappedStats): number => s.calendar.days.length

/** A figure read off the calendar. One rebuilt from a partial read can only undercount, so it is a lower bound. */
const calendarRaw = (s: WrappedStats, value: number): Raw => ({
  value,
  provenance: calendarProvenance(s),
  ...(s.calendar.partial ? { atLeast: true } : {}),
})

const partialCalendarNote = (a: WrappedStats, b: WrappedStats): string | undefined =>
  a.calendar.partial || b.calendar.partial ? FOOTNOTE_PARTIAL_CALENDAR : undefined

const dayUnit = (n: number): string => (n === 1 ? ' day' : ' days')

function topLanguage(stats: WrappedStats): { name: string; share: number; color: string } | null {
  const lang = stats.languages.find((l) => l.name !== 'Other')
  return lang ? { name: lang.name, share: lang.share, color: lang.color } : null
}

function languageSide(stats: WrappedStats): RowSide {
  const lang = topLanguage(stats)
  if (!lang) return { display: 'n/a', value: null, approx: false, detected: false, available: false, share: 0 }
  return {
    display: lang.name,
    sub: `${Math.round(lang.share * 100)}% of their code`,
    value: null,
    approx: false,
    detected: false,
    available: true,
    share: lang.share,
    color: lang.color,
  }
}

function signedPercent(fraction: number): string {
  const pct = Math.round(Math.abs(fraction) * 100)
  if (pct === 0) return '0%'
  return `${fraction > 0 ? '+' : '−'}${pct}%`
}

function growthRaw(stats: WrappedStats): Raw {
  const yoy = stats.yearOverYear
  if (!yoy || yoy.deltaPct === null) {
    return { value: null, provenance: 'unavailable', sub: yoy ? 'No activity the year before' : 'No earlier year to compare' }
  }
  return {
    value: yoy.deltaPct,
    provenance: calendarProvenance(stats),
    display: signedPercent,
    sub: `vs ${formatNumber(yoy.previousTotal)} in ${yoy.previousYear}`,
  }
}

/**
 * A quick collection skips commit trailers, so when either side is one, both are judged on the signals it does read.
 * Otherwise the same person could be "None detected" or a scored zero depending on which copy was saved.
 */
function copilotAvailable(c: CopilotStats, quick: boolean): boolean {
  return quick ? c.codingAgentPrs.value > 0 || c.reviewedByCopilot.value > 0 : c.detected
}

function copilotRaw(c: CopilotStats, quick: boolean, stat: Stat<number>, sub?: string): Raw {
  if (!copilotAvailable(c, quick)) return { value: null, provenance: 'unavailable', sub: 'None detected' }
  if (stat.provenance === 'unavailable') return { value: null, provenance: 'unavailable', sub: 'Could not be checked' }
  return { ...stat, sub }
}

/** Never mutates its inputs; the order is the display order inside each group. */
export function buildRows(a: WrappedStats, b: WrappedStats): CompareRow[] {
  const ta = a.totals
  const tb = b.totals
  const ca = a.calendar
  const cb = b.calendar
  const quick = a.quick === true || b.quick === true
  const calendarNote = partialCalendarNote(a, b)

  const rows: CompareRow[] = [
    numberRow({
      id: 'contributions',
      group: 'output',
      label: 'Total contributions',
      scored: false,
      a: { value: ta.contributions.value, provenance: ta.contributions.provenance },
      b: { value: tb.contributions.value, provenance: tb.contributions.provenance },
    }),
    numberRow({
      id: 'commits',
      group: 'output',
      label: 'Commits',
      scored: true,
      a: { ...ta.commits, projected: ta.commits.provenance === 'estimated' },
      b: { ...tb.commits, projected: tb.commits.provenance === 'estimated' },
    }),
    numberRow({
      id: 'prs-merged',
      group: 'output',
      label: 'Pull requests merged',
      scored: true,
      a: {
        value: ta.pullRequestsMerged.value,
        provenance: ta.pullRequestsMerged.provenance,
        sub: ta.pullRequests.provenance === 'unavailable' ? undefined : `${formatStatNumber(ta.pullRequests)} opened`,
      },
      b: {
        value: tb.pullRequestsMerged.value,
        provenance: tb.pullRequestsMerged.provenance,
        sub: tb.pullRequests.provenance === 'unavailable' ? undefined : `${formatStatNumber(tb.pullRequests)} opened`,
      },
    }),
    numberRow({
      id: 'issues',
      group: 'output',
      label: 'Issues opened',
      scored: true,
      a: { value: ta.issuesOpened.value, provenance: ta.issuesOpened.provenance },
      b: { value: tb.issuesOpened.value, provenance: tb.issuesOpened.provenance },
    }),
    numberRow({
      id: 'new-repos',
      group: 'output',
      label: 'New repositories',
      scored: true,
      a: { value: ta.newRepos.value, provenance: ta.newRepos.provenance },
      b: { value: tb.newRepos.value, provenance: tb.newRepos.provenance },
    }),
    numberRow({
      id: 'reviews',
      group: 'collab',
      label: 'Reviews',
      scored: true,
      a: { value: ta.reviews.value, provenance: ta.reviews.provenance },
      b: { value: tb.reviews.value, provenance: tb.reviews.provenance },
    }),
    numberRow({
      id: 'conversations',
      group: 'collab',
      label: 'Conversations joined',
      scored: true,
      a: { value: ta.commentedThreads.value, provenance: ta.commentedThreads.provenance },
      b: { value: tb.commentedThreads.value, provenance: tb.commentedThreads.provenance },
      note: 'GitHub cannot count individual messages, so this counts the issues and PRs each person joined.',
    }),
    numberRow({
      id: 'stars-given',
      group: 'collab',
      label: 'Stars given',
      scored: true,
      a: { value: ta.starsGiven.value, provenance: ta.starsGiven.provenance },
      b: { value: tb.starsGiven.value, provenance: tb.starsGiven.provenance },
    }),
    numberRow({
      id: 'active-days',
      group: 'rhythm',
      label: 'Active days',
      scored: true,
      a: { ...calendarRaw(a, ca.activeDays), sub: `of ${formatNumber(daysCovered(a))} days` },
      b: { ...calendarRaw(b, cb.activeDays), sub: `of ${formatNumber(daysCovered(b))} days` },
      note: calendarNote,
    }),
    numberRow({
      id: 'streak',
      group: 'rhythm',
      label: 'Longest streak',
      scored: true,
      a: { ...calendarRaw(a, ca.longestStreak.days), unit: dayUnit, sub: streakRange(a) },
      b: { ...calendarRaw(b, cb.longestStreak.days), unit: dayUnit, sub: streakRange(b) },
      note: calendarNote,
    }),
    numberRow({
      id: 'busiest-day',
      group: 'rhythm',
      label: 'Busiest day',
      scored: true,
      a: dayRaw(a),
      b: dayRaw(b),
      note: calendarNote,
    }),
    numberRow({
      id: 'busiest-month',
      group: 'rhythm',
      label: 'Busiest month',
      scored: false,
      a: monthRaw(a),
      b: monthRaw(b),
    }),
    topLanguageRow(a, b),
    numberRow({
      id: 'yoy',
      group: 'style',
      label: 'Year-over-year growth',
      scored: true,
      a: growthRaw(a),
      b: growthRaw(b),
    }),
    numberRow({
      id: 'copilot-agent-prs',
      group: 'copilot',
      label: 'Copilot coding agent PRs',
      scored: true,
      a: copilotRaw(a.copilot, quick, a.copilot.codingAgentPrs, mergedSub(a.copilot)),
      b: copilotRaw(b.copilot, quick, b.copilot.codingAgentPrs, mergedSub(b.copilot)),
    }),
    numberRow({
      id: 'copilot-reviewed',
      group: 'copilot',
      label: 'PRs reviewed by Copilot',
      scored: false,
      a: copilotRaw(a.copilot, quick, a.copilot.reviewedByCopilot),
      b: copilotRaw(b.copilot, quick, b.copilot.reviewedByCopilot),
    }),
    numberRow({
      id: 'copilot-coauthored',
      group: 'copilot',
      label: 'Copilot co-authored commits',
      scored: false,
      a: copilotRaw(a.copilot, quick, a.copilot.coAuthoredCommits),
      b: copilotRaw(b.copilot, quick, b.copilot.coAuthoredCommits),
    }),
  ]

  // A quick collection never reads commit trailers, so this row would compare a number with "n/a".
  return alignGrowthBars(quick ? rows.filter((row) => row.id !== 'copilot-coauthored') : rows)
}

function mergedSub(c: CopilotStats): string | undefined {
  return c.codingAgentPrsMerged.provenance === 'unavailable' ? undefined : `${formatNumber(c.codingAgentPrsMerged.value)} merged`
}

function streakRange(s: WrappedStats): string | undefined {
  const { start, end } = s.calendar.longestStreak
  return start && end ? `${formatShortDate(start)} to ${formatShortDate(end)}` : undefined
}

function dayRaw(s: WrappedStats): Raw {
  const day = s.calendar.busiestDay
  if (!day) return { value: null, provenance: 'unavailable', sub: 'No contributions yet' }
  return { ...calendarRaw(s, day.count), sub: formatShortDate(day.date) }
}

function monthRaw(s: WrappedStats): Raw {
  const month = s.calendar.busiestMonth
  if (!month) return { value: null, provenance: 'unavailable', sub: 'No contributions yet' }
  return {
    value: month.count,
    provenance: calendarProvenance(s),
    display: () => monthName(month.month),
    sub: `${formatNumber(month.count)} contributions`,
  }
}

function topLanguageRow(a: WrappedStats, b: WrappedStats): CompareRow {
  const sa = languageSide(a)
  const sb = languageSide(b)
  const la = topLanguage(a)
  const lb = topLanguage(b)
  const edge: Edge = la && lb && la.name === lb.name ? 'tie' : 'none'
  return { id: 'top-language', group: 'style', label: 'Top language', kind: 'text', a: sa, b: sb, edge, scored: false }
}

/** Growth can be negative: a shrinking year gets an empty bar and the leader is only crowned when someone grew. */
function alignGrowthBars(rows: CompareRow[]): CompareRow[] {
  const row = rows.find((r) => r.id === 'yoy')
  if (!row) return rows
  const positive = (side: RowSide): number => Math.max(0, side.value ?? 0)
  const max = Math.max(positive(row.a), positive(row.b))
  row.a.share = max > 0 ? positive(row.a) / max : 0
  row.b.share = max > 0 ? positive(row.b) / max : 0
  if (max <= 0 && row.edge !== 'tie') row.edge = 'none'
  return rows
}

export function tally(rows: readonly CompareRow[]): Tally {
  const result: Tally = { a: 0, b: 0, tie: 0, total: 0 }
  for (const row of rows) {
    if (!row.scored || row.edge === 'none') continue
    result.total += 1
    result[row.edge] += 1
  }
  return result
}

/** One sentence for screen readers: "Commits: Mona 1,010, Hubot 880. Mona leads." */
export function rowSummary(row: CompareRow, nameA: string, nameB: string): string {
  const part = (name: string, side: RowSide): string => `${name} ${side.display}${side.sub && side.available ? ` (${side.sub})` : ''}`
  const outcome =
    row.edge === 'a' ? `${nameA} leads.` : row.edge === 'b' ? `${nameB} leads.` : row.edge === 'tie' ? 'A dead heat.' : ''
  return `${row.label}: ${part(nameA, row.a)}, ${part(nameB, row.b)}. ${outcome}`.trim()
}
