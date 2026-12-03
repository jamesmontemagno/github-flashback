import { sampleStats } from '../stats/sample.ts'
import { withLocalCopilot } from '../copilotCli/blend.ts'
import { exampleUsage } from '../copilotCli/fixture.ts'
import { buildUsage } from '../copilotCli/merge.ts'
import { COPILOT_USAGE_SCHEMA } from '../copilotCli/types.ts'
import type { BoostStats, Stat, WrappedStats } from '../stats/types.ts'

/** Edge-case datasets used by the QA contact sheets and the overflow tests. */
export const edgeDatasetNames = [
  'heavy',
  'no-avatar',
  'null-name',
  'six-digit',
  'seven-digit',
  'partial-year',
  'no-copilot',
  'light',
  'zero',
  'unicode',
  'max-username',
  'unknown-repos',
  'boost',
  'boost-long',
  'boost-sparse',
  'boost-huge',
  'years-many',
  'years-few',
  'years-none',
  'copilot-local',
  'copilot-local-single',
  'copilot-local-huge',
] as const
export type EdgeDatasetName = (typeof edgeDatasetNames)[number]

const exact = (value: number): Stat<number> => ({ value, provenance: 'exact' })

function zeroed(base: WrappedStats): WrappedStats {
  const days = base.calendar.days.map((d) => ({ ...d, count: 0, level: 0 as const }))
  const none = { days: 0, start: null, end: null }
  const t = base.totals
  return {
    ...base,
    calendar: {
      ...base.calendar,
      days,
      total: 0,
      activeDays: 0,
      busiestDay: null,
      busiestMonth: null,
      busiestWeekday: null,
      busiestWeek: null,
      longestStreak: none,
      currentStreak: none,
      quietestStretch: { days: days.length, start: days[0]?.date ?? null, end: days.at(-1)?.date ?? null },
      byMonth: Array(12).fill(0),
      byWeekday: Array(7).fill(0),
      weekendShare: 0,
      holidayContributions: [],
    },
    totals: {
      ...t,
      contributions: exact(0),
      commits: exact(0),
      pullRequests: exact(0),
      pullRequestsMerged: exact(0),
      mergeRate: { value: null, provenance: 'exact' },
      issuesOpened: exact(0),
      issuesClosed: exact(0),
      reviews: exact(0),
      commentedThreads: exact(0),
      newRepos: exact(0),
      starsEarned: exact(0),
      starsGiven: exact(0),
    },
    yearOverYear: null,
    timing: { hourly: Array(24).fill(0), sampleSize: 0, peakHour: null, nightShare: 0, morningShare: 0, chronotype: 'unknown' },
    prs: { fastestMerge: null, longestLived: null, medianHoursToMerge: null, hottestThread: null, ossPullRequests: exact(0), ossRepos: exact(0) },
    languages: [],
    topRepos: [],
    commitText: { sampleSize: 0, topWords: [], topWord: null, emoji: [] },
    collaborators: [],
    copilot: {
      ...base.copilot,
      detected: false,
      codingAgentPrs: exact(0),
      codingAgentPrsMerged: exact(0),
      reviewedByCopilot: exact(0),
      coAuthoredCommits: { value: 0, provenance: 'detected' },
      topAgentRepos: [],
      premium: null,
      archetype: { id: 'none', title: 'Copilot is waiting for you', tagline: 'No Copilot activity spotted this year. Pull up a chair!' },
    },
  }
}

function big(base: WrappedStats, scale: number): WrappedStats {
  const t = base.totals
  const days = base.calendar.days.map((d) => ({ ...d, count: d.count * scale }))
  const busiest = days.reduce((a, d) => (d.count > a.count ? d : a), days[0] ?? { date: base.through, count: 0 })
  return {
    ...base,
    calendar: {
      ...base.calendar,
      days,
      total: Math.round(base.calendar.total * scale),
      busiestDay: { date: busiest.date, count: busiest.count },
      busiestMonth: base.calendar.busiestMonth && { ...base.calendar.busiestMonth, count: base.calendar.busiestMonth.count * scale },
      busiestWeek: base.calendar.busiestWeek && { ...base.calendar.busiestWeek, count: base.calendar.busiestWeek.count * scale },
      busiestWeekday: base.calendar.busiestWeekday && { ...base.calendar.busiestWeekday, count: base.calendar.busiestWeekday.count * scale },
      byMonth: base.calendar.byMonth.map((v) => v * scale),
      byWeekday: base.calendar.byWeekday.map((v) => v * scale),
    },
    totals: {
      ...t,
      contributions: exact(Math.round(t.contributions.value * scale)),
      commits: exact(Math.round(t.commits.value * scale)),
      pullRequests: exact(Math.round(t.pullRequests.value * scale)),
      pullRequestsMerged: exact(Math.round(t.pullRequestsMerged.value * scale)),
      issuesOpened: exact(Math.round(t.issuesOpened.value * scale)),
      issuesClosed: exact(Math.round(t.issuesClosed.value * scale)),
      reviews: exact(Math.round(t.reviews.value * scale)),
      commentedThreads: exact(Math.round(t.commentedThreads.value * scale)),
      newRepos: exact(Math.round(t.newRepos.value * scale)),
      starsEarned: exact(Math.round(t.starsEarned.value * scale)),
      starsGiven: exact(Math.round(t.starsGiven.value * scale)),
    },
    topRepos: base.topRepos.map((r) => ({ ...r, activity: Math.round(r.activity * scale), stars: Math.round(r.stars * scale) })),
    copilot: {
      ...base.copilot,
      codingAgentPrs: exact(Math.round(base.copilot.codingAgentPrs.value * scale)),
      codingAgentPrsMerged: exact(Math.round(base.copilot.codingAgentPrsMerged.value * scale)),
      reviewedByCopilot: exact(Math.round(base.copilot.reviewedByCopilot.value * scale)),
      coAuthoredCommits: { value: Math.round(base.copilot.coAuthoredCommits.value * scale), provenance: 'detected' },
    },
  }
}

function localDataset(name: 'copilot-local' | 'copilot-local-single' | 'copilot-local-huge'): WrappedStats {
  const base = sampleStats('heavy')
  const usage = exampleUsage(base.year, new Date(base.year + 1, 0, 1))
  if (name === 'copilot-local') return withLocalCopilot(base, usage)
  if (name === 'copilot-local-single') {
    const cli = usage.surfaces.find((s) => s.id === 'cli') ?? usage.surfaces[0]!
    return withLocalCopilot(base, buildUsage({ schema: COPILOT_USAGE_SCHEMA, year: usage.year, generatedAt: usage.generatedAt, surfaces: [cli], repos: null }))
  }
  const huge = structuredClone(usage)
  const long = 'claude-opus-4.6-1m-extended-thinking-preview-2026-08-31'
  for (const body of [huge, ...huge.surfaces]) {
    body.totals.turns *= 1000
    body.totals.sessions *= 1000
    body.totals.activeDays = 366
    body.totals.inputTokens *= 4000
    body.totals.modelCalls *= 1000
    const top = body.models[0]
    if (top) {
      top.name = long
      top.requests *= 1000
      top.tokens *= 4000
    }
  }
  return withLocalCopilot(base, huge)
}

export function edgeDataset(name: EdgeDatasetName): WrappedStats {
  if (name === 'copilot-local' || name === 'copilot-local-single' || name === 'copilot-local-huge') return localDataset(name)
  const base = sampleStats(name === 'light' ? 'light' : name === 'no-copilot' ? 'no-copilot' : name.startsWith('boost') ? 'boost' : 'heavy')
  switch (name) {
    case 'boost':
      return base
    case 'boost-long': {
      const login = 'a1b2c3d4-e5f6-g7h8-i9j0-k1l2m3n4o5p6z'
      return {
        ...base,
        username: login,
        profile: { ...base.profile, login, name: 'W'.repeat(39) },
        boost: {
          ...base.boost,
          biggestPr: {
            title: 'Refactor the entire monolithic build pipeline into composable, cache-friendly workspaces with incremental compilation and remote execution support',
            repo: 'organización-ñandú-日本語/an-unreasonably-long-repository-name-that-keeps-going-and-going',
            url: 'https://github.com/example/example/pull/1',
            additions: 1_234_567,
            deletions: 987_654,
            changedFiles: 12_345,
          },
        },
      }
    }
    case 'boost-huge':
      return {
        ...base,
        boost: {
          ...base.boost,
          privateContributions: 12_345_678,
          linesAdded: 98_765_432,
          linesDeleted: 87_654_321,
          reviewOutcomes: { approved: 1_234_567, changesRequested: 234_567, commented: 3_456_789 },
          discussions: { started: 123_456, answered: 2_345_678 },
          reactionsReceived: 9_876_543,
        },
      }
    case 'boost-sparse':
      return { ...base, boost: { privateContributions: 12, reviewOutcomes: { approved: 3 } as BoostStats['reviewOutcomes'], linesDeleted: 40 } }
    case 'years-many': {
      const first = base.year - 29
      return { ...base, yearHistory: Array.from({ length: 30 }, (_, i) => ({ year: first + i, total: i === 11 ? 90_000 : 1_200 + ((i * 7919) % 5000) * (i % 5 === 0 ? 0 : 1) })) }
    }
    case 'years-few':
      return { ...base, yearHistory: [{ year: base.year - 1, total: 0 }, { year: base.year, total: 1_234 }] }
    case 'years-none':
      return { ...base, yearHistory: null }
    case 'no-avatar':
      return { ...base, profile: { ...base.profile, avatarUrl: 'https://invalid.example/missing-avatar.png' } }
    case 'null-name':
      return { ...base, profile: { ...base.profile, name: null } }
    case 'six-digit':
      return big(base, 123456 / Math.max(1, base.totals.commits.value))
    case 'seven-digit':
      return big(base, 1234567 / Math.max(1, base.totals.commits.value))
    case 'partial-year':
      return { ...base, isPartialYear: true, through: `${base.year}-03-09` }
    case 'zero':
      return zeroed(base)
    case 'unicode': {
      const login = 'مرحبا-世界-🦀'
      return {
        ...base,
        username: login,
        profile: { ...base.profile, login, name: 'مرحبا بالعالم 世界の開発者 🧑‍💻🦄' },
        languages: base.languages.map((l, i) => (i === 0 ? { ...l, name: 'Objective-C++ / 日本語 / Ελληνικά' } : l)),
        topRepos: base.topRepos.map((r, i) =>
          i === 0
            ? { ...r, fullName: 'organización-ñandú-日本語/an-unreasonably-long-repository-name-that-keeps-going-and-going-for-ever-and-ever' }
            : i === 1
              ? { ...r, fullName: 'مرحبا/مستودع-طويل-جدا-للاختبار-العربي' }
              : i === 2
                ? { ...r, fullName: '🦀🦀🦀/🚀🚀🚀-rockets-🌈' }
                : r,
        ),
      }
    }
    case 'unknown-repos':
      // What the stats engine yields for repos the user does not own: no star count, no language.
      return { ...base, topRepos: base.topRepos.map((r) => ({ ...r, stars: 0, language: null })) }
    case 'max-username': {
      const login = 'a1b2c3d4-e5f6-g7h8-i9j0-k1l2m3n4o5p6'.slice(0, 38) + 'z'
      return { ...base, username: login, profile: { ...base.profile, login, name: 'W'.repeat(39) } }
    }
    default:
      return base
  }
}
