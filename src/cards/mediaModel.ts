/** Pure view-models for the Phase 2 media (years + Boost cards and scenes). No drawing, no canvas. */
import type { WrappedStats, YearHistoryEntry } from '../stats/types.ts'

const count = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0

export interface YearsModel {
  /** Oldest first, one entry per calendar year, totals clamped to >= 0. */
  entries: readonly YearHistoryEntry[]
  /** Years on GitHub (number of entries). */
  count: number
  firstYear: number
  lastYear: number
  /** The year with the most contributions (the latest one when tied). */
  peak: YearHistoryEntry
  peakIndex: number
  /** Sum of every year. */
  lifetime: number
  /** Index of `stats.year` in `entries`, or -1 when absent. */
  selected: number
  /** Selected year against the year before it; null when there is no earlier year or it was empty. */
  delta: { previousYear: number; pct: number } | null
}

/** Null unless there are at least two usable years to draw a growth chart from. */
export function yearsModel(stats: WrappedStats): YearsModel | null {
  const raw = stats.yearHistory
  if (!raw || raw.length < 2) return null
  const byYear = new Map<number, number>()
  for (const e of raw) {
    if (Number.isFinite(e.year) && Number.isFinite(e.total)) byYear.set(Math.round(e.year), Math.max(0, e.total))
  }
  const entries = [...byYear.entries()].sort((a, b) => a[0] - b[0]).map(([year, total]) => ({ year, total }))
  if (entries.length < 2) return null
  let peakIndex = 0
  let lifetime = 0
  entries.forEach((e, i) => {
    lifetime += e.total
    if (e.total >= (entries[peakIndex]?.total ?? 0)) peakIndex = i
  })
  const selected = entries.findIndex((e) => e.year === stats.year)
  const here = selected >= 0 ? entries[selected] : undefined
  const before = selected > 0 ? entries[selected - 1] : undefined
  const delta = here && before && before.total > 0 ? { previousYear: before.year, pct: (here.total - before.total) / before.total } : null
  return {
    entries,
    count: entries.length,
    firstYear: entries[0]?.year ?? stats.year,
    lastYear: entries[entries.length - 1]?.year ?? stats.year,
    peak: entries[peakIndex] ?? { year: stats.year, total: 0 },
    peakIndex,
    lifetime,
    selected,
    delta,
  }
}

export const hasYears = (stats: WrappedStats): boolean => yearsModel(stats) !== null

export interface BoostModel {
  privateContributions: number | null
  lines: { added: number | null; deleted: number | null } | null
  pr: { title: string; repo: string; additions: number; deletions: number; changedFiles: number } | null
  /** Individual outcomes stay null when GitHub did not report them. */
  reviews: { approved: number | null; changesRequested: number | null; commented: number | null; total: number } | null
  discussions: { started: number | null; answered: number | null } | null
  reactions: number | null
  /** How many sections have something to show. */
  sections: number
}

/** Null outside Boost mode; sections that are missing or all-zero are left out (never drawn as zeros). */
export function boostModel(stats: WrappedStats): BoostModel | null {
  const b = stats.mode === 'boost' ? stats.boost : null
  if (!b) return null
  const privateContributions = count(b.privateContributions) && b.privateContributions > 0 ? b.privateContributions : null
  const added = count(b.linesAdded) ? b.linesAdded : null
  const deleted = count(b.linesDeleted) ? b.linesDeleted : null
  const lines = (added ?? 0) + (deleted ?? 0) > 0 ? { added, deleted } : null
  const p = b.biggestPr
  const pr = p && typeof p.title === 'string' && p.title.trim() !== '' ? { title: p.title, repo: typeof p.repo === 'string' ? p.repo : '', additions: count(p.additions) ? p.additions : 0, deletions: count(p.deletions) ? p.deletions : 0, changedFiles: count(p.changedFiles) ? p.changedFiles : 0 } : null
  const r = b.reviewOutcomes
  const approved = count(r?.approved) ? r.approved : null
  const changesRequested = count(r?.changesRequested) ? r.changesRequested : null
  const commented = count(r?.commented) ? r.commented : null
  const total = (approved ?? 0) + (changesRequested ?? 0) + (commented ?? 0)
  const reviews = total > 0 ? { approved, changesRequested, commented, total } : null
  const d = b.discussions
  const started = count(d?.started) ? d.started : null
  const answered = count(d?.answered) ? d.answered : null
  const discussions = (started ?? 0) + (answered ?? 0) > 0 ? { started, answered } : null
  const reactions = count(b.reactionsReceived) && b.reactionsReceived > 0 ? b.reactionsReceived : null
  const sections = [privateContributions, lines, pr, reviews, discussions, reactions].filter((x) => x !== null).length
  return { privateContributions, lines, pr, reviews, discussions, reactions, sections }
}

export const hasBoost = (stats: WrappedStats): boolean => (boostModel(stats)?.sections ?? 0) > 0
