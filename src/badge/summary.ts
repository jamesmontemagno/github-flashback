/**
 * Turns `WrappedStats` into the handful of honest facts the badge can show. Provenance rules:
 * exact values are shown as-is, sampled/estimated/detected values get a leading "≈", unavailable values are
 * omitted (never a fake zero), and anything derived from the calendar needs an exact calendar.
 */
import { gray } from '../brand/colors.ts'
import { dayDiff, isoFromParts, weekdayOf } from '../stats/compute/dates.ts'
import { formatCompact, formatList, formatNumber, formatShortDate, plural } from '../stats/format.ts'
import type { Provenance, Stat, WrappedStats } from '../stats/types.ts'
import { cleanText } from './text.ts'

export interface BadgeFact {
  /** Display value, already formatted ("12,345", "≈1,203", "Mar 14"). */
  value: string
  /** Short label shown under/next to the value. */
  label: string
  /** Tighter label for narrow slots; defaults to label. */
  short?: string
}

export interface HeatCell {
  col: number
  row: number
  level: 0 | 1 | 2 | 3 | 4
}

export interface BadgeHeat {
  cols: number
  cells: HeatCell[]
}

export interface BadgeFacts {
  /** Sanitised login, no leading "@". */
  login: string
  year: number
  /** Total contributions (or commits when contributions are unavailable). */
  hero: BadgeFact | null
  commits: BadgeFact | null
  pullRequests: BadgeFact | null
  streak: BadgeFact | null
  busiestDay: BadgeFact | null
  activeDays: BadgeFact | null
  language: { name: string; color: string } | null
  /** Only present when the user has real Copilot activity and the caller did not opt out. */
  copilot: (BadgeFact & { sentence: string }) | null
  /** Null when the calendar is missing or only estimated. */
  heat: BadgeHeat | null
  /** One-line summary for alt text. */
  alt: string
  /** Full sentence for `<desc>` and screen readers. */
  description: string
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/
const FALLBACK_LANGUAGE_COLOR = gray[4]

const isApprox = (p: Provenance): boolean => p === 'sampled' || p === 'estimated' || p === 'detected'

/** 12,345 below 100k, 123K above, so numbers never outgrow their slot. */
function display(n: number): string {
  return n >= 100_000 ? formatCompact(n) : formatNumber(n)
}

/** Formatted count for a stat, or null when it must be omitted. */
function countText(stat: Stat<number>): string | null {
  const { value, provenance } = stat
  if (provenance === 'unavailable' || !Number.isFinite(value) || value < 0) return null
  if (value === 0 && provenance !== 'exact') return null
  if (stat.atLeast) return `${display(value)}+`
  return `${isApprox(provenance) ? '≈' : ''}${display(value)}`
}

function numericValue(stat: Stat<number>): number {
  return Number.isFinite(stat.value) ? stat.value : 0
}

const speak = (text: string): string => text.replace(/≈\s?/g, 'about ').replace(/(\d[\d,.]*[KMB]?)\+/g, 'at least $1')

function safeYear(year: number): number {
  const y = Math.trunc(year)
  return Number.isFinite(y) && y >= 1970 && y <= 9999 ? y : new Date().getUTCFullYear()
}

function buildHeat(stats: WrappedStats, year: number): BadgeHeat | null {
  const { days } = stats.calendar
  if (!Array.isArray(days) || days.length === 0) return null
  const jan1 = isoFromParts(year, 1, 1)
  const offset = weekdayOf(jan1)
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
  const daysInYear = leap ? 366 : 365
  const cells: HeatCell[] = []
  for (const day of days) {
    const index = dayDiff(jan1, day.date)
    if (!Number.isFinite(index) || index < 0 || index >= daysInYear) continue
    const k = index + offset
    const level = day.level === 1 || day.level === 2 || day.level === 3 || day.level === 4 ? day.level : 0
    cells.push({ col: Math.floor(k / 7), row: k % 7, level })
  }
  if (cells.length === 0) return null
  return { cols: Math.ceil((offset + daysInYear) / 7), cells }
}

function buildCopilot(stats: WrappedStats): BadgeFacts['copilot'] {
  const { copilot } = stats
  if (!copilot.detected) return null
  const agent = countText(copilot.codingAgentPrs)
  if (agent && numericValue(copilot.codingAgentPrs) > 0) {
    const n = numericValue(copilot.codingAgentPrs)
    return {
      value: agent,
      label: 'Copilot agent PRs',
      short: 'Copilot PRs',
      sentence: `${agent} pull ${plural(n, 'request')} from Copilot's coding agent`,
    }
  }
  const reviewed = countText(copilot.reviewedByCopilot)
  if (reviewed && numericValue(copilot.reviewedByCopilot) > 0) {
    const n = numericValue(copilot.reviewedByCopilot)
    return {
      value: reviewed,
      label: 'PRs Copilot reviewed',
      short: 'Copilot reviews',
      sentence: `Copilot reviewed ${reviewed} of my pull ${plural(n, 'request')}`,
    }
  }
  const coAuthored = countText(copilot.coAuthoredCommits)
  if (coAuthored && numericValue(copilot.coAuthoredCommits) > 0) {
    const n = numericValue(copilot.coAuthoredCommits)
    return {
      value: coAuthored,
      label: 'Copilot co-authored',
      short: 'Co-authored',
      sentence: `${coAuthored} ${plural(n, 'commit')} co-authored with Copilot`,
    }
  }
  return null
}

export function collectFacts(stats: WrappedStats, includeCopilot = true): BadgeFacts {
  const year = safeYear(stats.year)
  const login = cleanText(stats.username, 39).replace(/^@/, '') || 'github'
  const { totals, calendar } = stats

  const contributionsText = countText(totals.contributions)
  const commitsText = countText(totals.commits)
  const prText = countText(totals.pullRequests)
  const partial = stats.isPartialYear === true

  let hero: BadgeFact | null = null
  if (contributionsText) hero = { value: contributionsText, label: partial ? 'contributions so far' : 'contributions' }
  else if (commitsText) hero = { value: commitsText, label: partial ? 'commits so far' : 'commits' }

  const heroIsCommits = hero?.label.startsWith('commits') === true
  const commits = commitsText ? { value: commitsText, label: 'Commits' } : null
  const pullRequests = prText ? { value: prText, label: 'Pull requests' } : null

  // Calendar-derived facts are only trustworthy when the calendar itself is exact.
  const calendarExact = totals.contributions.provenance === 'exact' && calendar.source !== 'search-fallback'
  const streakDays = calendar.longestStreak?.days ?? 0
  const streak =
    calendarExact && streakDays > 0
      ? { value: `${formatNumber(streakDays)} ${plural(streakDays, 'day')}`, label: 'Longest streak' }
      : null
  const busiest =
    calendarExact && calendar.busiestDay && calendar.busiestDay.count > 0
      ? { value: formatShortDate(calendar.busiestDay.date), label: 'Busiest day' }
      : null
  const activeDays =
    calendarExact && calendar.activeDays > 0 ? { value: formatNumber(calendar.activeDays), label: 'Active days' } : null

  const top = stats.languages.find((l) => l.name !== 'Other' && cleanText(l.name, 24) !== '')
  const language = top
    ? {
        name: cleanText(top.name, 24),
        color: HEX_COLOR.test(top.color) ? top.color : FALLBACK_LANGUAGE_COLOR,
      }
    : null

  const copilot = includeCopilot ? buildCopilot(stats) : null
  const heat = calendarExact ? buildHeat(stats, year) : null

  const altParts: string[] = []
  if (hero) altParts.push(`${hero.value} ${hero.label}`)
  if (commits && !heroIsCommits) altParts.push(`${commits.value} commits`)
  if (pullRequests) altParts.push(`${pullRequests.value} pull requests`)
  const alt = speak(
    `GitHub Flashback ${year} for @${login}${altParts.length > 0 ? `: ${formatList(altParts)}` : ''}`,
  )

  const descParts: string[] = []
  if (hero) descParts.push(`${hero.value} ${hero.label}`)
  if (commits && !heroIsCommits) descParts.push(`${commits.value} commits`)
  if (pullRequests) descParts.push(`${pullRequests.value} pull requests`)
  if (streak) descParts.push(`longest streak ${streak.value}`)
  if (busiest) descParts.push(`busiest day ${busiest.value}`)
  if (language) descParts.push(`top language ${language.name}`)
  if (copilot) descParts.push(copilot.sentence)
  const description = speak(
    `GitHub Flashback ${year} for @${login}. ${descParts.length > 0 ? `${formatList(descParts)}.` : 'Nothing to show yet.'}`,
  )

  return { login, year, hero, commits, pullRequests, streak, busiestDay: busiest, activeDays, language, copilot, heat, alt, description }
}
