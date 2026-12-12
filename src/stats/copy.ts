/**
 * Playful, data-driven copy shared by the UI, image cards, video, and share text.
 * Everything here is pure: stats in, strings out. Zero or low activity always gets kind, still-fun copy.
 */
import type { Provenance, Stat, WrappedStats } from './types.ts'
import { brandConfig } from '../brand/brand.config.ts'
import { localCopilotLines } from '../copilotCli/blend.ts'
import {
  formatDurationHours,
  formatList,
  formatLongDate,
  formatNumber,
  formatPercent,
  formatShortDate,
  hourLabel,
  monthName,
  ordinal,
  plural,
  weekdayName,
} from './format.ts'

export const SHARE_TEXT_MAX_LENGTH = 280

const MAX_FUN_FACTS = 12

/** "" for exact numbers (no footnote needed), otherwise a short label for the stat's provenance. */
export function provenanceLabel(stat: { provenance: Provenance; atLeast?: boolean }): string {
  if (stat.atLeast && stat.provenance !== 'unavailable') return 'at least'
  switch (stat.provenance) {
    case 'exact':
      return ''
    case 'sampled':
    case 'estimated':
      return '≈ estimated'
    case 'detected':
      return 'detected'
    case 'unavailable':
      return 'n/a'
  }
}

/** A stat as display text, with unavailable values kept distinct from zero. */
export function formatStatNumber(stat: Stat<number>): string {
  if (stat.provenance === 'unavailable') return 'n/a'
  if (stat.atLeast) return `${formatNumber(stat.value)}+`
  return `${stat.provenance === 'sampled' || stat.provenance === 'estimated' ? '≈' : ''}${formatNumber(stat.value)}`
}

/** GitHub search cannot count individual comments, so UI copy must always say this instead of "comments". */
export function commentedThreadsLabel(): string {
  return 'conversations joined'
}

const known = (stat: Stat<number>): boolean => stat.provenance !== 'unavailable'
const clip = (text: string, max = 60): string => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text)
const hasAnyActivity = (stats: WrappedStats): boolean =>
  stats.calendar.total > 0 || (known(stats.totals.commits) && stats.totals.commits.value > 0)

export function busiestDayLine(stats: WrappedStats): string {
  const day = stats.calendar.busiestDay
  if (!day) return 'No busiest day yet, so your first contribution gets to claim the title.'
  const n = formatNumber(day.count)
  return `Your busiest day was ${formatLongDate(day.date)}, with ${n} ${plural(day.count, 'contribution')}.`
}

export function busiestMonthLine(stats: WrappedStats): string {
  const month = stats.calendar.busiestMonth
  if (!month) return 'Every month is still up for grabs.'
  const n = formatNumber(month.count)
  return `${monthName(month.month)} was your biggest month, with ${n} ${plural(month.count, 'contribution')}.`
}

export function commitsHeadline(stats: WrappedStats): string {
  const commits = stats.totals.commits
  if (!known(commits)) return `Your ${stats.year} commit count is hiding from us right now.`
  if (commits.value <= 0) return `A clean slate: no commits in ${stats.year} yet.`
  return `You made ${formatStatNumber(commits)} ${plural(commits.value, 'commit')} in ${stats.year}.`
}

export function contributionsHeadline(stats: WrappedStats): string {
  const total = stats.totals.contributions
  if (!known(total)) return commitsHeadline(stats)
  if (total.value <= 0) return `A clean slate: no contributions in ${stats.year} yet.`
  return `You made ${formatStatNumber(total)} ${plural(total.value, 'contribution')} in ${stats.year}.`
}

export function streakLine(stats: WrappedStats): string {
  const { longestStreak } = stats.calendar
  if (longestStreak.days <= 0) return 'Your first streak starts with your next contribution.'
  const span =
    longestStreak.start && longestStreak.end && longestStreak.days > 1
      ? ` (${formatShortDate(longestStreak.start)} to ${formatShortDate(longestStreak.end)})`
      : ''
  return `Your longest streak was ${formatNumber(longestStreak.days)} ${plural(longestStreak.days, 'day')} in a row${span}.`
}

export function chronotypeLine(stats: WrappedStats): string {
  const { timing } = stats
  switch (timing.chronotype) {
    case 'night-owl':
      return `${formatPercent(timing.nightShare)} of your commits landed between 10pm and 5am.`
    case 'early-bird':
      return `${formatPercent(timing.morningShare)} of your commits landed between 5am and 9am.`
    case 'daytime':
      return timing.peakHour === null ? 'You keep sensible hours.' : `You keep sensible hours, peaking around ${hourLabel(timing.peakHour)}.`
    case 'unknown':
      return 'Not enough commits yet to read your clock.'
  }
}

function hoursBetweenCommits(stats: WrappedStats): number | null {
  const commits = stats.totals.commits
  const elapsedDays = stats.calendar.days.length
  if (!known(commits) || commits.atLeast || commits.value <= 0 || elapsedDays <= 0) return null
  return (elapsedDays * 24) / commits.value
}

function commitEveryLine(hours: number): string {
  const text = formatDurationHours(hours)
  return text === '1 hour' ? "That's a commit every hour" : `That's a commit every ${text}`
}

export function funFacts(stats: WrappedStats): string[] {
  const { calendar, totals, prs, timing, commitText, copilot } = stats
  const facts: string[] = []
  const days = calendar.days.length

  if (!hasAnyActivity(stats)) {
    facts.push('Every great streak starts with a single commit')
    if (stats.profile.accountAgeYears > 0) {
      facts.push(
        `Your GitHub account is ${stats.profile.accountAgeYears} ${plural(stats.profile.accountAgeYears, 'year')} old and just getting started`,
      )
    }
    facts.push('Your next contribution will be the busiest day of the year by default')
    return facts
  }

  if (days > 0 && calendar.activeDays > 0) {
    facts.push(`You showed up on ${formatPercent(calendar.activeDays / days)} of days`)
  }

  const hours = hoursBetweenCommits(stats)
  if (hours !== null) facts.push(commitEveryLine(hours))

  if (calendar.longestStreak.days >= 2) facts.push(streakLine(stats).replace(/\.$/, ''))

  if (calendar.currentStreak.days >= 3) {
    facts.push(`You're on a ${formatNumber(calendar.currentStreak.days)}-day streak right now`)
  }

  const holiday = [...calendar.holidayContributions].filter((h) => h.count > 0).sort((a, b) => b.count - a.count)[0]
  if (holiday) {
    facts.push(`You contributed ${formatNumber(holiday.count)} ${plural(holiday.count, 'time')} on ${holiday.label}`)
  }

  if (calendar.total >= 30) {
    if (calendar.weekendShare >= 0.25) {
      facts.push(`${formatPercent(calendar.weekendShare)} of your contributions happened on weekends`)
    } else if (calendar.weekendShare < 0.1) {
      facts.push(`You keep weekends sacred: only ${formatPercent(calendar.weekendShare)} of your contributions landed on one`)
    }
  }

  if (calendar.quietestStretch.days >= 7) {
    const { start, end } = calendar.quietestStretch
    const span = start && end ? ` (${formatShortDate(start)} to ${formatShortDate(end)})` : ''
    facts.push(`Your longest break was ${formatNumber(calendar.quietestStretch.days)} days${span}, and you came back anyway`)
  }

  if (calendar.busiestWeekday && calendar.total >= 30) {
    facts.push(`${weekdayName(calendar.busiestWeekday.weekday)} is your day: ${formatNumber(calendar.busiestWeekday.count)} contributions`)
  }

  if (timing.chronotype !== 'unknown' && timing.peakHour !== null) {
    facts.push(`Your commit clock peaks at ${hourLabel(timing.peakHour)}`)
  }

  if (commitText.topWord) {
    const top = commitText.topWords[0]
    facts.push(`Your favourite commit word was "${commitText.topWord}"${top ? ` (${formatNumber(top.count)} times)` : ''}`)
  }

  const emoji = commitText.emoji[0]
  if (emoji) facts.push(`Your go-to commit emoji: ${emoji.emoji}`)

  if (prs.medianHoursToMerge !== null) {
    facts.push(`Your typical pull request merged in ${formatDurationHours(prs.medianHoursToMerge)}`)
  }
  if (prs.fastestMerge) {
    facts.push(`Fastest merge: ${prs.fastestMerge.repo}#${prs.fastestMerge.number} in ${formatDurationHours(prs.fastestMerge.hours)}`)
  }
  if (prs.hottestThread) {
    facts.push(`Your hottest thread, "${clip(prs.hottestThread.title)}", drew ${formatNumber(prs.hottestThread.comments)} comments`)
  }

  if (known(prs.ossRepos) && prs.ossRepos.value > 0) {
    facts.push(
      `You contributed to ${formatStatNumber(prs.ossRepos)} ${plural(prs.ossRepos.value, 'repo')} you don't own`,
    )
  }
  if (known(totals.starsGiven) && totals.starsGiven.value > 0) {
    facts.push(`You gave ${formatStatNumber(totals.starsGiven)} ${plural(totals.starsGiven.value, 'star')} to projects you love`)
  }

  const topLanguage = stats.languages[0]
  if (topLanguage && topLanguage.name !== 'Other') {
    facts.push(`${topLanguage.name} made up ${formatPercent(topLanguage.share)} of your work`)
  }

  if (stats.yearOverYear) {
    const { deltaPct, previousYear } = stats.yearOverYear
    if (deltaPct !== null) {
      facts.push(
        deltaPct >= 0
          ? `That's ${formatPercent(deltaPct)} more than ${previousYear}`
          : `A calmer year than ${previousYear}, and that is perfectly fine`,
      )
    }
  }

  if (stats.profile.anniversary) {
    const { years } = stats.profile.anniversary
    facts.push(`Your GitHub account hit its ${ordinal(years)} birthday this year`)
  }

  if (copilot.detected && copilot.archetype.id !== 'none') {
    facts.push(`Copilot archetype: ${copilot.archetype.title}`)
  }

  if (facts.length === 0) facts.push(`${formatNumber(calendar.total)} ${plural(calendar.total, 'contribution')} and counting`)
  return facts.slice(0, MAX_FUN_FACTS)
}

/** Each non-zero Copilot signal as its own short line (used by the Copilot chapter and alt text). */
export function copilotDetails(stats: WrappedStats): string[] {
  const { copilot } = stats
  const lines: string[] = []
  const { codingAgentPrs, codingAgentPrsMerged, reviewedByCopilot, coAuthoredCommits, premium } = copilot
  if (known(codingAgentPrs) && codingAgentPrs.value > 0) {
    const merged = known(codingAgentPrsMerged) && codingAgentPrsMerged.value > 0 ? `, ${formatNumber(codingAgentPrsMerged.value)} merged` : ''
    lines.push(
      `Copilot's coding agent worked on ${formatStatNumber(codingAgentPrs)} pull ${plural(codingAgentPrs.value, 'request')} with you${merged}`,
    )
  }
  if (known(reviewedByCopilot) && reviewedByCopilot.value > 0) {
    lines.push(
      `Copilot reviewed ${formatStatNumber(reviewedByCopilot)} of your pull ${plural(reviewedByCopilot.value, 'request')}`,
    )
  }
  if (known(coAuthoredCommits) && coAuthoredCommits.value > 0) {
    lines.push(`${formatStatNumber(coAuthoredCommits)} ${plural(coAuthoredCommits.value, 'commit')} carry a Copilot co-author trailer`)
  }
  if (premium && premium.totalRequests > 0) {
    const favourite = premium.favoriteModel ? `, mostly with ${premium.favoriteModel}` : ''
    lines.push(`${formatNumber(premium.totalRequests)} premium ${plural(premium.totalRequests, 'request')}${favourite}`)
  }
  if (stats.localCopilot) lines.unshift(...localCopilotLines(stats.localCopilot))
  return lines
}

export function copilotLine(stats: WrappedStats): string {
  const { copilot } = stats
  if (!copilot.detected) {
    return 'Copilot is waiting for you. Your first agent PR, review, or pairing session is just a prompt away.'
  }
  const [first] = copilotDetails(stats)
  const lead = first ?? copilot.archetype.tagline
  return /[.!?]$/.test(lead) ? lead : `${lead}.`
}

export function buildShareText(stats: WrappedStats, url: string): string {
  const link = url.trim()
  const tail = link ? ` Get yours: ${link}` : ''
  const commits = stats.totals.commits
  const prs = stats.totals.pullRequests

  // Ordered from least to most important so the cheapest parts are dropped first when the text is too long.
  const optional: { key: 'day' | 'prs' | 'commits'; text: string }[] = []
  if (known(commits) && commits.value > 0) {
    optional.push({ key: 'commits', text: `${formatStatNumber(commits)} ${plural(commits.value, 'commit')}` })
  }
  if (known(prs) && prs.value > 0) {
    optional.push({ key: 'prs', text: `${formatNumber(prs.value)} ${plural(prs.value, 'PR')}` })
  }
  if (stats.calendar.busiestDay) {
    optional.push({ key: 'day', text: `my busiest day on ${formatLongDate(stats.calendar.busiestDay.date)}` })
  }

  const render = (parts: readonly { text: string }[]): string =>
    parts.length > 0
      ? `My ${brandConfig.hashtag} ${stats.year}: ${formatList(parts.map((p) => p.text))}.${tail}`
      : `My ${brandConfig.hashtag} ${stats.year}.${tail}`

  const dropOrder: readonly ('day' | 'prs' | 'commits')[] = ['day', 'prs', 'commits']
  let parts = optional
  let text = render(parts)
  for (const key of dropOrder) {
    if (text.length <= SHARE_TEXT_MAX_LENGTH) break
    parts = parts.filter((p) => p.key !== key)
    text = render(parts)
  }
  return text
}

function topLanguagesText(stats: WrappedStats): string {
  return formatList(stats.languages.slice(0, 4).map((l) => `${l.name} ${formatPercent(l.share)}`))
}

/** Accessible description for an exported image. `cardKind` is matched loosely by keyword; unknown kinds get the overall summary. */
export function altTextSummary(stats: WrappedStats, cardKind = 'summary'): string {
  const kind = cardKind.toLowerCase()
  const who = `@${stats.username}`
  const lead = `GitHub Flashback ${stats.year} for ${who}`
  const { calendar, totals } = stats

  if (kind.includes('copilot')) {
    return `${lead}: Copilot chapter. ${stats.copilot.archetype.title}. ${copilotLine(stats)}`
  }
  if (kind.includes('lang')) {
    const text = topLanguagesText(stats)
    return text ? `${lead}: top languages ${text}.` : `${lead}: language mix not available yet.`
  }
  if (kind.includes('repo')) {
    const names = stats.topRepos.slice(0, 3).map((r) => r.fullName)
    return names.length > 0 ? `${lead}: most active repositories ${formatList(names)}.` : `${lead}: no repository activity yet.`
  }
  if (kind.includes('streak')) return `${lead}: ${streakLine(stats)}`
  if (kind.includes('heat') || kind.includes('calendar')) {
    return `${lead}: contribution calendar with ${formatNumber(calendar.total)} ${plural(calendar.total, 'contribution')} across ${formatNumber(calendar.activeDays)} active ${plural(calendar.activeDays, 'day')}. ${busiestDayLine(stats)}`
  }
  if (kind.includes('busiest')) return `${lead}: ${busiestDayLine(stats)} ${busiestMonthLine(stats)}`
  if (kind.includes('time') || kind.includes('clock') || kind.includes('hour')) return `${lead}: ${chronotypeLine(stats)}`
  if (kind.includes('archetype') || kind.includes('persona')) {
    const { archetype } = stats
    return `${lead}: you are ${archetype.title}. ${archetype.tagline} ${archetype.evidence.join('. ')}.`
  }

  const parts: string[] = []
  if (known(totals.commits) && totals.commits.value > 0) {
    parts.push(`${formatStatNumber(totals.commits)} ${plural(totals.commits.value, 'commit')}`)
  }
  if (known(totals.pullRequests) && totals.pullRequests.value > 0) {
    parts.push(`${formatStatNumber(totals.pullRequests)} pull ${plural(totals.pullRequests.value, 'request')}`)
  }
  if (calendar.activeDays > 0) parts.push(`${formatNumber(calendar.activeDays)} active ${plural(calendar.activeDays, 'day')}`)
  const body = parts.length > 0 ? `${formatList(parts)}.` : 'a fresh canvas with the whole year ahead.'
  return `${lead}: ${body} Developer archetype: ${stats.archetype.title}.`
}
