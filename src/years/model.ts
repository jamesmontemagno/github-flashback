/** View model for "Your years on GitHub": everything the chapter says, derived once from `WrappedStats`. */
import type { WrappedStats, YearHistoryEntry } from '../stats/types.ts'
import { routeHref } from '../app/router.ts'
import { normalizeYear } from '../app/years.ts'
import { formatDate, formatInt, plural } from '../app/fmt.ts'
import { peakOf } from './chart.ts'

export interface YearChip {
  year: number
  total: number
  isSelected: boolean
  isInProgress: boolean
  /** `null` for the selected year and for years the router cannot open. */
  href: string | null
}

export interface YearRow {
  year: number
  total: number
  isInProgress: boolean
  /** Difference from the previous year; null for the first year. */
  change: number | null
}

export type Growth =
  | {
      kind: 'full'
      year: number
      previousYear: number
      total: number
      previousTotal: number
      delta: number
    }
  | {
      kind: 'partial'
      year: number
      previousYear: number
      total: number
      previousTotal: number
      delta: number
      /** `total / previousTotal`, only meaningful when `previousTotal > 0`. */
      fraction: number
    }

export interface GrowthStreak {
  /** Consecutive years that each beat the one before. */
  length: number
  from: number
  to: number
}

export interface YearsModel {
  login: string
  entries: YearHistoryEntry[]
  selectedYear: number
  /** The year still being lived (its bar is hatched), when the history reaches it. */
  inProgressYear: number | null
  firstYear: number
  lifetimeTotal: number
  peak: YearHistoryEntry & { isSelected: boolean; isInProgress: boolean }
  /** Whole years between joining and the day the stats were made; null without a valid join date. */
  yearsOnGitHub: number | null
  joined: string | null
  growth: Growth | null
  streak: GrowthStreak | null
  chips: YearChip[]
  /** Newest first. */
  rows: YearRow[]
  description: string
}

const MINUS = '−'

export function signed(n: number): string {
  if (n === 0) return '0'
  return `${n > 0 ? '+' : MINUS}${formatInt(Math.abs(n))}`
}

export function ordinal(n: number): string {
  const rest = n % 100
  if (rest >= 11 && rest <= 13) return `${n}th`
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`
}

/** 1 for the busiest year; ties share a rank. */
export function rankOf(entries: readonly YearHistoryEntry[], year: number): number {
  const total = entries.find((entry) => entry.year === year)?.total ?? 0
  return 1 + entries.filter((entry) => entry.total > total).length
}

function validEntries(stats: WrappedStats): YearHistoryEntry[] {
  return (stats.yearHistory ?? []).filter((entry) => Number.isInteger(entry.year) && Number.isFinite(entry.total) && entry.total >= 0)
}

/** Whether the "Your years on GitHub" chapter has enough history to say something. */
export function hasYears(stats: WrappedStats): boolean {
  const entries = validEntries(stats)
  return entries.length >= 2 && entries.some((entry) => entry.total > 0)
}

function parseTime(iso: string): number | null {
  const time = Date.parse(iso)
  return Number.isNaN(time) ? null : time
}

/** The year that was still being lived when the stats were made, if the history reaches it. */
export function inProgressYearOf(stats: WrappedStats, entries: readonly YearHistoryEntry[]): number | null {
  const has = (year: number) => entries.some((entry) => entry.year === year)
  const generated = parseTime(stats.generatedAt)
  const generatedYear = generated === null ? null : new Date(generated).getUTCFullYear()
  if (generatedYear !== null && has(generatedYear)) return generatedYear
  return stats.isPartialYear && has(stats.year) ? stats.year : null
}

/** Whole years from `from` to `to`, counted by anniversaries (UTC). */
export function wholeYearsBetween(from: string, to: string): number | null {
  const a = parseTime(from)
  const b = parseTime(to)
  if (a === null || b === null || b < a) return null
  const start = new Date(a)
  const end = new Date(b)
  let years = end.getUTCFullYear() - start.getUTCFullYear()
  const anniversary = Date.UTC(end.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate())
  if (Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()) < anniversary) years -= 1
  return Math.max(0, years)
}

/** The selected year against the one before it. `null` for a first year or when there is no earlier figure. */
export function growthFor(
  entries: readonly YearHistoryEntry[],
  selectedYear: number,
  inProgressYear: number | null,
  fallback: WrappedStats['yearOverYear'],
): Growth | null {
  const current = entries.find((entry) => entry.year === selectedYear)
  if (!current) return null
  const earlier = entries.find((entry) => entry.year === selectedYear - 1)
  const previous = earlier ? { year: earlier.year, total: earlier.total } : fallback ? { year: fallback.previousYear, total: fallback.previousTotal } : null
  if (!previous) return null
  const base = { year: current.year, previousYear: previous.year, total: current.total, previousTotal: previous.total, delta: current.total - previous.total }
  if (inProgressYear === selectedYear) {
    return { kind: 'partial', ...base, fraction: previous.total > 0 ? current.total / previous.total : 0 }
  }
  return { kind: 'full', ...base }
}

/** The longest run of complete years that each beat the one before; `null` under two. */
export function longestGrowthStreak(entries: readonly YearHistoryEntry[], inProgressYear: number | null): GrowthStreak | null {
  const complete = entries.filter((entry) => entry.year !== inProgressYear)
  let best: GrowthStreak | null = null
  let run = 0
  for (let i = 1; i < complete.length; i++) {
    const [before, now] = [complete[i - 1], complete[i]]
    if (before && now && now.year === before.year + 1 && now.total > before.total) {
      run += 1
      if (run >= 2 && (best === null || run >= best.length)) best = { length: run, from: now.year - run, to: now.year }
    } else {
      run = 0
    }
  }
  return best
}

export interface Callout {
  label: string
  value: string
  sub: string
  tone: 'up' | 'down' | 'flat'
}

/**
 * The "versus last year" card. Deliberately an absolute difference, not the percentage the Numbers chapter already
 * shows, and always kind: a quieter year is just a quieter year.
 */
export function growthCallout(growth: Growth): Callout {
  const { year, previousYear: prev, total, previousTotal, delta } = growth
  const path = `${formatInt(previousTotal)} in ${prev} → ${formatInt(total)} in ${year}`

  if (growth.kind === 'partial') {
    const sofar = `${formatInt(total)} so far, and ${prev} finished at ${formatInt(previousTotal)}.`
    if (previousTotal > 0 && total < previousTotal) {
      const pct = Math.min(99, Math.floor(growth.fraction * 100))
      return { label: `On the way to ${prev}’s total`, value: `${pct}%`, sub: `${formatInt(total)} so far; ${prev} finished at ${formatInt(previousTotal)}.`, tone: 'up' }
    }
    if (delta === 0) return { label: `Level with ${prev}`, value: 'Even', sub: sofar, tone: 'flat' }
    return { label: `Already past ${prev}`, value: signed(delta), sub: sofar, tone: 'up' }
  }

  if (delta > 0) {
    return {
      label: `Versus ${prev}`,
      value: signed(delta),
      sub: previousTotal === 0 ? `A fresh start after a quiet ${prev}.` : path,
      tone: 'up',
    }
  }
  if (delta < 0) {
    return { label: `Versus ${prev}`, value: signed(delta), sub: `${path}. Breathers are part of any long run.`, tone: 'down' }
  }
  return { label: `Versus ${prev}`, value: 'Steady', sub: `Exactly as many as in ${prev}.`, tone: 'flat' }
}

/** The "how long have you been here" card. Falls back to the span of the history without a usable join date. */
export function ageCallout(model: Pick<YearsModel, 'yearsOnGitHub' | 'joined' | 'entries' | 'firstYear'>): Callout {
  const { yearsOnGitHub: years, joined, entries, firstYear } = model
  if (years === null) {
    return { label: 'Years of activity', value: `${entries.length} ${plural(entries.length, 'year')}`, sub: `Since ${firstYear}.`, tone: 'flat' }
  }
  return {
    label: 'On GitHub for',
    value: years < 1 ? 'Under a year' : `${years} ${plural(years, 'year')}`,
    sub: joined ? `Joined ${joined}.` : `Active since ${firstYear}.`,
    tone: 'flat',
  }
}

export function streakCallout(streak: GrowthStreak): Callout {
  return {
    label: 'Longest growth streak',
    value: `${streak.length} ${plural(streak.length, 'year')}`,
    sub: `Every year beat the one before, ${streak.from} to ${streak.to}.`,
    tone: 'up',
  }
}

export function describeYears(model: Pick<YearsModel, 'entries' | 'firstYear' | 'peak' | 'selectedYear' | 'inProgressYear'>): string {
  const { entries, firstYear, peak, selectedYear, inProgressYear } = model
  const last = entries[entries.length - 1]?.year ?? firstYear
  const selected = entries.find((entry) => entry.year === selectedYear)
  const parts = [
    `Bar chart of your contributions for each year from ${firstYear} to ${last}.`,
    `Your biggest year was ${peak.year} with ${formatInt(peak.total)} ${plural(peak.total, 'contribution')}${peak.isInProgress ? ' so far' : ''}.`,
  ]
  if (selected && selected.year !== peak.year) {
    parts.push(`${selected.year}, the year you are viewing, had ${formatInt(selected.total)}${inProgressYear === selected.year ? ' so far' : ''}.`)
  }
  if (inProgressYear !== null) parts.push(`${inProgressYear} is still in progress.`)
  return parts.join(' ')
}

/** `null` when there is not enough history for the chapter. */
export function buildYearsModel(stats: WrappedStats): YearsModel | null {
  if (!hasYears(stats)) return null
  const entries = [...validEntries(stats)].sort((a, b) => a.year - b.year)
  const first = entries[0]
  const peakEntry = peakOf(entries)
  if (!first || !peakEntry) return null

  const login = stats.profile.login || stats.username
  const inProgressYear = inProgressYearOf(stats, entries)
  const selectedYear = stats.year

  const peak = { ...peakEntry, isSelected: peakEntry.year === selectedYear, isInProgress: peakEntry.year === inProgressYear }
  const yearsOnGitHub = wholeYearsBetween(stats.profile.createdAt, stats.generatedAt)
  const joined = parseTime(stats.profile.createdAt) === null ? null : formatDate(stats.profile.createdAt, 'long')

  const chips = entries.flatMap<YearChip>((entry) => {
    const isSelected = entry.year === selectedYear
    const routable = normalizeYear(entry.year) !== null
    if (!isSelected && !routable) return []
    return [
      {
        year: entry.year,
        total: entry.total,
        isSelected,
        isInProgress: entry.year === inProgressYear,
        href: isSelected || !login ? null : routeHref({ name: 'results', username: login, year: entry.year }),
      },
    ]
  })

  const rows = entries
    .map<YearRow>((entry, index) => ({
      year: entry.year,
      total: entry.total,
      isInProgress: entry.year === inProgressYear,
      change: index === 0 ? null : entry.total - (entries[index - 1]?.total ?? 0),
    }))
    .reverse()

  const partial = {
    entries,
    firstYear: first.year,
    peak,
    selectedYear,
    inProgressYear,
  }

  return {
    login,
    entries,
    selectedYear,
    inProgressYear,
    firstYear: first.year,
    lifetimeTotal: entries.reduce((sum, entry) => sum + entry.total, 0),
    peak,
    yearsOnGitHub,
    joined,
    growth: growthFor(entries, selectedYear, inProgressYear, stats.yearOverYear),
    streak: longestGrowthStreak(entries, inProgressYear),
    chips,
    rows,
    description: describeYears(partial),
  }
}
