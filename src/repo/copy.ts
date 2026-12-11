/** Words for Repository Flashback: headlines, alt text, and share text. Celebratory, never a scoreboard. */
import { brandConfig } from '../brand/brand.config.ts'
import type { RepoCardTheme } from './card.ts'
import { defaultCardTheme } from '../render/themes.ts'
import { routeHref } from '../app/router.ts'
import { formatDate, formatHours, formatInt, MONTH_NAMES, plural, WEEKDAY_NAMES } from '../app/fmt.ts'
import { formatList } from '../stats/format.ts'
import type { RepoStat, RepoStats } from './types.ts'
import type { RepoDesign } from './highlights.ts'

export type CardSizeName = 'landscape' | 'square'

/** "n/a", "≈1,234", "100+", or "1,234": the number as a reader should see it. */
export function statText(stat: RepoStat<number>, format: (n: number) => string = formatInt): string {
  if (stat.provenance === 'unavailable') return 'n/a'
  const text = format(stat.value)
  if (stat.atLeast) return `${text}+`
  return stat.provenance === 'sampled' || stat.provenance === 'estimated' ? `≈${text}` : text
}

export const isKnown = (stat: RepoStat<unknown>): boolean => stat.provenance !== 'unavailable'

export const reportPeriod = (stats: RepoStats): string =>
  `${stats.year}${stats.isPartialYear ? ` through ${stats.through}` : ''}${stats.demo ? ' (sample data)' : ''}`

/** The page hash for this report, appended to the site URL. */
export function repoLink(stats: Pick<RepoStats, 'repo' | 'year'>): string {
  const base = brandConfig.siteUrl.endsWith('/') ? brandConfig.siteUrl : `${brandConfig.siteUrl}/`
  return `${base}${routeHref({ name: 'repo', owner: stats.repo.owner, repo: stats.repo.name, year: stats.year })}`
}

const safeSegment = (text: string): string => text.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')

export function repoFileName(stats: Pick<RepoStats, 'repo' | 'year'>, size: CardSizeName, design: RepoDesign = 'yearbook', theme: RepoCardTheme = defaultCardTheme): string {
  return `${brandConfig.fileSlug}-repo-${stats.year}-${safeSegment(stats.repo.owner)}-${safeSegment(stats.repo.name)}-${design}-${size}${theme === 'dark' ? '' : `-${theme}`}.png`
}

export function repoZipFileName(stats: Pick<RepoStats, 'repo' | 'year'>, size: CardSizeName, theme: RepoCardTheme): string {
  return `${brandConfig.fileSlug}-repo-${stats.year}-${safeSegment(stats.repo.owner)}-${safeSegment(stats.repo.name)}-all-${size}-${theme}.zip`
}

/** One celebratory sentence for the top of the page. */
export function repoHeadline(stats: RepoStats): string {
  const { repo, year, totals } = stats
  if (stats.notYetCreated) {
    return `${repo.fullName} didn't exist yet in ${year}. It was created ${formatDate(repo.createdAt, 'long')}, so its story starts later.`
  }
  if (repo.isEmpty) return `Nothing has been pushed to ${repo.fullName} yet. Its first commit will be the start of a great year.`
  const commits = totals.commits
  const people = totals.contributors
  if (isKnown(commits) && commits.value > 0) {
    const count = isKnown(people) && people.value > 0 ? `${statText(people)} ${plural(people.value, 'contributor')}` : ''
    const crew = count ? ` from ${count}` : ''
    return `${repo.fullName} landed ${statText(commits)} ${plural(commits.value, 'commit')}${crew} in ${year}.`
  }
  if (isKnown(totals.pullRequestsMerged) && totals.pullRequestsMerged.value > 0) {
    return `${repo.fullName} merged ${statText(totals.pullRequestsMerged)} pull ${plural(totals.pullRequestsMerged.value, 'request')} in ${year}.`
  }
  if (isKnown(commits) || isKnown(totals.pullRequestsOpened)) return `${repo.fullName} had a quiet ${year}, and quiet years are allowed.`
  return `Here is ${repo.fullName}'s ${year} in review.`
}

/** Plain-language description of the card image. */
export function repoAlt(stats: RepoStats): string {
  const { totals, activity } = stats
  const parts: string[] = [`Yearbook card for ${stats.repo.fullName} · ${reportPeriod(stats)}.`]
  const figures: string[] = []
  if (isKnown(totals.commits)) figures.push(`${statText(totals.commits)} ${plural(totals.commits.value, 'commit')}`)
  if (isKnown(totals.pullRequestsMerged)) figures.push(`${statText(totals.pullRequestsMerged)} merged pull ${plural(totals.pullRequestsMerged.value, 'request')}`)
  if (isKnown(totals.contributors)) figures.push(`${statText(totals.contributors)} ${plural(totals.contributors.value, 'contributor')}`)
  if (isKnown(totals.releases)) figures.push(`${statText(totals.releases)} ${plural(totals.releases.value, 'release')}`)
  if (figures.length > 0) parts.push(`${formatList(figures)}.`)
  const month = activity.busiestMonth.value
  if (month && isKnown(activity.busiestMonth)) parts.push(`${MONTH_NAMES[month.month]} was the busiest month.`)
  parts.push(`Repository personality: ${stats.personality.name}. ${stats.personality.tagline}`)
  return parts.join(' ')
}

/** Default post text. The link is passed separately to the composer, so it is not part of this string. */
export function repoShareText(stats: RepoStats): string {
  const { totals, personality } = stats
  const bits: string[] = []
  if (isKnown(totals.commits) && totals.commits.value > 0) bits.push(`${statText(totals.commits)} commits`)
  if (isKnown(totals.pullRequestsMerged) && totals.pullRequestsMerged.value > 0) bits.push(`${statText(totals.pullRequestsMerged)} merged PRs`)
  if (isKnown(totals.contributors) && totals.contributors.value > 0) bits.push(`${statText(totals.contributors)} contributors`)
  const lead = `${stats.repo.fullName} in ${reportPeriod(stats)}${bits.length ? `: ${formatList(bits)}` : ''}.`
  return `${lead} We're ${personality.name}. Thank you to everyone who helped. ${brandConfig.hashtag}`
}

/** "11 hours" / "n/a" for the speed tiles. */
export function hoursText(stat: RepoStat<number | null>): string {
  return stat.value === null ? 'n/a' : statText({ ...stat, value: stat.value }, formatHours)
}

export const weekdayName = (weekday: number): string => WEEKDAY_NAMES[((weekday % 7) + 7) % 7] ?? ''
