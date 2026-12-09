import { describe, expect, it } from 'vitest'
import { computeRepoStats, CONTRIBUTOR_STATS_CAP, hasCopilot, withoutBotContributors } from './compute.ts'
import { demoRepoRaw, demoRepoStats } from './demo.ts'
import { archetypes, pickPersonality, type PersonalityInput } from './personality.ts'
import type { RawContributorStats, RawCopilot, RepoRaw } from './types.ts'

const NOW = new Date('2026-02-10T12:00:00Z')
const sunday = (iso: string): number => Date.parse(`${iso}T00:00:00Z`) / 1000

function blank(overrides: Partial<RepoRaw> = {}): RepoRaw {
  return {
    repo: {
      owner: 'acme',
      name: 'widgets',
      description: 'Widgets for everyone',
      avatarUrl: null,
      stars: 120,
      forks: 12,
      language: 'Go',
      license: 'MIT',
      createdAt: '2019-05-04T10:00:00Z',
      archived: false,
      isFork: false,
      isEmpty: false,
    },
    year: 2024,
    through: '2024-12-31',
    collectedAt: '2025-01-02T00:00:00.000Z',
    commits: null,
    prsOpened: null,
    prsMerged: null,
    prsClosedUnmerged: null,
    issuesOpened: null,
    issuesClosed: null,
    mergedSample: null,
    closedIssueSample: null,
    commitActivity: null,
    contributorStats: null,
    contributorList: null,
    contributorSample: null,
    punchCard: null,
    languages: null,
    releases: null,
    releasesTruncated: false,
    stars: null,
    forksGained: null,
    warnings: [],
    budget: { requests: 0, rateLimitedUntil: null, authenticated: false },
    ...overrides,
  }
}

function person(login: string, weeks: [string, number][], isBot = false): RawContributorStats {
  return { login, avatarUrl: null, isBot, weeks: weeks.map(([iso, c]) => ({ w: sunday(iso), c })) }
}

describe('computeRepoStats with daily data (the demo fixture)', () => {
  const raw = demoRepoRaw(2024, NOW)
  const stats = computeRepoStats(raw)

  it('is deterministic and JSON-safe', () => {
    expect(computeRepoStats(raw)).toEqual(stats)
    expect(JSON.parse(JSON.stringify(stats))).toEqual(stats)
    expect(demoRepoStats(2024, NOW)).toEqual(stats)
  })

  it('includes both boundary weeks when daily data can clip them to the selected year', () => {
    const weeks = stats.activity.weekly
    expect(weeks.provenance).toBe('exact')
    expect(weeks.value).toHaveLength(53)
    expect(weeks.value[0]!.start).toBe('2023-12-31')
    expect(weeks.value.at(-1)!.start).toBe('2024-12-29')
    expect(new Set(weeks.value.map((w) => w.start)).size).toBe(53)
    expect(weeks.value.reduce((total, w) => total + w.commits, 0)).toBe(stats.totals.commits.value)
  })

  it('keeps months, weekdays and the commit total consistent with the days', () => {
    const { months, weekdays, busiestDay, busiestMonth, busiestWeekday, activeWeeks } = stats.activity
    expect(months.provenance).toBe('exact')
    const total = months.value.reduce((a, b) => a + b, 0)
    expect(stats.totals.commits).toMatchObject({ provenance: 'exact', value: total })
    expect(weekdays.value!.reduce((a, b) => a + b, 0)).toBe(total)
    expect(busiestDay.value!.date.startsWith('2024-')).toBe(true)
    expect(busiestMonth.value!.commits).toBe(Math.max(...months.value))
    expect(busiestWeekday.value!.commits).toBe(Math.max(...weekdays.value!))
    expect(busiestWeekday.value!.share).toBeGreaterThan(0)
    expect(busiestWeekday.value!.share).toBeLessThanOrEqual(1)
    expect(activeWeeks.value).toBeGreaterThan(30)
    expect(stats.activity.streak.value?.unit).toBe('day')
  })

  it('marks the punch card as an all-time estimate, not an exact figure', () => {
    expect(stats.activity.hours.provenance).toBe('estimated')
    expect(stats.activity.busiestHour.value!.hour).toBeGreaterThanOrEqual(0)
    expect(stats.activity.busiestHour.value!.hour).toBeLessThan(24)
    expect(stats.notes.some((note) => /long-term/i.test(note))).toBe(true)
  })

  it('builds a thank-you wall of humans plus one GitHub Copilot entry, newest-to-the-project flagged, other bots counted but left off', () => {
    const { contributors, scope, bots } = stats.people
    expect(scope).toBe('year')
    expect(bots).toBe(1)
    expect(contributors.value.some((c) => c.login.endsWith('[bot]'))).toBe(false)
    const commits = contributors.value.map((c) => c.commits)
    expect(commits).toEqual([...commits].sort((a, b) => b - a))
    const firstTime = contributors.value.filter((c) => c.firstTime)
    expect(stats.totals.newContributors.value).toBe(firstTime.length)
    expect(firstTime.length).toBeGreaterThan(0)
    expect(stats.totals.contributors.value).toBe(contributors.value.length)
    const copilot = contributors.value.filter((c) => c.kind === 'copilot')
    expect(copilot).toHaveLength(1)
    expect(copilot[0]).toMatchObject({ login: 'Copilot', avatarUrl: null, url: 'https://github.com/features/copilot', firstTime: true })
    expect(contributors.value.filter((c) => c.kind !== 'copilot').every((c) => c.url === `https://github.com/${c.login}`)).toBe(true)
  })

  it('scores the personality on people, not on Copilot’s wall entry', () => {
    expect(stats.personality.id).toBe('welcoming-garden')
    const withoutCopilot = computeRepoStats({ ...raw, copilot: null })
    expect(withoutCopilot.personality.id).toBe(stats.personality.id)
  })

  it('reports the merge speed from the sample and says it is a sample of a larger total', () => {
    expect(stats.speed.medianMergeHours.provenance).toBe('sampled')
    expect(stats.speed.medianMergeHours.value).toBeGreaterThan(0)
    expect(stats.speed.medianMergeHours.note).toMatch(/sample of 100 of 214/)
    expect(stats.speed.mergedWithinDay.value).toBeGreaterThanOrEqual(0)
    expect(stats.speed.mergedWithinDay.value).toBeLessThanOrEqual(1)
    expect(stats.speed.medianFirstResponseHours.provenance).toBe('unavailable')
  })

  it('lists the year’s releases oldest first and counts them', () => {
    const { releases } = stats
    expect(releases.provenance).toBe('exact')
    expect(stats.totals.releases.value).toBe(releases.value.length)
    const dates = releases.value.map((r) => r.date)
    expect(dates).toEqual([...dates].sort())
    expect(dates.every((d) => d.startsWith('2024-'))).toBe(true)
  })

  it('folds a long tail of languages into "Other" and keeps shares summing to one', () => {
    const many = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`Lang${i}`, 1000 - i * 10]))
    const folded = computeRepoStats({ ...raw, languages: many }).languages.value
    expect(folded).toHaveLength(8)
    expect(folded.at(-1)!.name).toBe('Other')
    expect(folded.reduce((a, l) => a + l.share, 0)).toBeCloseTo(1, 6)
  })

  it('treats the demo as a demo', () => {
    expect(stats.demo).toBe(true)
    expect(stats.repo.fullName).toBe('octocat/Hello-World')
    expect(stats.isPartialYear).toBe(false)
  })
})

describe('hiding bots and agents from contributors', () => {
  it('removes only credited automation and its newcomers, without changing the original report or project activity', () => {
    const original = computeRepoStats(blank({
      contributorStats: [
        person('human-agent', [['2024-03-03', 4]]), person('robotics-fan', [['2023-03-05', 1], ['2024-03-03', 3]]),
        person('CURSORAGENT', [['2024-03-03', 9]]), person('release-bot', [['2024-03-03', 8]]),
        person('Copilot', [['2024-03-03', 7]]), person('github-actions[bot]', [['2024-03-03', 6]], true),
      ],
    }))
    const visible = withoutBotContributors(original)
    expect(visible.people.contributors.value.map((p) => p.login)).toEqual(['human-agent', 'robotics-fan'])
    expect(visible.people.bots).toBe(4)
    expect(visible.totals.contributors).toMatchObject({ value: 2, provenance: 'exact' })
    expect(visible.totals.newContributors.value).toBe(1)
    expect(visible.totals.commits).toBe(original.totals.commits)
    expect(visible.copilot).toBe(original.copilot)
    expect(original.totals.contributors.value).toBe(5)
    expect(original.people.contributors.value).toHaveLength(5)
    expect(original.people.bots).toBe(1)
    expect(original.people.botsHidden).toBeUndefined()
  })

  it('preserves the distinction between identified, lower-bound, all-time and exact-zero totals', () => {
    const bot = { login: 'copilot-swe-agent[bot]', isBot: true, avatarUrl: null, contributions: 5 }
    const human = { ...bot, login: 'tay', isBot: false }
    const sample = { contributors: [bot, human], commits: 6, complete: false, unidentified: 0 }
    const partial = withoutBotContributors(computeRepoStats(blank({ contributorSample: sample })))
    expect(partial.totals.contributors).toMatchObject({ value: 1, atLeast: true, note: expect.stringContaining('capped') })
    expect(partial.totals.newContributors.provenance).toBe('unavailable')
    const onlyBot = withoutBotContributors(computeRepoStats(blank({ contributorSample: { ...sample, contributors: [bot] } })))
    expect(onlyBot.totals.contributors.provenance).toBe('unavailable')
    const lifetime = withoutBotContributors(computeRepoStats(blank({ contributorList: [bot, human] })))
    expect(lifetime.people.contributors.value.map((p) => p.login)).toEqual(['tay'])
    expect(lifetime.people.scope).toBe('all-time')
    expect(lifetime.totals.contributors.provenance).toBe('unavailable')
    const complete = withoutBotContributors(computeRepoStats(blank({ contributorStats: [person('Copilot', [['2024-03-03', 60]])] })))
    expect(complete.totals.contributors).toMatchObject({ value: 0, provenance: 'exact' })
    expect(complete.personality.copy).not.toContain('from just 0 people')
  })
})

describe('computeRepoStats with limited data', () => {
  it('keeps commits outside the selected dates out of partial-week totals', () => {
    const stats = computeRepoStats(blank({
      year: 2026,
      through: '2026-01-02',
      commitActivity: [{ week: sunday('2025-12-28'), total: 604, days: [99, 0, 0, 0, 2, 3, 500] }],
    }))
    expect(stats.totals.commits.value).toBe(5)
    expect(stats.activity.weekly.value).toEqual([{ start: '2025-12-28', commits: 5 }])
    expect(stats.activity.busiestDay.value).toEqual({ date: '2026-01-02', commits: 3 })
  })

  it('does not call an unidentified or incomplete author sample zero contributors', () => {
    for (const sample of [
      { contributors: [], commits: 4, complete: true, unidentified: 4 },
      { contributors: [], commits: 100, complete: false, unidentified: 100 },
      { contributors: [{ login: 'helper[bot]', isBot: true, avatarUrl: null, contributions: 4 }], commits: 4, complete: true, unidentified: 0 },
    ]) {
      const stats = computeRepoStats(blank({ contributorSample: sample }))
      expect(stats.totals.contributors.provenance).toBe('unavailable')
      expect(stats.people.contributors.provenance).toBe('sampled')
      expect(stats.totals.newContributors.provenance).toBe('unavailable')
    }
    const empty = computeRepoStats(blank({ contributorSample: { contributors: [], commits: 0, complete: true, unidentified: 0 } }))
    expect(empty.totals.contributors).toMatchObject({ value: 0, provenance: 'exact' })
  })

  it('labels yearly people and fallback commit totals as estimated when weekly buckets cross the date boundaries', () => {
    const stats = computeRepoStats(blank({
      contributorStats: [person('ana', [['2023-12-31', 7]])],
    }))
    expect(stats.totals.contributors).toMatchObject({ value: 1, provenance: 'estimated' })
    expect(stats.totals.newContributors.provenance).toBe('estimated')
    expect(stats.totals.commits).toMatchObject({ value: 7, provenance: 'estimated' })
    expect(stats.people.contributors.note).toContain('report boundaries')
  })

  it('falls back to contributor weeks: weekly stays exact, days are honestly unavailable', () => {
    const raw = blank({
      contributorStats: [
        person('ana', [
          ['2024-01-07', 5],
          ['2024-01-14', 3],
          ['2024-03-03', 8],
        ]),
        person('ben', [
          ['2023-06-04', 2],
          ['2024-01-07', 1],
        ]),
      ],
    })
    const stats = computeRepoStats(raw)
    expect(stats.activity.weekly.provenance).toBe('exact')
    expect(stats.activity.weekly.value.find((w) => w.start === '2024-01-07')!.commits).toBe(6)
    expect(stats.totals.commits).toMatchObject({ provenance: 'exact', value: 17 })
    expect(stats.activity.busiestDay.provenance).toBe('unavailable')
    expect(stats.activity.months.provenance).toBe('estimated')
    expect(stats.activity.busiestMonth.value).toMatchObject({ month: 0, commits: 9 })
    expect(stats.activity.streak.value).toEqual({ unit: 'week', length: 2 })
    expect(stats.activity.activeWeeks.value).toBe(3)
    expect(stats.activity.weekdays.provenance).toBe('unavailable')
    expect(stats.people.contributors.value.map((c) => [c.login, c.commits, c.firstTime])).toEqual([
      ['ana', 16, true],
      ['ben', 1, false],
    ])
    expect(stats.totals.newContributors.value).toBe(1)
  })

  it('drops the long-term favourite day and hour when the year had no commits', () => {
    const punchCard: [number, number, number][] = [[2, 11, 40], [3, 15, 10]]
    const quiet = computeRepoStats(blank({ commits: { total: 0, incomplete: false }, contributorStats: [person('ana', [['2022-03-06', 9]])], punchCard }))
    expect(quiet.totals.commits).toMatchObject({ provenance: 'exact', value: 0 })
    expect(quiet.activity.busiestWeekday.provenance).toBe('unavailable')
    expect(quiet.activity.busiestHour.provenance).toBe('unavailable')
    const busy = computeRepoStats(blank({ commits: { total: 9, incomplete: false }, contributorStats: [person('ana', [['2024-03-03', 9]])], punchCard }))
    expect(busy.activity.busiestWeekday.provenance).toBe('estimated')
    expect(busy.activity.busiestHour.value).toMatchObject({ hour: 11 })
  })

  it('flags lists capped at 100 contributors as samples with "at least" counts', () => {
    const crowd = Array.from({ length: CONTRIBUTOR_STATS_CAP }, (_, i) => person(`dev${String(i).padStart(3, '0')}`, [['2024-02-04', 1]]))
    const stats = computeRepoStats(blank({ contributorStats: crowd }))
    expect(stats.people.truncated).toBe(true)
    expect(stats.people.contributors.provenance).toBe('sampled')
    expect(stats.totals.contributors).toMatchObject({ atLeast: true, value: CONTRIBUTOR_STATS_CAP })
    expect(stats.activity.weekly.provenance).toBe('sampled')
  })

  it('uses the all-time contributor list when yearly numbers never arrived', () => {
    const stats = computeRepoStats(
      blank({
        contributorList: [
          { login: 'zed', avatarUrl: null, isBot: false, contributions: 3 },
          { login: 'amy', avatarUrl: null, isBot: false, contributions: 40 },
          { login: 'dependabot[bot]', avatarUrl: null, isBot: true, contributions: 90 },
        ],
      }),
    )
    expect(stats.people.scope).toBe('all-time')
    expect(stats.people.bots).toBe(1)
    expect(stats.people.contributors.value.map((c) => c.login)).toEqual(['amy', 'zed'])
    expect(stats.people.contributors.provenance).toBe('sampled')
    expect(stats.totals.contributors.provenance).toBe('unavailable')
  })

  it('never throws on an empty payload: every stat is unavailable and the personality still shows', () => {
    const stats = computeRepoStats(blank())
    expect(stats.totals.commits.provenance).toBe('unavailable')
    expect(stats.totals.pullRequestsMerged.provenance).toBe('unavailable')
    expect(stats.activity.weekly).toMatchObject({ provenance: 'unavailable', value: [] })
    expect(stats.people.contributors.provenance).toBe('unavailable')
    expect(stats.languages.provenance).toBe('unavailable')
    expect(stats.releases.provenance).toBe('unavailable')
    expect(stats.personality.name).toMatch(/^The /)
  })

  it('turns an incomplete search into an "at least" figure with a note', () => {
    const stats = computeRepoStats(blank({ prsOpened: { total: 1000, incomplete: true }, issuesOpened: { total: 12, incomplete: false } }))
    expect(stats.totals.pullRequestsOpened).toMatchObject({ atLeast: true, value: 1000, provenance: 'sampled' })
    expect(stats.totals.issuesOpened).toMatchObject({ provenance: 'exact', value: 12 })
    expect(stats.notes.some((n) => /incomplete/.test(n))).toBe(true)
  })

  it('measures speed exactly when the sample is the whole population', () => {
    const hour = 3_600_000
    const at = (h: number): string => new Date(Date.parse('2024-03-01T00:00:00Z') + h * hour).toISOString()
    const sample = [1, 2, 3, 30].map((h) => ({ createdAt: at(0), closedAt: at(h) }))
    const stats = computeRepoStats(blank({ mergedSample: sample, prsMerged: { total: 4, incomplete: false } }))
    expect(stats.speed.medianMergeHours).toMatchObject({ provenance: 'exact', value: 2.5 })
    expect(stats.speed.mergedWithinDay.value).toBe(0.75)
    expect(stats.speed.medianIssueCloseHours.provenance).toBe('unavailable')
  })

  it('treats stars as exact when GitHub’s history covered the year, and n/a when it did not', () => {
    expect(computeRepoStats(blank({ stars: { gained: 40, pages: 2 } })).totals.starsGained).toMatchObject({ provenance: 'exact', value: 40 })
    const missing = computeRepoStats(blank()).totals.starsGained
    expect(missing.provenance).toBe('unavailable')
    expect(missing.note).toMatch(/star history/)
  })

  it('keeps only this year’s releases and warns when the listing was cut off', () => {
    const release = (tag: string, publishedAt: string) => ({ tag, name: tag, publishedAt, prerelease: false, url: `https://example.test/${tag}` })
    const releases = [release('v3', '2025-01-01T00:00:00Z'), release('v2', '2024-06-01T00:00:00Z'), release('v1', '2023-06-01T00:00:00Z')]
    const normal = computeRepoStats(blank({ releases }))
    expect(normal.releases.value.map((r) => r.tag)).toEqual(['v2'])
    expect(normal.totals.releases).toMatchObject({ provenance: 'exact', value: 1 })
    const cut = computeRepoStats(blank({ releases, releasesTruncated: true }))
    expect(cut.totals.releases).toMatchObject({ atLeast: true, value: 1 })
  })

  it('marks a partial year and a repository born after the year', () => {
    const partial = computeRepoStats(blank({ year: 2026, through: '2026-02-10' }))
    expect(partial.isPartialYear).toBe(true)
    expect(partial.notYetCreated).toBe(false)
    const early = computeRepoStats(blank({ year: 2015, through: '2015-12-31' }))
    expect(early.notYetCreated).toBe(true)
  })

  it('copes with an empty repository', () => {
    const stats = computeRepoStats(
      blank({ repo: { ...blank().repo, isEmpty: true, createdAt: '2024-11-01T00:00:00Z' }, commits: { total: 0, incomplete: false }, contributorStats: [], punchCard: [], releases: [] }),
    )
    expect(stats.repo.isEmpty).toBe(true)
    expect(stats.totals.commits.value).toBe(0)
    expect(stats.people.contributors.value).toEqual([])
    expect(stats.personality.id).toBe('fresh-sprout')
  })

  it('passes warnings and the request budget through', () => {
    const stats = computeRepoStats(blank({ warnings: ['heads up'], budget: { requests: 14, rateLimitedUntil: 99, authenticated: true } }))
    expect(stats.warnings).toEqual(['heads up'])
    expect(stats.budget).toEqual({ requests: 14, rateLimitedUntil: 99, authenticated: true })
  })
})

describe('pickPersonality', () => {
  const base: PersonalityInput = {
    year: 2025,
    commits: 200,
    pullRequestsMerged: 40,
    medianMergeHours: 120,
    issuesOpened: 30,
    issuesClosed: 5,
    releases: 2,
    contributors: 6,
    newContributors: 0,
    activeWeeks: 20,
    nightShare: 0.1,
    starsGained: 5,
    stars: 400,
    createdYear: 2022,
    archived: false,
  }
  const pick = (overrides: Partial<PersonalityInput>): string => pickPersonality({ ...base, ...overrides }).id

  it('chooses the archetype the numbers earn', () => {
    expect(pick({})).toBe('steady-builder')
    expect(pick({ medianMergeHours: 6 })).toBe('fast-shipper')
    expect(pick({ newContributors: 5 })).toBe('welcoming-garden')
    expect(pick({ contributors: 60, newContributors: 0 })).toBe('bustling-bazaar')
    expect(pick({ nightShare: 0.5 })).toBe('night-owl-observatory')
    expect(pick({ activeWeeks: 50 })).toBe('steady-lighthouse')
    expect(pick({ starsGained: 3000, stars: 5000 })).toBe('rising-star')
    expect(pick({ issuesClosed: 90, issuesOpened: 90 })).toBe('great-triage')
    expect(pick({ contributors: 2, commits: 400 })).toBe('quiet-craftsperson')
    expect(pick({ createdYear: 2015, contributors: 5 })).toBe('evergreen-classic')
    expect(pick({ commits: 4, pullRequestsMerged: 0 })).toBe('cozy-library')
    expect(pick({ archived: true })).toBe('finished-classic')
    expect(pick({ createdYear: 2025 })).toBe('fresh-sprout')
  })

  it('is deterministic and still answers when nothing is known', () => {
    const empty: PersonalityInput = { ...base, commits: null, pullRequestsMerged: null, medianMergeHours: null, issuesOpened: null, issuesClosed: null, contributors: null, newContributors: null, activeWeeks: null, nightShare: null, starsGained: null, releases: 0 }
    expect(pickPersonality(empty)).toEqual(pickPersonality(empty))
    expect(pickPersonality(empty).traits.length).toBeGreaterThan(0)
  })

  it('writes celebratory copy for every archetype: never mean, never a ranking', () => {
    const inputs: PersonalityInput[] = [
      base,
      { ...base, commits: 0, pullRequestsMerged: 0, contributors: 0, newContributors: 0, issuesClosed: 0, releases: 0, activeWeeks: 0 },
      { ...base, commits: null, contributors: null },
    ]
    const banned = /\b(worst|bad|lazy|dead|abandoned|failed|failure|loser|last place|ranked|rank)\b/i
    expect(archetypes.length).toBeGreaterThanOrEqual(12)
    for (const archetype of archetypes) {
      expect(archetype.name).toMatch(/^The /)
      for (const input of inputs) {
        const text = [archetype.name, archetype.tagline, archetype.copy(input), ...archetype.traits(input).flatMap((t) => [t.label, t.value])].join(' ')
        expect(text).not.toMatch(banned)
        expect(text).not.toMatch(/undefined|NaN|null/)
      }
    }
  })
})

describe('computeRepoStats: GitHub Copilot', () => {
  const weeks: [string, number][] = [['2024-03-03', 6]]

  it('has no Copilot section or wall entry when the Copilot searches did not run', () => {
    const stats = computeRepoStats(blank({ contributorStats: [person('ana', weeks)] }))
    expect(hasCopilot(stats)).toBe(false)
    expect(stats.copilot.commits.provenance).toBe('unavailable')
    expect(stats.people.contributors.value.map((c) => c.login)).toEqual(['ana'])
    expect(stats.totals.contributors.value).toBe(1)
  })

  it('falls back to the commits GitHub lists for Copilot accounts, merging them into one entry', () => {
    const stats = computeRepoStats(blank({
      contributorStats: [person('ana', weeks), person('Copilot', [['2024-03-03', 4]], true), person('copilot-swe-agent[bot]', [['2024-03-10', 3]], true)],
    }))
    const copilot = stats.people.contributors.value.filter((c) => c.kind === 'copilot')
    expect(copilot.map((c) => [c.login, c.commits])).toEqual([['Copilot', 7]])
    expect(stats.people.bots).toBe(0)
    expect(stats.totals.contributors.value).toBe(2)
  })

  it('counts merged agent pull requests exactly only when every one was read', () => {
    const copilot = (total: number, read: number) => computeRepoStats(blank({
      copilot: {
        agentCommits: { total: 2, incomplete: false },
        coAuthoredCommits: { total: 0, incomplete: false },
        agentPullRequests: { total, incomplete: false, merged: 5, read },
        reviewedPullRequests: { total: 0, incomplete: false },
      },
    })).copilot
    expect(copilot(8, 8).agentPullRequestsMerged).toMatchObject({ value: 5, provenance: 'exact' })
    expect(copilot(8, 8).commits).toMatchObject({ value: 2, provenance: 'exact' })
    expect(copilot(140, 100).agentPullRequestsMerged).toMatchObject({ value: 5, atLeast: true })
  })

  describe('welcoming Copilot to the crew', () => {
    const withPrior = (priorCommits: RawCopilot['priorCommits'], extra: Partial<RepoRaw> = {}) => computeRepoStats(blank({
      contributorStats: [person('ana', weeks)],
      copilot: {
        agentCommits: { total: 0, incomplete: false },
        coAuthoredCommits: { total: 9, incomplete: false },
        agentPullRequests: { total: 0, incomplete: false, merged: 0, read: 0 },
        reviewedPullRequests: { total: 0, incomplete: false },
        priorCommits,
      },
      ...extra,
    }))
    const copilotEntry = (stats: ReturnType<typeof withPrior>) => stats.people.contributors.value.find((c) => c.kind === 'copilot')

    it('flags Copilot as new only when nothing from it predates the year', () => {
      const stats = withPrior({ total: 0, incomplete: false })
      expect(copilotEntry(stats)?.firstTime).toBe(true)
      expect(stats.totals.newContributors.value).toBe(2)
    })

    it('does not flag Copilot when it had earlier commits, or when that was not checked or failed', () => {
      for (const prior of [{ total: 3, incomplete: false }, { total: 0, incomplete: true }, null, undefined]) {
        const stats = withPrior(prior)
        expect(copilotEntry(stats)?.firstTime).toBe(false)
        expect(stats.totals.newContributors.value).toBe(1)
      }
    })

    it('trusts an older listed Copilot account over a search that found nothing', () => {
      const stats = withPrior({ total: 0, incomplete: false }, { contributorStats: [person('ana', weeks), person('Copilot', [['2022-03-06', 2], ['2024-03-03', 4]], true)] })
      expect(copilotEntry(stats)?.firstTime).toBe(false)
    })

    it('has no newcomers at all in a repository created in the report year', () => {
      const stats = withPrior({ total: 0, incomplete: false }, {
        repo: { ...blank().repo, createdAt: '2024-03-01T10:00:00Z' },
      })
      expect(stats.people.contributors.value.some((c) => c.firstTime)).toBe(false)
      expect(stats.totals.newContributors.provenance).toBe('unavailable')
      expect(stats.totals.contributors.value).toBe(2)
    })
  })
})
