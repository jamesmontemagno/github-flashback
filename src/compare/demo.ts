/**
 * Demo mode: two deterministic sample people, no network at all (avatars are left empty so the UI draws monograms).
 * Side A is the "heavy" sample; side B is reshaped so the rivalry has twists (B out-reviews and out-streaks A).
 */
import { sampleStats } from '../stats/sample.ts'
import type { CopilotStats, LanguageShare, Stat, WrappedStats } from '../stats/types.ts'

const PEOPLE: Record<string, { name: string; bio: string }> = {
  octocat: { name: 'The Octocat', bio: 'Professional mascot. Part-time cat.' },
  hubot: { name: 'Hubot', bio: 'Automates the boring parts. Reviews the rest.' },
  mona: { name: 'Mona', bio: 'Ships small, ships often.' },
}

const exact = (value: number, note?: string): Stat<number> => ({ value, provenance: 'exact', ...(note ? { note } : {}) })
const sampled = (value: number, note?: string): Stat<number> => ({ value, provenance: 'sampled', ...(note ? { note } : {}) })

const rivalLanguages: LanguageShare[] = [
  { name: 'Python', share: 0.34, color: '#3572A5', repoCount: 12 },
  { name: 'TypeScript', share: 0.24, color: '#3178C6', repoCount: 9 },
  { name: 'Go', share: 0.15, color: '#00ADD8', repoCount: 6 },
  { name: 'Rust', share: 0.12, color: '#DEA584', repoCount: 4 },
  { name: 'Shell', share: 0.08, color: '#89E051', repoCount: 3 },
  { name: 'Other', share: 0.07, color: '#8B949E', repoCount: 2 },
]

function identify(stats: WrappedStats, login: string): WrappedStats {
  const person = PEOPLE[login.toLowerCase()]
  return {
    ...stats,
    username: login,
    profile: {
      ...stats.profile,
      login,
      name: person?.name ?? login,
      bio: person?.bio ?? null,
      avatarUrl: '',
      htmlUrl: `https://github.com/${login}`,
      orgs: [],
    },
    notes: ['Sample data for demonstration purposes only.'],
  }
}

function leaderSide(year: number): WrappedStats {
  return sampleStats('heavy', year)
}

function rivalSide(year: number): WrappedStats {
  const base = sampleStats('no-copilot', year)
  const lightCopilot: CopilotStats = sampleStats('light', year).copilot
  const contributions = base.totals.contributions.value
  return {
    ...base,
    totals: {
      ...base.totals,
      commits: exact(880, 'Public default-branch commits found by search'),
      pullRequests: exact(118),
      pullRequestsMerged: exact(94),
      issuesOpened: exact(38),
      reviews: exact(171),
      commentedThreads: exact(236, 'Conversations joined'),
      newRepos: exact(7),
      starsGiven: sampled(640),
    },
    calendar: {
      ...base.calendar,
      activeDays: 206,
      longestStreak: { days: 19, start: `${year}-03-04`, end: `${year}-03-22` },
      busiestDay: { date: `${year}-06-03`, count: 41 },
      busiestMonth: { month: 5, count: 291 },
    },
    yearOverYear: {
      previousYear: year - 1,
      previousTotal: Math.round(contributions / 1.41),
      deltaPct: 0.41,
    },
    languages: rivalLanguages,
    copilot: lightCopilot,
  }
}

/** The two demo profiles for `#/compare/<a>/<b>?demo=1`. Pure and deterministic. */
export function demoPair(a: string, b: string, year: number): { a: WrappedStats; b: WrappedStats } {
  return { a: identify(leaderSide(year), a), b: identify(rivalSide(year), b) }
}
