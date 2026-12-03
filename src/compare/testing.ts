/** Test-only builders: two near-identical people that a test nudges apart one number at a time. */
import { sampleStats } from '../stats/sample.ts'
import type { CopilotStats, Provenance, Stat, WrappedStats } from '../stats/types.ts'

export const stat = (value: number, provenance: Provenance = 'exact'): Stat<number> => ({ value, provenance })

export interface PersonSpec {
  login?: string
  name?: string | null
  commits?: Stat<number>
  prsMerged?: Stat<number>
  issues?: Stat<number>
  newRepos?: Stat<number>
  reviews?: Stat<number>
  conversations?: Stat<number>
  stars?: Stat<number>
  activeDays?: number
  streak?: number
  busiestDay?: number | null
  yoy?: number | null
  calendarTotal?: number
  calendarSource?: WrappedStats['calendar']['source']
  copilot?: Partial<CopilotStats>
  topLanguage?: string | null
}

const quietCopilot: CopilotStats = {
  detected: false,
  codingAgentPrs: stat(0, 'unavailable'),
  codingAgentPrsMerged: stat(0, 'unavailable'),
  reviewedByCopilot: stat(0, 'unavailable'),
  coAuthoredCommits: stat(0, 'detected'),
  topAgentRepos: [],
  premium: null,
  archetype: sampleStats('no-copilot').copilot.archetype,
}

/** Every number defaults to the same value, so any two people start as a dead heat. */
export function person(spec: PersonSpec = {}): WrappedStats {
  const base = sampleStats('heavy', 2025)
  const login = spec.login ?? 'mona'
  const languages =
    spec.topLanguage === null
      ? []
      : [{ name: spec.topLanguage ?? 'TypeScript', share: 0.6, color: '#3178C6', repoCount: 5 }, { name: 'Other', share: 0.4, color: '#8B949E', repoCount: 2 }]
  return {
    ...base,
    username: login,
    profile: { ...base.profile, login, name: spec.name === undefined ? login : spec.name },
    totals: {
      ...base.totals,
      contributions: stat(1000),
      commits: spec.commits ?? stat(500),
      pullRequests: stat(60),
      pullRequestsMerged: spec.prsMerged ?? stat(50),
      issuesOpened: spec.issues ?? stat(20),
      newRepos: spec.newRepos ?? stat(5),
      reviews: spec.reviews ?? stat(80),
      commentedThreads: spec.conversations ?? stat(120),
      starsGiven: spec.stars ?? stat(300),
    },
    calendar: {
      ...base.calendar,
      source: spec.calendarSource ?? 'graphql',
      total: spec.calendarTotal ?? 1000,
      activeDays: spec.activeDays ?? 150,
      longestStreak: { days: spec.streak ?? 12, start: '2025-03-01', end: '2025-03-12' },
      busiestDay: spec.busiestDay === null ? null : { date: '2025-06-03', count: spec.busiestDay ?? 30 },
      busiestMonth: { month: 5, count: 200 },
    },
    yearOverYear: spec.yoy === null ? null : { previousYear: 2024, previousTotal: 800, deltaPct: spec.yoy ?? 0.1 },
    languages,
    copilot: { ...quietCopilot, ...spec.copilot },
  }
}
