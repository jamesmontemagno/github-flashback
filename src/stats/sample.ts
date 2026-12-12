/**
 * Deterministic sample `WrappedStats` for the app, tests, and artwork, seeded by variant for the selected year.
 */
import { languageColor } from '../brand/languageColors.ts'
import { hashSeed, mulberry32 } from '../util/rng.ts'
import { daysInYear } from './compute/dates.ts'
import type {
  Archetype,
  BoostStats,
  CalendarStats,
  CopilotStats,
  DayCount,
  IsoDate,
  LanguageShare,
  Stat,
  StreakInfo,
  WrappedStats,
  YearHistoryEntry,
} from './types.ts'

export type SampleVariant = 'heavy' | 'light' | 'no-copilot' | 'boost'

const exact = <T>(value: T, note?: string): Stat<T> => ({ value, provenance: 'exact', ...(note ? { note } : {}) })
const sampled = <T>(value: T, note?: string): Stat<T> => ({ value, provenance: 'sampled', ...(note ? { note } : {}) })
const detected = <T>(value: T, note?: string): Stat<T> => ({ value, provenance: 'detected', ...(note ? { note } : {}) })

function iso(d: Date): IsoDate {
  return d.toISOString().slice(0, 10)
}

function level(count: number, max: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0
  const r = count / max
  if (r > 0.75) return 4
  if (r > 0.5) return 3
  if (r > 0.25) return 2
  return 1
}

function longestRun(days: DayCount[], pred: (d: DayCount) => boolean): StreakInfo {
  let best: StreakInfo = { days: 0, start: null, end: null }
  let curStart = -1
  for (let i = 0; i <= days.length; i++) {
    const ok = i < days.length && pred(days[i] as DayCount)
    if (ok && curStart < 0) curStart = i
    if (!ok && curStart >= 0) {
      const len = i - curStart
      if (len > best.days) {
        best = { days: len, start: (days[curStart] as DayCount).date, end: (days[i - 1] as DayCount).date }
      }
      curStart = -1
    }
  }
  return best
}

function buildCalendar(year: number, scale: number, seed: number): CalendarStats {
  const rng = mulberry32(seed)
  const start = Date.UTC(year, 0, 1)
  const raw: { date: IsoDate; count: number; weekday: number; month: number }[] = []
  const length = daysInYear(year)
  for (let i = 0; i < length; i++) {
    const d = new Date(start + i * 86_400_000)
    const weekday = d.getUTCDay()
    const month = d.getUTCMonth()
    const weekend = weekday === 0 || weekday === 6
    const seasonal = 0.7 + 0.6 * Math.sin(((month - 1) / 12) * Math.PI * 2) ** 2 + (month === 9 ? 0.8 : 0)
    const active = rng() < (weekend ? 0.35 : 0.85) * Math.min(1, seasonal)
    let count = active ? Math.round(rng() * rng() * 22 * scale * seasonal) + 1 : 0
    if (iso(d) === `${year}-10-14`) count = Math.round(58 * scale) // the big day
    // a quiet stretch in late August
    if (month === 7 && d.getUTCDate() >= 12 && d.getUTCDate() <= 21) count = 0
    raw.push({ date: iso(d), count, weekday, month })
  }
  const max = Math.max(...raw.map((r) => r.count), 1)
  const days: DayCount[] = raw.map((r) => ({ date: r.date, count: r.count, level: level(r.count, max) }))

  const byMonth = new Array<number>(12).fill(0)
  const byWeekday = new Array<number>(7).fill(0)
  for (const r of raw) {
    byMonth[r.month] = (byMonth[r.month] ?? 0) + r.count
    byWeekday[r.weekday] = (byWeekday[r.weekday] ?? 0) + r.count
  }
  const total = byMonth.reduce((a, b) => a + b, 0)
  const busiest = days.reduce((a, b) => (b.count > a.count ? b : a))
  const busiestMonth = byMonth.indexOf(Math.max(...byMonth))
  const busiestWeekday = byWeekday.indexOf(Math.max(...byWeekday))

  let bestWeek = { start: days[0]?.date ?? `${year}-01-01`, count: 0 }
  for (let i = 0; i + 7 <= days.length; i += 7) {
    const c = days.slice(i, i + 7).reduce((s, d) => s + d.count, 0)
    if (c > bestWeek.count) bestWeek = { start: (days[i] as DayCount).date, count: c }
  }

  const longestStreak = longestRun(days, (d) => d.count > 0)
  return {
    days,
    source: 'profile',
    total,
    activeDays: days.filter((d) => d.count > 0).length,
    busiestDay: { date: busiest.date, count: busiest.count },
    busiestMonth: { month: busiestMonth, count: byMonth[busiestMonth] ?? 0 },
    busiestWeekday: { weekday: busiestWeekday, count: byWeekday[busiestWeekday] ?? 0 },
    busiestWeek: bestWeek,
    longestStreak,
    currentStreak: { days: 3, start: `${year}-12-29`, end: `${year}-12-31` },
    quietestStretch: longestRun(days, (d) => d.count === 0),
    byMonth,
    byWeekday,
    weekendShare: (byWeekday[0]! + byWeekday[6]!) / Math.max(total, 1),
    holidayContributions: [
      { date: `${year}-12-25`, label: 'Christmas Day', count: days.find((d) => d.date === `${year}-12-25`)?.count ?? 0 },
      { date: `${year}-01-01`, label: "New Year's Day", count: days.find((d) => d.date === `${year}-01-01`)?.count ?? 0 },
    ],
  }
}

function archetypeFor(calendar: CalendarStats): Archetype {
  return {
    id: 'daily-driver',
    title: 'The Daily Driver',
    tagline: 'Day after day, you light up the calendar.',
    evidence: [
      `Your longest streak was ${calendar.longestStreak.days} days in a row`,
      `You showed up on ${calendar.activeDays} days this year`,
      `Your busiest day was ${calendar.busiestDay?.count ?? 0} contributions in one go`,
    ],
    accent: 'green',
  }
}

function copilotFor(variant: SampleVariant): CopilotStats {
  if (variant === 'no-copilot') {
    return {
      detected: false,
      codingAgentPrs: exact(0),
      codingAgentPrsMerged: exact(0),
      reviewedByCopilot: exact(0),
      coAuthoredCommits: detected(0),
      topAgentRepos: [],
      premium: null,
      archetype: { id: 'none', title: 'Copilot is waiting for you', tagline: 'No Copilot activity spotted this year. Pull up a chair!' },
    }
  }
  const heavy = variant === 'heavy' || variant === 'boost'
  return {
    detected: true,
    codingAgentPrs: exact(heavy ? 64 : 5),
    codingAgentPrsMerged: exact(heavy ? 51 : 3),
    reviewedByCopilot: exact(heavy ? 88 : 7),
    coAuthoredCommits: detected(heavy ? 212 : 14, 'Commits with a Co-authored-by: Copilot trailer'),
    topAgentRepos: heavy
      ? [
          { fullName: 'octo-org/wrapped-web', count: 22 },
          { fullName: 'octo-org/api-gateway', count: 17 },
          { fullName: 'octocat/dotfiles', count: 9 },
        ]
      : [{ fullName: 'octocat/hello-world', count: 3 }],
    premium: heavy
      ? {
          totalRequests: 4280,
          favoriteModel: 'Claude Sonnet',
          byModel: [
            { model: 'Claude Sonnet', requests: 2100 },
            { model: 'GPT-5', requests: 1500 },
            { model: 'Gemini Pro', requests: 680 },
          ],
        }
      : null,
    archetype: heavy
      ? { id: 'autopilot', title: 'The Autopilot', tagline: 'You hand Copilot the keys and it actually lands the plane.' }
      : { id: 'copilot-curious', title: 'Copilot-Curious', tagline: "You've dipped a toe in. The water's warm." },
  }
}

const languageSeed: [string, number][] = [
  ['TypeScript', 0.38],
  ['C#', 0.22],
  ['Python', 0.14],
  ['Go', 0.1],
  ['Shell', 0.07],
  ['CSS', 0.05],
  ['Other', 0.04],
]

/** Lifetime totals, oldest first, ending with `previous` (year - 1) and `current` so they agree with the headline stats. */
function yearHistoryFor(variant: SampleVariant, year: number, previous: number, current: number): YearHistoryEntry[] {
  const rng = mulberry32(hashSeed(`sample-history:${variant === 'boost' ? 'heavy' : variant}`))
  const first = 2011
  const entries: YearHistoryEntry[] = []
  const span = year - first
  for (let y = first; y <= year; y++) {
    if (y === year) entries.push({ year: y, total: current })
    else if (y === year - 1) entries.push({ year: y, total: previous })
    else {
      const progress = (y - first) / Math.max(1, span)
      const wobble = 0.75 + rng() * 0.5
      entries.push({ year: y, total: Math.max(12, Math.round(previous * (0.08 + 0.85 * progress ** 1.6) * wobble)) })
    }
  }
  return entries
}

const boostSample: BoostStats = {
  privateContributions: 1_840,
  linesAdded: 412_880,
  linesDeleted: 268_340,
  biggestPr: {
    title: 'Move the build to a monorepo',
    repo: 'octo-org/api-gateway',
    url: 'https://github.com/octo-org/api-gateway/pull/1288',
    additions: 18_204,
    deletions: 9_877,
    changedFiles: 612,
  },
  reviewOutcomes: { approved: 214, changesRequested: 37, commented: 96 },
  discussions: { started: 12, answered: 48 },
  reactionsReceived: 2_150,
}

export function sampleStats(variant: SampleVariant = 'heavy', year = 2025): WrappedStats {
  const scale = variant === 'light' ? 0.25 : 1
  const boosted = variant === 'boost'
  const calendar = buildCalendar(year, scale, hashSeed(`sample:${boosted ? 'heavy' : variant}`))
  if (boosted) calendar.source = 'graphql'
  const heavy = variant !== 'light'
  const contributions = calendar.total
  const commits = Math.round(contributions * 0.68)
  const prs = Math.round(contributions * 0.09)
  const previousTotal = Math.round(contributions * 0.78)
  const ownedStars = heavy ? 18_260 : 41
  const forkStars = heavy ? 150 : 2
  const collaboratorStars = heavy ? 12_490 : 83

  const languages: LanguageShare[] = languageSeed.map(([name, share], i) => ({
    name,
    share,
    color: languageColor(name === 'Other' ? null : name),
    repoCount: Math.max(1, Math.round((8 - i) * (heavy ? 2 : 0.5))),
  }))

  const hourly = [
    16, 11, 6, 2, 1, 0, 1, 3, 8, 13, 17, 18, 10, 14, 19, 20, 17, 12, 9, 12, 20, 30, 40, 34,
  ]
  const hourlyTotal = hourly.reduce((a, b) => a + b, 0)
  const nightHours = [22, 23, 0, 1, 2, 3, 4]
  const morningHours = [5, 6, 7, 8]
  const shareOf = (hours: number[]): number => Math.round((hours.reduce((s, h) => s + (hourly[h] ?? 0), 0) / hourlyTotal) * 100) / 100

  return {
    schemaVersion: 1,
    username: 'octocat',
    year,
    generatedAt: `${year + 1}-01-02T09:00:00.000Z`,
    isPartialYear: false,
    through: `${year}-12-31`,
    mode: boosted ? 'boost' : 'public',
    profile: {
      login: 'octocat',
      id: 583231,
      name: 'The Octocat',
      avatarUrl: 'https://avatars.githubusercontent.com/u/583231?v=4',
      htmlUrl: 'https://github.com/octocat',
      bio: 'Professional mascot. Part-time cat.',
      company: '@github',
      location: 'San Francisco',
      createdAt: '2011-01-25T18:44:36Z',
      followers: heavy ? 21_480 : 312,
      following: 9,
      publicRepos: heavy ? 64 : 12,
      publicGists: 8,
      accountAgeYears: 14,
      anniversary: { date: `${year}-01-25`, years: 14 },
      orgs: [{ login: 'github', avatarUrl: 'https://avatars.githubusercontent.com/u/9919?v=4' }],
    },
    totals: {
      contributions: exact(contributions),
      commits: exact(commits, 'Public default-branch commits found by search'),
      pullRequests: exact(prs),
      pullRequestsMerged: exact(Math.round(prs * 0.82)),
      mergeRate: exact(0.82),
      issuesOpened: exact(Math.round(contributions * 0.03)),
      issuesClosed: exact(Math.round(contributions * 0.025)),
      reviews: exact(Math.round(contributions * 0.07)),
      commentedThreads: exact(Math.round(contributions * 0.12), 'Conversations joined'),
      newRepos: exact(heavy ? 9 : 2),
      starsEarned: exact(ownedStars),
      starsOnForks: exact(forkStars),
      starsOnCollaborations: exact(collaboratorStars),
      starsAcrossRepos: exact(ownedStars + forkStars + collaboratorStars),
      starsGiven: sampled(heavy ? 420 : 35),
    },
    calendar,
    yearOverYear: { previousYear: year - 1, previousTotal, deltaPct: 0.282 },
    yearHistory: yearHistoryFor(variant, year, previousTotal, contributions),
    timing: {
      hourly,
      sampleSize: hourlyTotal * 3,
      peakHour: hourly.indexOf(Math.max(...hourly)),
      nightShare: shareOf(nightHours),
      morningShare: shareOf(morningHours),
      chronotype: 'night-owl',
    },
    prs: {
      fastestMerge: { title: 'Fix typo in README', repo: 'octocat/hello-world', number: 412, url: 'https://github.com/octocat/hello-world/pull/412', hours: 0.03 },
      longestLived: { title: 'Rewrite the build pipeline', repo: 'octo-org/api-gateway', number: 1288, url: 'https://github.com/octo-org/api-gateway/pull/1288', hours: 24 * 71 },
      medianHoursToMerge: 5.4,
      hottestThread: { title: 'Tabs vs spaces: a retrospective', repo: 'octo-org/wrapped-web', number: 77, url: 'https://github.com/octo-org/wrapped-web/issues/77', kind: 'issue', comments: 143 },
      ossPullRequests: sampled(heavy ? 37 : 4),
      ossRepos: sampled(heavy ? 21 : 3),
    },
    topRepos: [
      { fullName: 'octo-org/wrapped-web', url: 'https://github.com/octo-org/wrapped-web', activity: 412, isOwn: false, language: 'TypeScript', stars: 9120 },
      { fullName: 'octo-org/api-gateway', url: 'https://github.com/octo-org/api-gateway', activity: 301, isOwn: false, language: 'C#', stars: 2210 },
      { fullName: 'octocat/dotfiles', url: 'https://github.com/octocat/dotfiles', activity: 188, isOwn: true, language: 'Shell', stars: 840 },
      { fullName: 'octocat/hello-world', url: 'https://github.com/octocat/hello-world', activity: 97, isOwn: true, language: 'Python', stars: 3100 },
      { fullName: 'microsoft/vscode', url: 'https://github.com/microsoft/vscode', activity: 41, isOwn: false, language: 'TypeScript', stars: 170_000 },
    ],
    languages,
    commitText: {
      sampleSize: 300,
      topWords: [
        { word: 'fix', count: 61 },
        { word: 'add', count: 48 },
        { word: 'update', count: 44 },
        { word: 'refactor', count: 23 },
        { word: 'tests', count: 19 },
        { word: 'wip', count: 11 },
      ],
      topWord: 'fix',
      emoji: [
        { emoji: '✨', count: 18 },
        { emoji: '🐛', count: 14 },
        { emoji: '🚀', count: 6 },
      ],
    },
    collaborators: [
      { login: 'hubot', avatarUrl: 'https://avatars.githubusercontent.com/u/480938?v=4', interactions: 54 },
      { login: 'defunkt', avatarUrl: 'https://avatars.githubusercontent.com/u/2?v=4', interactions: 31 },
      { login: 'mojombo', avatarUrl: 'https://avatars.githubusercontent.com/u/1?v=4', interactions: 22 },
    ],
    copilot: copilotFor(variant),
    archetype: archetypeFor(calendar),
    boost: boosted ? boostSample : null,
    notes: ['Sample data for demonstration purposes only.'],
  }
}
