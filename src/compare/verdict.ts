/**
 * The playful verdict. Always celebrates both people: the leader gets the headline, the other side gets their own
 * brag in the same breath ("Mona edges Hubot on commits; Hubot out-reviewed Mona"). Never negative.
 */
import { plural } from '../stats/format.ts'
import type { WrappedStats } from '../stats/types.ts'
import { buildRows, tally, type CompareRow, type RowId, type Side, type Tally } from './rows.ts'

export interface Verdict {
  headline: string
  sub: string
  leader: Side | 'tie'
  tally: Tally
  /** The row each side is most proud of (their best win), or null when they won nothing. */
  highlights: { a: RowId | null; b: RowId | null }
  names: { a: string; b: string }
  rows: CompareRow[]
}

const NAME_MAX = 20

/** "The Octocat" when it is short enough, otherwise "@login". Falls back to logins when both names would collide. */
export function compareNames(a: WrappedStats, b: WrappedStats): { a: string; b: string } {
  const pick = (s: WrappedStats): string => {
    const name = s.profile.name?.trim()
    return name && name.length <= NAME_MAX ? name : `@${s.profile.login || s.username}`
  }
  const na = pick(a)
  const nb = pick(b)
  if (na.toLowerCase() === nb.toLowerCase()) return { a: `@${a.profile.login || a.username}`, b: `@${b.profile.login || b.username}` }
  return { a: na, b: nb }
}

/** Order in which a win is considered headline-worthy. */
const PRIORITY: readonly RowId[] = [
  'commits',
  'prs-merged',
  'reviews',
  'active-days',
  'streak',
  'conversations',
  'issues',
  'new-repos',
  'stars-given',
  'copilot-agent-prs',
  'yoy',
  'busiest-day',
]

/** "on <noun>" for the leader's featured win. */
const NOUN: Partial<Record<RowId, string>> = {
  commits: 'commits',
  'prs-merged': 'merged PRs',
  reviews: 'reviews',
  'active-days': 'active days',
  streak: 'longest streak',
  conversations: 'conversations joined',
  issues: 'issues opened',
  'new-repos': 'new repos',
  'stars-given': 'stars given',
  'copilot-agent-prs': 'Copilot agent PRs',
  yoy: 'year-over-year growth',
  'busiest-day': 'busiest day',
}

/** The other side's brag, written to follow a name. */
const FLOURISH: Partial<Record<RowId, string>> = {
  commits: 'out-committed {foe}',
  'prs-merged': 'merged the most PRs',
  reviews: 'out-reviewed {foe}',
  'active-days': 'showed up on the most days',
  streak: 'ran the longest streak',
  conversations: 'joined the most conversations',
  issues: 'opened the most issues',
  'new-repos': 'started the most repos',
  'stars-given': 'handed out the most stars',
  'copilot-agent-prs': 'handed Copilot the most work',
  yoy: 'grew the fastest',
  'busiest-day': 'had the biggest single day',
}

function featured(rows: readonly CompareRow[], side: Side): CompareRow | null {
  const wins = rows.filter((r) => r.scored && r.edge === side)
  for (const id of PRIORITY) {
    const hit = wins.find((r) => r.id === id)
    if (hit) return hit
  }
  return wins[0] ?? null
}

/** How far ahead the winner is on a row, 0..1 (1 = the other side has nothing). */
function gapOf(row: CompareRow): number {
  const a = row.a.value
  const b = row.b.value
  if (a === null || b === null) return 0
  const max = Math.max(Math.abs(a), Math.abs(b))
  return max > 0 ? Math.abs(a - b) / max : 0
}

const noun = (row: CompareRow): string => NOUN[row.id] ?? row.label.toLowerCase()
const flourish = (row: CompareRow, foe: string): string => (FLOURISH[row.id] ?? `led on ${row.label.toLowerCase()}`).replace('{foe}', foe)

const quiet = (s: WrappedStats): boolean => s.calendar.total === 0 && s.totals.commits.value === 0

export function compareVerdict(a: WrappedStats, b: WrappedStats): Verdict {
  const names = compareNames(a, b)
  const rows = buildRows(a, b)
  const score = tally(rows)
  const highlights = {
    a: featured(rows, 'a')?.id ?? null,
    b: featured(rows, 'b')?.id ?? null,
  }
  const base = { tally: score, highlights, names, rows }

  if (quiet(a) && quiet(b)) {
    return {
      ...base,
      headline: `A quiet year for ${names.a} and ${names.b}; the rematch is wide open`,
      sub: 'Every great rivalry starts with a first commit.',
      leader: 'tie',
    }
  }
  if (score.total === 0) {
    return {
      ...base,
      headline: `${names.a} and ${names.b}: too close for GitHub to call`,
      sub: 'A few numbers were out of reach this time, so we are calling it a draw.',
      leader: 'tie',
    }
  }
  if (score.a === 0 && score.b === 0) {
    return {
      ...base,
      headline: `Dead even: ${names.a} and ${names.b} matched on every count`,
      sub: `${score.tie} ${plural(score.tie, 'round')} and not a single tiebreaker.`,
      leader: 'tie',
    }
  }

  const ties = score.tie > 0 ? `, with ${score.tie} ${plural(score.tie, 'dead heat')}` : ''

  if (score.a === score.b) {
    const fa = featured(rows, 'a')
    const fb = featured(rows, 'b')
    return {
      ...base,
      headline: `Neck and neck: ${names.a} and ${names.b} split it ${score.a} to ${score.b}`,
      sub: `${names.a} ${fa ? flourish(fa, names.b) : 'held their own'}; ${names.b} ${fb ? flourish(fb, names.a) : 'held their own'}${ties}.`,
      leader: 'tie',
    }
  }

  const leader: Side = score.a > score.b ? 'a' : 'b'
  const other: Side = leader === 'a' ? 'b' : 'a'
  const lead = names[leader]
  const rest = names[other]
  const winRow = featured(rows, leader) as CompareRow
  const restRow = featured(rows, other)
  const lWins = score[leader]
  const rWins = score[other]

  if (!restRow) {
    const sweep = score.tie > 0 ? 'wins every decided round against' : 'takes every round against'
    return {
      ...base,
      headline: `${lead} ${sweep} ${rest}; ${rest} is already training for the rematch`,
      sub: `${lead} won ${lWins} of ${score.total} head-to-head rounds${ties}.`,
      leader,
    }
  }

  const verb = gapOf(winRow) < 0.1 ? 'edges' : 'pulls ahead of'
  const opener = verb === 'edges' ? `${lead} edges ${rest} on ${noun(winRow)}` : `${lead} pulls ahead of ${rest} on ${noun(winRow)}`
  return {
    ...base,
    headline: `${opener}; ${rest} ${flourish(restRow, lead)}`,
    sub: `${lead} took ${lWins} of ${score.total} head-to-head rounds and ${rest} took ${rWins}${ties}.`,
    leader,
  }
}
