/**
 * Developer archetype: every `ArchetypeId` is scored with a transparent rule, the best qualifying one wins.
 *
 * Scoring (score is always 0..1):
 * - Each rule has a `bar` (the value that earns the archetype), a `ceiling` (the value that maxes it out),
 *   and an eligibility guard (minimum volume, so tiny samples cannot win).
 * - Qualifying (eligible and metric >= bar): `score = 0.5 + 0.5 * (metric - bar) / (ceiling - bar)`.
 * - Not qualifying: `score = 0.5 * min(metric / bar, 1)` — always below any qualifier.
 * - The winner is the qualifying archetype with the highest score. Exact ties go to the earlier id in
 *   `ARCHETYPE_ORDER`. When nothing qualifies (quiet or evenly-spread years) the result is `steady-builder`,
 *   titled "The Quiet Builder" for low-activity years, so everyone gets a flattering archetype.
 */
import type { Archetype, ArchetypeId, AccentKey, WrappedStats } from '../types.ts'
import { formatCompact, formatDurationHours, formatList, formatLongDate, formatNumber, formatPercent, plural, weekdayName } from '../format.ts'

export type ArchetypeInput = Pick<
  WrappedStats,
  'profile' | 'totals' | 'calendar' | 'timing' | 'prs' | 'topRepos' | 'languages' | 'collaborators'
>

export interface ArchetypeScore {
  id: ArchetypeId
  /** 0..1 */
  score: number
  qualifies: boolean
}

/** Deterministic tie-break order (and the canonical list of archetypes). */
export const ARCHETYPE_ORDER: readonly ArchetypeId[] = [
  'weekend-warrior',
  'the-closer',
  'the-reviewer',
  'conversationalist',
  'daily-driver',
  'polyglot',
  'open-source-wanderer',
  'the-pioneer',
  'the-maintainer',
  'steady-builder',
]

/**
 * Thresholds, exported for docs, tests, and the Methodology page. Time-of-day habits (night owl, early bird) are not
 * archetypes: they live in "Your rhythm", so the two chapters never repeat each other.
 */
export const ARCHETYPE_RULES = {
  weekendWarrior: { bar: 0.35, ceiling: 0.65, minContributions: 30 },
  theCloser: { bar: 0.8, ceiling: 1, minMerged: 12 },
  theReviewer: { bar: 1, ceiling: 3, minReviews: 15 },
  conversationalist: { bar: 0.5, ceiling: 1.5, minThreads: 40 },
  dailyDriver: { streakBar: 30, streakCeiling: 100, activeShareBar: 0.6, activeShareCeiling: 0.9 },
  polyglot: { bar: 5, ceiling: 8, minShare: 0.05 },
  openSourceWanderer: { bar: 8, ceiling: 25 },
  /** New public, non-fork repositories created in the year. */
  thePioneer: { bar: 6, ceiling: 20 },
  /** Issues you opened + issues of yours that were closed, per contribution, mostly in repos you own. */
  theMaintainer: { bar: 0.08, ceiling: 0.3, minIssues: 20, minOwnShare: 0.5 },
  /** Below this many contributions the fallback is titled "The Quiet Builder". */
  quietBuilderBelow: 100,
} as const

const ACCENTS: Record<ArchetypeId, AccentKey> = {
  'weekend-warrior': 'orange',
  'the-closer': 'green',
  'the-reviewer': 'blue',
  conversationalist: 'pink',
  'daily-driver': 'green',
  polyglot: 'pink',
  'open-source-wanderer': 'indigo',
  'the-pioneer': 'yellow',
  'the-maintainer': 'purple',
  'steady-builder': 'green',
}

const COPY: Record<Exclude<ArchetypeId, 'steady-builder'>, { title: string; tagline: string }> = {
  'weekend-warrior': {
    title: 'The Weekend Warrior',
    tagline: 'Saturdays and Sundays are for side quests, and you never skip them.',
  },
  'the-closer': { title: 'The Closer', tagline: "You don't just open pull requests, you land them." },
  'the-reviewer': { title: 'The Reviewer', tagline: "You make everyone else's code better. Quietly. Constantly." },
  conversationalist: {
    title: 'The Connector',
    tagline: 'Great software is built in the comments, and you are everywhere.',
  },
  'daily-driver': { title: 'The Daily Driver', tagline: 'Day after day, you light up the calendar.' },
  polyglot: { title: 'The Polyglot', tagline: 'Why pick one language when you can speak them all?' },
  'open-source-wanderer': {
    title: 'The Open Source Explorer',
    tagline: 'You roam from repo to repo, leaving things better than you found them.',
  },
  'the-pioneer': { title: 'The Pioneer', tagline: 'Always planting the next repo. Every great project starts with git init.' },
  'the-maintainer': { title: 'The Maintainer', tagline: 'You keep the lights on: triaging, closing, and tending the projects you own.' },
}

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x))

function bandScore(metric: number, bar: number, ceiling: number, eligible: boolean): { score: number; qualifies: boolean } {
  const qualifies = eligible && metric >= bar
  const score = qualifies
    ? 0.5 + 0.5 * clamp01((metric - bar) / (ceiling - bar))
    : 0.5 * clamp01(bar > 0 ? metric / bar : 0)
  return { score, qualifies }
}

/** Facts derived once and shared by scoring and evidence. */
interface Facts {
  contributions: number
  activeDays: number
  elapsedDays: number
  activeMonths: number
  elapsedMonths: number
  commits: number
  prs: number
  merged: number
  mergeRate: number
  reviews: number
  commentedThreads: number
  ossRepos: number
  ossPrs: number
  newRepos: number
  issuesOpened: number
  issuesClosed: number
  /** Share (0..1) of the sampled top-repo activity that is in repos you own. */
  ownShare: number
  strongLanguages: ArchetypeInput['languages']
  weekendContributions: number
}

function factsOf(input: ArchetypeInput): Facts {
  const { totals, calendar, prs, languages, topRepos } = input
  const days = calendar.days
  const lastMonth = days.length > 0 ? Number((days[days.length - 1] as { date: string }).date.slice(5, 7)) : 0
  const valueIfKnown = (stat: { value: number; provenance: string }) => (stat.provenance === 'unavailable' ? 0 : stat.value)
  const repoActivity = topRepos.reduce((sum, r) => sum + r.activity, 0)
  const ownActivity = topRepos.reduce((sum, r) => sum + (r.isOwn ? r.activity : 0), 0)
  return {
    contributions: totals.contributions.value,
    activeDays: calendar.activeDays,
    elapsedDays: days.length,
    activeMonths: calendar.byMonth.filter((n) => n > 0).length,
    elapsedMonths: lastMonth,
    commits: totals.commits.value,
    prs: totals.pullRequests.value,
    merged: totals.pullRequestsMerged.value,
    mergeRate: totals.mergeRate.value ?? 0,
    reviews: totals.reviews.value,
    commentedThreads: totals.commentedThreads.value,
    ossRepos: valueIfKnown(prs.ossRepos),
    ossPrs: valueIfKnown(prs.ossPullRequests),
    newRepos: valueIfKnown(totals.newRepos),
    issuesOpened: valueIfKnown(totals.issuesOpened),
    issuesClosed: valueIfKnown(totals.issuesClosed),
    ownShare: repoActivity > 0 ? ownActivity / repoActivity : 0,
    strongLanguages: languages.filter((l) => l.name !== 'Other' && l.share >= ARCHETYPE_RULES.polyglot.minShare),
    weekendContributions: (calendar.byWeekday[0] ?? 0) + (calendar.byWeekday[6] ?? 0),
  }
}

export function scoreArchetypes(input: ArchetypeInput): ArchetypeScore[] {
  const f = factsOf(input)
  const r = ARCHETYPE_RULES
  const { calendar } = input
  const activeShare = f.elapsedDays > 0 ? f.activeDays / f.elapsedDays : 0

  const streakByDays = bandScore(calendar.longestStreak.days, r.dailyDriver.streakBar, r.dailyDriver.streakCeiling, true)
  const streakByShare = bandScore(activeShare, r.dailyDriver.activeShareBar, r.dailyDriver.activeShareCeiling, f.activeDays >= 30)
  const streak = streakByDays.score >= streakByShare.score ? streakByDays : streakByShare

  const evenness = f.elapsedMonths > 0 ? f.activeMonths / f.elapsedMonths : 0
  const issueEvents = f.issuesOpened + f.issuesClosed

  const scores: Record<ArchetypeId, { score: number; qualifies: boolean }> = {
    'weekend-warrior': bandScore(
      calendar.weekendShare,
      r.weekendWarrior.bar,
      r.weekendWarrior.ceiling,
      f.contributions >= r.weekendWarrior.minContributions,
    ),
    'the-closer': bandScore(f.mergeRate, r.theCloser.bar, r.theCloser.ceiling, f.merged >= r.theCloser.minMerged),
    'the-reviewer': bandScore(
      f.reviews / Math.max(f.prs, 1),
      r.theReviewer.bar,
      r.theReviewer.ceiling,
      input.totals.pullRequests.provenance !== 'unavailable' && f.reviews >= r.theReviewer.minReviews,
    ),
    conversationalist: bandScore(
      f.commentedThreads / Math.max(f.commits, 1),
      r.conversationalist.bar,
      r.conversationalist.ceiling,
      !input.totals.commits.atLeast && input.totals.commits.provenance !== 'unavailable' && f.commentedThreads >= r.conversationalist.minThreads,
    ),
    'daily-driver': streak,
    polyglot: bandScore(f.strongLanguages.length, r.polyglot.bar, r.polyglot.ceiling, true),
    'open-source-wanderer': bandScore(f.ossRepos, r.openSourceWanderer.bar, r.openSourceWanderer.ceiling, true),
    'the-pioneer': bandScore(f.newRepos, r.thePioneer.bar, r.thePioneer.ceiling, true),
    'the-maintainer': bandScore(
      issueEvents / Math.max(f.contributions, 1),
      r.theMaintainer.bar,
      r.theMaintainer.ceiling,
      issueEvents >= r.theMaintainer.minIssues && f.ownShare >= r.theMaintainer.minOwnShare,
    ),
    // The default archetype never "qualifies": it is what you get when nothing else does.
    'steady-builder': { score: 0.5 * clamp01(evenness), qualifies: false },
  }
  return ARCHETYPE_ORDER.map((id) => ({ id, ...scores[id] }))
}

function steadyBuilder(f: Facts): Pick<Archetype, 'title' | 'tagline'> {
  if (f.contributions < ARCHETYPE_RULES.quietBuilderBelow) {
    return { title: 'The Quiet Builder', tagline: 'Small, thoughtful steps still get you somewhere great.' }
  }
  return { title: 'The Steady Builder', tagline: 'Slow and steady ships the most.' }
}

const pct = (x: number): string => formatPercent(x)
const count = (n: number, one: string, many?: string): string => `${formatNumber(n)} ${plural(n, one, many)}`

function evidenceFor(id: ArchetypeId, input: ArchetypeInput, f: Facts): string[] {
  const { calendar, prs, languages, collaborators, topRepos } = input
  const out: string[] = []
  switch (id) {
    case 'weekend-warrior':
      out.push(`${pct(calendar.weekendShare)} of your contributions landed on a weekend`)
      out.push(`${count(f.weekendContributions, 'contribution')} on Saturdays and Sundays`)
      if (calendar.busiestWeekday) out.push(`Your busiest day of the week was ${weekdayName(calendar.busiestWeekday.weekday)}`)
      break
    case 'the-closer':
      out.push(`${pct(f.mergeRate)} of your pull requests were merged`)
      out.push(`${count(f.merged, 'pull request')} merged`)
      if (prs.medianHoursToMerge !== null) out.push(`Your median PR merged in ${formatDurationHours(prs.medianHoursToMerge)}`)
      break
    case 'the-reviewer':
      out.push(`You reviewed ${count(f.reviews, 'pull request')} and opened ${formatNumber(f.prs)}`)
      if (f.prs > 0) out.push(`That's ${(f.reviews / f.prs).toFixed(1)} reviews for every PR you opened`)
      if (collaborators[0]) out.push(`Your most frequent teammate was @${collaborators[0].login}`)
      break
    case 'conversationalist':
      out.push(`${formatNumber(f.commentedThreads)} conversations joined`)
      out.push(`That's about ${((f.commentedThreads / Math.max(f.commits, 1)) * 10).toFixed(1)} conversations for every 10 commits`)
      if (prs.hottestThread) out.push(`Your hottest thread drew ${count(prs.hottestThread.comments, 'comment')}`)
      break
    case 'daily-driver': {
      out.push(`Your longest streak was ${count(calendar.longestStreak.days, 'day')} in a row`)
      out.push(`You showed up on ${formatNumber(f.activeDays)} days (${pct(f.elapsedDays > 0 ? f.activeDays / f.elapsedDays : 0)} of the calendar)`)
      if (calendar.currentStreak.days > 0) out.push(`You're on a ${calendar.currentStreak.days}-day streak right now`)
      break
    }
    case 'polyglot': {
      out.push(`${f.strongLanguages.length} languages each make up ${pct(ARCHETYPE_RULES.polyglot.minShare)}+ of your work`)
      const top = languages[0]
      if (top) out.push(`Your top language was ${top.name} at ${pct(top.share)}`)
      const names = f.strongLanguages.slice(0, 4).map((l) => l.name)
      if (names.length > 1) out.push(`Fluent in ${formatList(names)}`)
      break
    }
    case 'open-source-wanderer': {
      out.push(`You contributed to ${count(f.ossRepos, 'repo')} you don't own`)
      if (f.ossPrs > 0) out.push(`${count(f.ossPrs, 'pull request')} to other people's projects`)
      const away = topRepos.find((r) => !r.isOwn)
      if (away) out.push(`Most active away from home: ${away.fullName}`)
      break
    }
    case 'the-pioneer': {
      out.push(`You started ${count(f.newRepos, 'new repo')} this year`)
      const fresh = topRepos.find((r) => r.isOwn)
      if (fresh) out.push(`Your busiest home base was ${fresh.fullName}`)
      if (f.ossRepos > 0) out.push(`And you still found time to contribute to ${count(f.ossRepos, 'repo')} you don't own`)
      break
    }
    case 'the-maintainer': {
      out.push(`${count(f.issuesOpened, 'issue')} opened and ${formatNumber(f.issuesClosed)} of yours closed`)
      out.push(`${pct(f.ownShare)} of your repo activity was in projects you own`)
      const home = topRepos.find((r) => r.isOwn)
      if (home) out.push(`Your busiest repo was ${home.fullName}`)
      break
    }
    case 'steady-builder':
      if (f.contributions <= 0) {
        out.push('A fresh canvas: 0 contributions so far, so every square is still up for grabs')
        if (input.profile.accountAgeYears > 0) {
          out.push(`Your GitHub account is ${count(input.profile.accountAgeYears, 'year')} old and just getting started`)
        }
        break
      }
      out.push(`You showed up on ${count(f.activeDays, 'day')}`)
      out.push(`${formatNumber(f.contributions)} contributions across ${f.activeMonths} of ${f.elapsedMonths} months`)
      if (calendar.busiestDay) {
        out.push(`Your best day had ${count(calendar.busiestDay.count, 'contribution')} on ${formatLongDate(calendar.busiestDay.date)}`)
      }
      break
  }
  const fallbacks = [
    `${formatCompact(f.contributions)} contributions this year`,
    `You showed up on ${count(f.activeDays, 'day')}`,
  ]
  for (const line of fallbacks) if (out.length < 2 && !out.includes(line)) out.push(line)
  return out.slice(0, 3)
}

export function computeArchetype(input: ArchetypeInput): Archetype {
  const f = factsOf(input)
  const qualifiers = scoreArchetypes(input)
    .filter((s) => s.qualifies)
    .sort((a, b) => b.score - a.score || ARCHETYPE_ORDER.indexOf(a.id) - ARCHETYPE_ORDER.indexOf(b.id))
  const id: ArchetypeId = qualifiers[0]?.id ?? 'steady-builder'
  const copy = id === 'steady-builder' ? steadyBuilder(f) : COPY[id]
  return { id, title: copy.title, tagline: copy.tagline, evidence: evidenceFor(id, input, f), accent: ACCENTS[id] }
}
