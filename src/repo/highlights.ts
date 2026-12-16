import { formatDate, formatInt, formatPercent, MONTH_NAMES, plural } from '../app/fmt.ts'
import { brandConfig } from '../brand/brand.config.ts'
import { hoursText, isKnown, repoAlt, reportPeriod, repoShareText, statText } from './copy.ts'
import { STAR_HISTORY_BASIS, starHistorySummary } from './stars.ts'
import type { RepoStat, RepoStats } from './types.ts'

export interface HighlightFact { value: string; label: string }
export interface RepoHighlight extends HighlightFact { detail: string }
export type RepoFeature = 'ship' | 'pulse' | 'crew' | 'pace' | 'stack'
export type RepoDesign = 'yearbook' | 'stars' | RepoFeature

export const repoDesigns: readonly { id: RepoDesign; name: string }[] = [
  { id: 'yearbook', name: 'Yearbook' }, { id: 'ship', name: 'Ship Log' },
  { id: 'pulse', name: 'Pulse' }, { id: 'crew', name: 'Crew' },
  { id: 'pace', name: 'Pace' }, { id: 'stack', name: 'Stack Mix' },
  { id: 'stars', name: 'Star History' },
]

export const factText = (fact: HighlightFact): string => `${fact.value} ${fact.label}`
const count = (s: RepoStat<number>, label: string): HighlightFact => ({ value: statText(s), label })
const detail = (facts: HighlightFact[]): string => facts.map(factText).join('  ·  ')

export function shippingHighlight({ totals: t }: RepoStats): RepoHighlight | null {
  const facts = [
    { stat: t.pullRequestsMerged, label: 'merged PRs' }, { stat: t.releases, label: 'releases' },
    { stat: t.issuesClosed, label: 'issues closed' },
  ].filter(({ stat }) => isKnown(stat))
  const first = facts.find(({ stat }) => stat.value > 0)
  return first ? { ...count(first.stat, first.label), detail: detail(facts.filter((f) => f !== first).map((f) => count(f.stat, f.label))) } : null
}

export function latestRelease(stats: RepoStats) {
  return isKnown(stats.releases) ? stats.releases.value.reduce<(typeof stats.releases.value)[number] | undefined>(
    (latest, entry) => !latest || entry.date > latest.date ? entry : latest, undefined) : undefined
}

export function pulseHighlight({ activity: a }: RepoStats): RepoHighlight | null {
  const streak = a.streak.value
  const run = isKnown(a.streak) && streak && streak.length > 0
    ? `${statText({ ...a.streak, value: streak.length })}-${streak.unit} streak` : ''
  const week = a.busiestWeek.value
  if (isKnown(a.busiestWeek) && week && week.commits > 0)
    return { value: statText({ ...a.busiestWeek, value: week.commits }), label: 'commits in the busiest week', detail: [`Week of ${formatDate(week.start, 'monthDay')}`, run].filter(Boolean).join('  ·  ') }
  const month = a.busiestMonth.value
  if (isKnown(a.busiestMonth) && month && month.commits > 0)
    return { value: statText({ ...a.busiestMonth, value: month.commits }), label: `commits in ${MONTH_NAMES[month.month]}`, detail: ['Busiest month', run].filter(Boolean).join('  ·  ') }
  return run ? { value: run, label: 'of consecutive commits', detail: isKnown(a.activeWeeks) ? `${statText(a.activeWeeks)} active weeks` : '' } : null
}

export function paceHighlight({ speed }: RepoStats): RepoHighlight | null {
  const measures: HighlightFact[] = []
  if (isKnown(speed.medianMergeHours) && speed.medianMergeHours.value !== null) measures.push({ value: hoursText(speed.medianMergeHours), label: 'median time to merge' })
  const within = speed.mergedWithinDay
  if (isKnown(within) && within.value !== null) measures.push({ value: statText({ ...within, value: within.value }, formatPercent), label: 'merged within 24h' })
  if (isKnown(speed.medianIssueCloseHours) && speed.medianIssueCloseHours.value !== null) measures.push({ value: hoursText(speed.medianIssueCloseHours), label: 'median time to close an issue' })
  return measures[0] ? { ...measures[0], detail: detail(measures.slice(1, 2)) } : null
}

export function repoHighlight(stats: RepoStats, kind: RepoFeature): RepoHighlight | null {
  const { totals: t, people, languages } = stats
  switch (kind) {
    case 'ship': return shippingHighlight(stats)
    case 'pulse': return pulseHighlight(stats)
    case 'pace': return paceHighlight(stats)
    case 'crew': {
      if (people.scope !== 'year') return null
      const named = isKnown(people.contributors) ? people.contributors.value.length : 0
      const yearly = isKnown(t.contributors)
      if (!named && !(yearly && t.contributors.value > 0)) return null
      const welcome = yearly && isKnown(t.newContributors) ? `${statText(t.newContributors)} first-time contributors` : ''
      const rosterNote = !named ? 'No identified profiles available'
        : people.truncated || people.contributors.provenance === 'sampled' ? 'Partial contributor list' : ''
      return {
        value: yearly ? statText(t.contributors) : String(named),
        label: yearly ? plural(t.contributors.value, 'contributor') : 'identified contributors',
        detail: [welcome, rosterNote].filter(Boolean).join('  ·  ') || 'Thank you for building this together',
      }
    }
    case 'stack': {
      const lead = isKnown(languages) && languages.value[0]
      return lead ? { value: formatPercent(lead.share, lead.share < 0.1 ? 1 : 0), label: lead.name, detail: 'Current repository language mix' } : null
    }
  }
}

export function standout(stats: RepoStats): (RepoHighlight & { art: 'crew' | 'spotlight' | 'pace' }) | null {
  const { newContributors, starsGained } = stats.totals
  if (isKnown(newContributors) && newContributors.value > 0) {
    return { ...count(newContributors, 'first-time contributors'), detail: 'New faces on the team', art: 'crew' }
  }
  if (isKnown(starsGained) && starsGained.value > 0) {
    return { ...count(starsGained, 'stars gained'), detail: 'A little love from the community', art: 'spotlight' }
  }
  const pace = paceHighlight(stats)
  return pace && { ...pace, art: 'pace' }
}

export function repoDesignCopy(stats: RepoStats, design: RepoDesign) {
  if (design === 'yearbook') return { alt: repoAlt(stats), text: repoShareText(stats) }
  if (design === 'stars') {
    const summary = `${STAR_HISTORY_BASIS}. ${starHistorySummary(stats.starHistory, stats.year)}`
    return { alt: `Star History card for ${stats.repo.fullName}. ${summary}`, text: `${stats.repo.fullName}: ${summary} ${brandConfig.hashtag}` }
  }
  const fact = repoHighlight(stats, design)
  if (!fact) throw new Error('This card needs data not available in the report.')
  const name = repoDesigns.find((d) => d.id === design)!.name
  const release = design === 'ship' ? latestRelease(stats) : undefined
  const info = [factText(fact), fact.detail, release && `${release.tag} (${formatDate(release.date, 'short')})`].filter(Boolean).join('. ')
  const intro = `${stats.repo.fullName} · ${reportPeriod(stats)}`
  const pictured = design === 'crew' && isKnown(stats.people.contributors) ? stats.people.contributors.value.length : 0
  const mural = pictured ? ` Avatars or initials for ${formatInt(pictured)} identified ${plural(pictured, 'profile')}.` : ''
  return { alt: `${name} card for ${intro}. ${info}.${mural}`, text: `${intro}: ${info}. ${brandConfig.hashtag}` }
}
