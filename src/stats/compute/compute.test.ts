import { describe, expect, it } from 'vitest'
import type { Counted } from '../../data/types.ts'
import { sampleStats } from '../sample.ts'
import { computeStats } from './index.ts'
import { computeCollaborators } from './collaborators.ts'
import { accountAgeYears, accountAnniversary } from './profile.ts'
import { computeYearOverYear } from './yearOverYear.ts'
import {
  FIXTURE_NOW,
  counted,
  makeCalendarDays,
  makeCollectedData,
  makeCommit,
  makeIssue,
  makePr,
  makeThread,
  makeZeroActivityData,
} from './fixtures.ts'

const compute = (data = makeCollectedData(), now = FIXTURE_NOW) => computeStats(data, { now })

describe('computeStats: shape and determinism', () => {
  it('matches the WrappedStats contract and is deterministic and JSON-safe', () => {
    const a = compute()
    const b = compute()
    expect(a).toEqual(b)
    expect(JSON.parse(JSON.stringify(a))).toEqual(a)
    // Demo stats were never fetched, so only live stats carry the optional fetch date.
    expect(Object.keys(a).sort()).toEqual([...Object.keys(sampleStats()), 'fetchedAt'].sort())
    expect(a.fetchedAt).toBe(makeCollectedData().fetchedAt)
    expect(a.schemaVersion).toBe(1)
    expect(a.generatedAt).toBe(FIXTURE_NOW.toISOString())
    expect(a.mode).toBe('public')
    expect(a.boost).toBeNull()
    expect(a.calendar.days).toHaveLength(365)
    expect(a.calendar.busiestDay).toEqual({ date: '2025-03-14', count: 42 })
    expect(a.timing.hourly).toHaveLength(24)
  })

  it('does not mutate its input', () => {
    const data = makeCollectedData()
    const before = JSON.stringify(data)
    compute(data)
    expect(JSON.stringify(data)).toBe(before)
  })
})

describe('computeStats: provenance mapping', () => {
  it('maps counted results to exact / sampled / unavailable', () => {
    const stats = compute(
      makeCollectedData({
        counts: {
          commits: counted(1000, { incomplete: true }),
          reviews: counted(0, { ok: false }),
          pullRequests: counted(20),
          pullRequestsMerged: counted(15),
        },
        starsGiven: { total: 0, ok: false, incomplete: false },
      }),
    )
    expect(stats.totals.commits).toMatchObject({ value: 1000, provenance: 'sampled', atLeast: true })
    expect(stats.totals.reviews).toMatchObject({ value: 0, provenance: 'unavailable' })
    expect(stats.totals.starsGiven).toMatchObject({ value: 0, provenance: 'unavailable' })
    expect(stats.totals.pullRequests).toMatchObject({ value: 20, provenance: 'exact' })
    expect(stats.totals.commentedThreads.provenance).toBe('exact')
    expect(stats.totals.commits.note).toMatch(/default-branch/)
  })

  it('does not infer ratios from a lower bound on total commits', () => {
    const stats = compute(makeZeroActivityData({
      counts: { commits: counted(10, { incomplete: true }), commentedThreads: counted(100) },
      copilot: { coAuthoredCommits: counted(3) },
    }))
    expect(stats.archetype.id).not.toBe('conversationalist')
    expect(stats.copilot.archetype.id).toBe('copilot-curious')
  })

  it('takes contributions from the calendar: exact for graphql, estimated for the search fallback', () => {
    const exact = compute()
    expect(exact.totals.contributions).toMatchObject({ value: exact.calendar.total, provenance: 'exact' })

    const fallback = compute(makeCollectedData({ calendar: { source: 'search-fallback' } }))
    expect(fallback.totals.contributions.provenance).toBe('estimated')
    expect(fallback.totals.contributions.note).toMatch(/lower bound/i)
    expect(fallback.notes.join(' ')).toMatch(/Daily activity is estimated from public GitHub search results/i)

    const missing = compute(makeCollectedData({ calendar: { days: [] } }))
    expect(missing.totals.contributions).toMatchObject({ value: 0, provenance: 'unavailable' })

    const profile = compute(makeCollectedData({ calendar: { source: 'profile' } }))
    expect(profile.totals.contributions).toMatchObject({ value: profile.calendar.total, provenance: 'exact' })
    expect(profile.totals.contributions.note).toMatch(/contribution graph of the GitHub profile/)
    expect(profile.notes.join(' ')).toMatch(/match the graph on the GitHub profile/)
  })

  it.each(['profile', 'graphql'] as const)('aligns history and year-over-year with the selected %s calendar', (source) => {
    const data = makeCollectedData({
      calendar: { source, days: [{ date: '2025-01-01', count: 42, level: 4 }], previousYearTotal: 100 },
      boost: { includesPrivate: false, exactCounts: { contributions: source === 'profile' ? 35 : 42 } },
      history: [{ year: 2024, total: 100 }, { year: 2025, total: 35 }],
    })
    const stats = compute(data)
    expect(stats.totals.contributions).toMatchObject({ value: 42, provenance: 'exact' })
    expect(stats.yearHistory).toEqual([{ year: 2024, total: 100 }, { year: 2025, total: 42 }])
    expect(stats.yearOverYear?.deltaPct).toBeCloseTo(-0.58)
    expect(data.history?.at(-1)?.total).toBe(35)
  })

  it('computes merge rate as merged / opened, null without PRs, unavailable when a count failed', () => {
    const rate = compute(makeCollectedData({ counts: { pullRequests: counted(10), pullRequestsMerged: counted(8) } }))
    expect(rate.totals.mergeRate.value).toBeCloseTo(0.8)
    expect(rate.totals.mergeRate.provenance).toBe('exact')

    const none = compute(makeCollectedData({ counts: { pullRequests: counted(0), pullRequestsMerged: counted(0) } }))
    expect(none.totals.mergeRate.value).toBeNull()

    const failed = compute(makeCollectedData({ counts: { pullRequests: counted(0, { ok: false }) } }))
    expect(failed.totals.mergeRate).toMatchObject({ value: null, provenance: 'unavailable' })
  })

  it('always labels text-detected Copilot trailer commits as detected', () => {
    const stats = compute(makeCollectedData({ copilot: { coAuthoredCommits: counted(7) } }))
    expect(stats.copilot.coAuthoredCommits).toMatchObject({ value: 7, provenance: 'detected' })
    expect(stats.notes.join(' ')).toMatch(/detected from commit message text/i)
  })

  it('separates original repos, forks, and collaborations without including stars given', () => {
    const data = makeCollectedData()
    const original = { ...data.repos[0], stars: 100 }
    const fork = { ...data.repos[1], stars: 150, fork: true }
    const { totals } = compute(makeCollectedData({
      profile: { publicRepos: 2 },
      repos: [original, fork, { ...original, fullName: original.fullName.toUpperCase() }],
      collaboratorStars: counted(8137),
    }))
    expect(totals.starsEarned).toMatchObject({ value: 100, provenance: 'exact' })
    expect(totals.starsOnForks?.value).toBe(150)
    expect(totals.starsOnCollaborations?.value).toBe(8137)
    expect(totals.starsAcrossRepos).toMatchObject({ value: 8387, provenance: 'exact' })
  })

  it('does not present a partial or missing star category as a complete total', () => {
    const partial = compute(makeCollectedData({ profile: { publicRepos: 40 } })).totals
    expect(partial.starsEarned).toMatchObject({ value: 228, provenance: 'sampled', atLeast: true })
    expect(partial.starsAcrossRepos).toMatchObject({ value: 740, atLeast: true })
    const missing = compute(makeCollectedData({ collaboratorStars: counted(0, { ok: false }) })).totals
    expect(missing.starsEarned.value).toBe(228)
    expect(missing.starsOnCollaborations?.provenance).toBe('unavailable')
    expect(missing.starsAcrossRepos?.provenance).toBe('unavailable')
    expect(compute(makeZeroActivityData()).totals.starsAcrossRepos).toMatchObject({ value: 0, provenance: 'exact' })
  })
})

describe('computeStats: partial year, anniversary, and year-over-year', () => {
  const now = new Date('2025-06-15T09:30:00.000Z')
  const partialData = (createdAt = '2011-01-25T18:44:36Z') =>
    makeCollectedData({
      through: '2025-06-15',
      profile: { createdAt },
      calendar: { days: makeCalendarDays(2025, '2025-06-15', () => 2), previousYearTotal: 500 },
    })

  it('flags the current year as partial and explains it in the notes', () => {
    const stats = compute(partialData(), now)
    expect(stats.isPartialYear).toBe(true)
    expect(stats.through).toBe('2025-06-15')
    expect(stats.calendar.days).toHaveLength(166)
    expect(stats.notes.join(' ')).toContain('through June 15')
    expect(stats.notes.join(' ')).toMatch(/Year-over-year compares 2025 so far with all of 2024/)
    expect(compute(makeCollectedData(), FIXTURE_NOW).isPartialYear).toBe(false)
  })

  it('reports the anniversary only when it falls inside the covered range', () => {
    expect(compute(partialData('2011-01-25T18:44:36Z'), now).profile.anniversary).toEqual({ date: '2025-01-25', years: 14 })
    expect(compute(partialData('2011-09-10T00:00:00Z'), now).profile.anniversary).toBeNull()
    expect(compute(partialData('2025-03-02T00:00:00Z'), now).profile.anniversary).toBeNull()
  })

  it('measures account age as of `through`', () => {
    expect(accountAgeYears('2011-09-10T00:00:00Z', '2025-06-15')).toBe(13)
    expect(accountAgeYears('2011-06-15T23:00:00Z', '2025-06-15')).toBe(14)
    expect(accountAgeYears('2030-01-01T00:00:00Z', '2025-06-15')).toBe(0)
    expect(accountAnniversary('2012-02-29T00:00:00Z', 2025, '2025-12-31')).toEqual({ date: '2025-02-28', years: 13 })
    expect(accountAnniversary('2012-02-29T00:00:00Z', 2024, '2024-12-31')).toEqual({ date: '2024-02-29', years: 12 })
  })

  it('computes year-over-year from the previous full-year total', () => {
    expect(computeYearOverYear(2025, 600, 500)).toEqual({ previousYear: 2024, previousTotal: 500, deltaPct: 0.2 })
    expect(computeYearOverYear(2025, 400, 500)?.deltaPct).toBeCloseTo(-0.2)
    expect(computeYearOverYear(2025, 10, 0)).toEqual({ previousYear: 2024, previousTotal: 0, deltaPct: null })
    expect(computeYearOverYear(2025, 10, null)).toBeNull()
    expect(compute(makeCollectedData({ calendar: { previousYearTotal: null } })).yearOverYear).toBeNull()
  })
})

describe('computeStats: zero-activity user', () => {
  it('produces a complete, friendly result without throwing', () => {
    const stats = compute(makeZeroActivityData())
    expect(stats.totals.contributions).toMatchObject({ value: 0, provenance: 'exact' })
    expect(stats.totals.commits.value).toBe(0)
    expect(stats.totals.mergeRate.value).toBeNull()
    expect(stats.calendar.busiestDay).toBeNull()
    expect(stats.calendar.longestStreak.days).toBe(0)
    expect(stats.timing).toMatchObject({ sampleSize: 0, chronotype: 'unknown', peakHour: null })
    expect(stats.topRepos).toEqual([])
    expect(stats.languages).toEqual([])
    expect(stats.collaborators).toEqual([])
    expect(stats.commitText.topWord).toBeNull()
    expect(stats.prs.fastestMerge).toBeNull()
    expect(stats.copilot.detected).toBe(false)
    expect(stats.copilot.archetype.id).toBe('none')
    expect(stats.archetype.id).toBe('steady-builder')
    expect(stats.archetype.title).toBe('The Quiet Builder')
    expect(stats.archetype.evidence.length).toBeGreaterThanOrEqual(2)
    expect(stats.yearOverYear).toEqual({ previousYear: 2024, previousTotal: 0, deltaPct: null })
  })
})

describe('computeStats: Boost', () => {
  it('uses larger exact counts as lower bounds and maps boost-only stats', () => {
    const stats = compute(
      makeCollectedData({
        boost: {
          exactCounts: { contributions: 6000, commits: 5000, issues: 20, reviews: 50 },
          privateContributions: 900,
          linesAdded: 12_000,
          linesDeleted: 3000,
          biggestPr: { title: 'Big', repo: 'octocat/hello-world', url: 'https://x', additions: 9, deletions: 1, changedFiles: 4 },
          reactionsReceived: 31,
          copilotPremium: {
            totalRequests: 300,
            byModel: [
              { model: 'gpt-4.1', requests: 100 },
              { model: 'claude-sonnet-4', requests: 200 },
            ],
          },
        },
      }),
    )
    expect(stats.mode).toBe('boost')
    expect(stats.totals.contributions).toMatchObject({ value: 6000, provenance: 'exact' })
    expect(stats.totals.commits).toMatchObject({ value: 5000, provenance: 'exact', atLeast: true })
    expect(stats.totals.issuesOpened).toMatchObject({ value: 20, provenance: 'exact', atLeast: true })
    expect(stats.totals.reviews).toMatchObject({ value: 50, provenance: 'exact', atLeast: true })
    expect(stats.notes.join(' ')).toMatch(/Commits, issues opened, and reviews show the larger/)
    expect(stats.boost).toMatchObject({ privateContributions: 900, linesAdded: 12_000, linesDeleted: 3000, reactionsReceived: 31 })
    expect(stats.boost?.biggestPr?.title).toBe('Big')
    expect(stats.boost).not.toHaveProperty('discussions')
    expect(stats.copilot.premium).toEqual({
      totalRequests: 300,
      favoriteModel: 'claude-sonnet-4',
      byModel: [
        { model: 'claude-sonnet-4', requests: 200 },
        { model: 'gpt-4.1', requests: 100 },
      ],
    })
    expect(stats.copilot.detected).toBe(true)
    expect(stats.notes.join(' ')).not.toMatch(/only sees commits/)
  })

  it('is public mode without a token', () => {
    expect(compute().copilot.premium).toBeNull()
    expect(compute().boost).toBeNull()
  })

  it('treats a Boost run that produced nothing as a public result', () => {
    const baseline = compute()
    for (const boost of [{}, { copilotPremium: null }]) {
      const stats = compute(makeCollectedData({ boost }))
      expect(stats.mode).toBe('public')
      expect(stats.boost).toBeNull()
      expect(stats).toEqual(baseline)
    }
  })

  it('explains missing premium data when Boost did produce other data', () => {
    const stats = compute(makeCollectedData({ boost: { privateContributions: 12, copilotPremium: null } }))
    expect(stats.mode).toBe('boost')
    expect(stats.boost).toEqual({ privateContributions: 12 })
    expect(stats.copilot.premium).toBeNull()
    expect(stats.notes.join(' ')).toMatch(/premium request usage isn't available/i)
  })

  it('uses the exact GraphQL calendar for the busiest day, streaks, and the year-over-year delta', () => {
    const publicDays = makeCalendarDays(2025, '2025-12-31', (date) => (date === '2025-03-14' ? 42 : 3))
    const exactDays = makeCalendarDays(2025, '2025-12-31', (date) => (date === '2025-07-09' ? 77 : date >= '2025-02-01' && date <= '2025-02-10' ? 0 : 2))
    const exactTotal = exactDays.reduce((sum, day) => sum + day.count, 0)

    const stats = compute(
      makeCollectedData({
        calendar: { days: exactDays, source: 'graphql', previousYearTotal: 1000 },
        boost: { privateContributions: 8, exactCounts: { contributions: exactTotal } },
      }),
    )
    expect(stats.calendar.source).toBe('graphql')
    expect(stats.calendar.busiestDay).toEqual({ date: '2025-07-09', count: 77 })
    expect(stats.calendar.longestStreak).toEqual({ days: 324, start: '2025-02-11', end: '2025-12-31' })
    expect(stats.calendar.quietestStretch).toEqual({ days: 10, start: '2025-02-01', end: '2025-02-10' })
    expect(stats.totals.contributions).toMatchObject({ value: exactTotal, provenance: 'exact' })
    expect(stats.yearOverYear).toMatchObject({ previousYear: 2024, previousTotal: 1000 })

    const pub = compute(makeCollectedData({ calendar: { days: publicDays } }))
    expect(pub.calendar.busiestDay).toEqual({ date: '2025-03-14', count: 42 })
    expect(pub.calendar.source).toBe('graphql')
  })

  it('maps review outcomes, discussions, and a private biggest PR without inventing fields', () => {
    const stats = compute(
      makeCollectedData({
        boost: {
          reviewOutcomes: { approved: 40, changesRequested: 6, commented: 12 },
          discussions: { started: 5, answered: 9 },
          biggestPr: { title: 'Rework', repo: 'octocat/private-notes', url: 'https://example.test/pr/1', additions: 800, deletions: 120, changedFiles: 31, isPrivate: true },
        },
      }),
    )
    expect(stats.mode).toBe('boost')
    expect(stats.boost?.reviewOutcomes).toEqual({ approved: 40, changesRequested: 6, commented: 12 })
    expect(stats.boost?.discussions).toEqual({ started: 5, answered: 9 })
    expect(stats.boost?.biggestPr).toMatchObject({ title: 'A pull request in a private repository', repo: '', url: '', additions: 800, deletions: 120, changedFiles: 31, isPrivate: true })
    expect(stats.boost).not.toHaveProperty('linesAdded')
    expect(stats.boost).not.toHaveProperty('reactionsReceived')
  })

  it('does not let a missing exact count override the search-based total', () => {
    const baseline = compute()
    const stats = compute(makeCollectedData({ boost: { privateContributions: 3, exactCounts: { commits: 99_999 } } }))
    expect(stats.totals.commits).toMatchObject({ value: 99_999, provenance: 'exact', atLeast: true })
    expect(stats.totals.pullRequests).toEqual(baseline.totals.pullRequests)
    expect(stats.totals.reviews).toEqual(baseline.totals.reviews)
    expect(stats.notes.join(' ')).not.toMatch(/only sees commits/)
  })

  it('never lets private stats lower a count, and keeps merged pull requests a subset of opened ones', () => {
    // A sign-in that can only read public repositories: GitHub's contribution counts are lower than search.
    const stats = compute(
      makeCollectedData({
        counts: { commits: counted(904), pullRequests: counted(384), pullRequestsMerged: counted(304) },
        boost: { includesPrivate: true, privateContributions: 8000, exactCounts: { commits: 362, issues: 1, reviews: 2 } },
      }),
    )
    expect(stats.totals.commits).toMatchObject({ value: 904, provenance: 'exact', atLeast: true })
    expect(stats.totals.pullRequests).toMatchObject({ value: 384, provenance: 'exact' })
    expect(stats.totals.pullRequests.atLeast).toBeUndefined()
    expect(stats.totals.mergeRate.value).toBeCloseTo(304 / 384)
  })

  it.each([0, 126])('hides an incomplete opened count of %i that conflicts with 304 merged PRs', (opened) => {
    const stats = compute(
      makeCollectedData({ counts: { pullRequests: counted(opened, { incomplete: true }), pullRequestsMerged: counted(304) } }),
    )
    expect(stats.totals.pullRequests.provenance).toBe('unavailable')
    expect(stats.totals.pullRequestsMerged).toMatchObject({ value: 304, provenance: 'exact' })
    expect(stats.totals.mergeRate).toMatchObject({ value: null, provenance: 'unavailable' })
    expect(stats.notes.join(' ')).toMatch(/more merged pull requests than opened/)
    expect(stats.archetype.evidence.join(' ')).not.toMatch(/opened 0/)
  })

  it.each([true, false])('omits a conflicting merged count when the opened search is complete (merged incomplete: %s)', (incomplete) => {
    const { totals } = compute(
      makeCollectedData({ counts: { pullRequests: counted(126), pullRequestsMerged: counted(304, { incomplete }) } }),
    )
    expect(totals.pullRequests).toMatchObject({ value: 126, provenance: 'exact' })
    expect(totals.pullRequestsMerged.provenance).toBe('unavailable')
    expect(totals.mergeRate).toMatchObject({ value: null, provenance: 'unavailable' })
    expect(totals.mergeRate.note).toMatch(/more merged pull requests than opened/)
  })

  it('adds a caveat for every figure Boost could only partly read', () => {
    const stats = compute(
      makeCollectedData({
        boost: {
          linesAdded: 10,
          linesDeleted: 4,
          partial: { pullRequests: { of: 300, total: 480 }, privateContributions: { of: 55, total: 55 } },
        },
      }),
    )
    const notes = stats.notes.join('\n')
    expect(notes).toMatch(/Boost read 300 of 480 pull requests/)
    expect(notes).toMatch(/private contributions may be incomplete/)
  })
})

describe('computeStats: estimated and skipped counts', () => {
  const estimate = { matches: 6604, checked: 300, distinct: 140, by: 'skip' as const }
  const projected = (total: number): Counted => ({ total, ok: true, incomplete: true, estimate })

  it('shows a projected commit count as an estimate, not a "+" lower bound', () => {
    const stats = compute(makeCollectedData({ counts: { commits: projected(3100) } }))
    expect(stats.totals.commits).toMatchObject({ value: 3100, provenance: 'estimated' })
    expect(stats.totals.commits.atLeast).toBeUndefined()
    expect(stats.totals.commits.note).toContain('Estimated from 6,604 search matches')
    expect(stats.totals.commits.note).toContain('47% of the 300 checked')
    expect(stats.notes.join('\n')).toMatch(/estimated from the first pages/)
    expect(stats.notes.join('\n')).not.toMatch(/the \+ means/)
  })

  it('flags a search-fallback calendar built from only part of the dated activity', () => {
    const data = makeCollectedData({ calendar: { source: 'search-fallback' } })
    const allRead = { ...data, counts: { ...data.counts, issuesOpened: { total: data.samples.issues.length, ok: true, incomplete: false } } }
    expect(compute(allRead).calendar.partial).toBeUndefined()
    // The fixture opened 14 issues and holds two of them.
    expect(compute(data).calendar.partial).toBe(true)
    const estimated = { ...allRead, counts: { ...allRead.counts, commits: projected(3100) } }
    expect(compute(estimated).calendar.partial).toBe(true)
    expect(compute({ ...estimated, calendar: { ...estimated.calendar, source: 'profile' } }).calendar.partial).toBeUndefined()
  })

  it('keeps a larger GitHub contribution count as a lower bound over the estimate', () => {
    const base = { includesPrivate: true, privateContributions: 0 }
    const smaller = compute(makeCollectedData({ counts: { commits: projected(3100) }, boost: { ...base, exactCounts: { commits: 2000 } } }))
    expect(smaller.totals.commits).toMatchObject({ value: 3100, provenance: 'estimated' })
    expect(smaller.totals.commits.atLeast).toBeUndefined()
    const larger = compute(makeCollectedData({ counts: { commits: projected(3100) }, boost: { ...base, exactCounts: { commits: 4800 } } }))
    expect(larger.totals.commits).toMatchObject({ value: 4800, provenance: 'exact', atLeast: true })
  })

  it('estimates Copilot co-authored commits without a "+", and says so', () => {
    const stats = compute(makeCollectedData({ copilot: { coAuthoredCommits: projected(1200) } }))
    expect(stats.copilot.coAuthoredCommits).toMatchObject({ value: 1200, provenance: 'estimated' })
    expect(stats.copilot.coAuthoredCommits.atLeast).toBeUndefined()
    expect(stats.notes.join('\n')).toMatch(/Copilot co-authored commits are detected .* estimated/)
  })

  it('marks a quick comparison and leaves skipped figures out without calling them failures', () => {
    const skipped = { total: 0, ok: false, incomplete: false, skipped: true as const }
    const stats = compute(makeCollectedData({
      quick: true,
      counts: { commits: projected(3100), issuesClosed: skipped, ossPullRequests: skipped },
      collaboratorStars: skipped,
      copilot: { coAuthoredCommits: skipped },
    }))
    expect(stats.quick).toBe(true)
    expect(stats.totals.starsOnCollaborations).toMatchObject({ provenance: 'unavailable', note: 'Not collected for a quick comparison' })
    expect(stats.totals.issuesClosed).toMatchObject({ provenance: 'unavailable', note: 'Not collected for a quick comparison' })
    expect(stats.copilot.coAuthoredCommits).toMatchObject({ provenance: 'unavailable', note: 'Not collected for a quick comparison' })
    const joined = stats.notes.join('\n')
    expect(joined).toMatch(/quick collection that reads only what it shows, so closed issues, open-source pull requests, stars on collaborations, and Copilot co-authored commits are left out/)
    expect(joined).not.toMatch(/Couldn't load/)
    expect(joined).not.toMatch(/Not collected for a quick comparison/)
    expect(joined).not.toMatch(/estimated from the first pages of GitHub search results instead/)
    expect(compute().quick).toBeUndefined()
  })
})

describe('computeStats: notes', () => {
  it('surfaces unavailable and sampled stats, sampling, and collector warnings without duplicates', () => {
    const stats = compute(
      makeCollectedData({
        counts: { reviews: counted(0, { ok: false }), commits: counted(1000, { incomplete: true }) },
        warnings: ['search rate limited for reviews', 'Search rate limited for reviews'],
      }),
    )
    const joined = stats.notes.join('\n')
    expect(joined).toMatch(/Couldn't load reviews/)
    expect(joined).toMatch(/commits may be higher than shown/)
    expect(joined).toContain('sample of 120 of your 1,000+ commits')
    expect(joined).not.toContain('show the larger')
    expect(stats.notes.filter((n) => /rate limited for reviews/i.test(n))).toHaveLength(1)
    expect(new Set(stats.notes).size).toBe(stats.notes.length)
  })
})

describe('computeStats: PRs, repos, languages, and people', () => {
  it('finds the fastest merge, longest-lived PR, median merge time, and hottest thread', () => {
    const stats = compute(
      makeCollectedData({
        samples: {
          pullRequests: [
            makePr({ number: 1, createdAt: '2025-03-10T10:00:00Z', mergedAt: '2025-03-10T10:12:00Z', closedAt: '2025-03-10T10:12:00Z' }),
            makePr({ number: 2, createdAt: '2025-03-01T00:00:00Z', mergedAt: '2025-03-04T00:00:00Z', closedAt: '2025-03-04T00:00:00Z', comments: 9 }),
            makePr({ number: 3, createdAt: '2025-12-01T00:00:00Z', mergedAt: null, closedAt: null, state: 'open', repo: 'vercel/next.js' }),
            makePr({ number: 4, createdAt: '2025-05-01T00:00:00Z', mergedAt: null, closedAt: '2025-05-02T00:00:00Z', state: 'closed' }),
          ],
          issues: [makeIssue({ number: 10, comments: 2 })],
          commentedThreads: [makeThread({ number: 50, title: 'The big one', comments: 31, kind: 'issue' })],
          reviewedThreads: [],
        },
        counts: { pullRequests: counted(4), pullRequestsMerged: counted(2) },
      }),
    )
    expect(stats.prs.fastestMerge).toMatchObject({ number: 1, hours: 0.2 })
    expect(stats.prs.longestLived?.number).toBe(3)
    expect(stats.prs.longestLived?.hours).toBeCloseTo(744, 2)
    expect(stats.prs.medianHoursToMerge).toBeCloseTo(36.1, 5)
    expect(stats.prs.hottestThread).toMatchObject({ number: 50, comments: 31, kind: 'issue' })
  })

  it('counts open-source work as PRs to repos the user does not own', () => {
    const stats = compute(makeCollectedData({ counts: { ossPullRequests: counted(0, { ok: false }) } }))
    expect(stats.prs.ossPullRequests.provenance).toBe('sampled')
    expect(stats.prs.ossRepos.value).toBe(2)

    const exact = compute(makeCollectedData({ counts: { ossPullRequests: counted(12) } }))
    expect(exact.prs.ossPullRequests).toMatchObject({ value: 12, provenance: 'exact' })
  })

  it('ranks top repos by activity and joins stars and language from the repo list', () => {
    const stats = compute(
      makeCollectedData({
        samples: {
          commits: [
            ...Array.from({ length: 5 }, (_, i) => makeCommit({ sha: `h${i}`, repo: 'octocat/hello-world' })),
            ...Array.from({ length: 3 }, (_, i) => makeCommit({ sha: `g${i}`, repo: 'octocat/game-engine' })),
          ],
          pullRequests: [makePr({ number: 1, repo: 'vercel/next.js' }), makePr({ number: 2, repo: 'vercel/next.js' })],
          issues: [],
          commentedThreads: [],
          reviewedThreads: [],
        },
      }),
    )
    expect(stats.topRepos.map((r) => [r.fullName, r.activity, r.isOwn])).toEqual([
      ['octocat/hello-world', 5, true],
      ['octocat/game-engine', 3, true],
      ['vercel/next.js', 2, false],
    ])
    expect(stats.topRepos[0]).toMatchObject({ stars: 128, language: 'TypeScript' })
    expect(stats.languages.map((l) => l.name)).toEqual(['TypeScript', 'Rust'])
    expect(stats.languages.reduce((sum, l) => sum + l.share, 0)).toBeCloseTo(1)
    expect(stats.languages[0]?.share).toBeCloseTo(5 / 8)
    expect(stats.languages[0]?.color).toMatch(/^#[0-9a-f]{6}$/i)
  })

  it('falls back to own repos for languages when there is no activity and folds extras into Other', () => {
    const stats = compute(
      makeCollectedData({
        samples: { commits: [], pullRequests: [], issues: [], commentedThreads: [], reviewedThreads: [] },
      }),
    )
    expect(stats.languages.length).toBeGreaterThan(0)
    expect(stats.languages.reduce((sum, l) => sum + l.share, 0)).toBeCloseTo(1)
  })

  it('ranks collaborators, excluding yourself and bots', () => {
    const t = (author: string, number: number) => makeThread({ author, number })
    const people = computeCollaborators(
      'Octocat',
      [t('alice', 1), t('alice', 2), t('octocat', 3), t('dependabot[bot]', 4)],
      [t('bob', 5), t('alice', 6), t('bob', 7), t('github-actions[bot]', 8), t('carol', 9)],
    )
    expect(people.map((p) => [p.login, p.interactions])).toEqual([
      ['alice', 3],
      ['bob', 2],
      ['carol', 1],
    ])
  })

  it('excludes bot accounts GraphQL reports without the [bot] suffix', () => {
    const people = computeCollaborators(
      'octocat',
      [makeThread({ author: 'copilot-swe-agent', number: 1 }), makeThread({ author: 'Copilot', number: 2 })],
      [makeThread({ author: 'some-app', number: 3, authorIsBot: true }), makeThread({ author: 'alice', number: 4 })],
    )
    expect(people.map((p) => p.login)).toEqual(['alice'])
  })
})
