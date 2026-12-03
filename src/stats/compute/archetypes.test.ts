import { describe, expect, it } from 'vitest'
import type { ArchetypeId, LanguageShare, Stat, WrappedStats } from '../types.ts'
import { ARCHETYPE_ORDER, computeArchetype, scoreArchetypes } from './archetypes.ts'
import type { ArchetypeInput } from './archetypes.ts'
import { FIXTURE_NOW, makeCollectedData, makeZeroActivityData } from './fixtures.ts'
import { computeStats } from './index.ts'

const zero = computeStats(makeZeroActivityData(), { now: FIXTURE_NOW })
const exact = (value: number): Stat<number> => ({ value, provenance: 'exact' })

interface Patch {
  contributions?: number
  commits?: number
  prs?: number
  merged?: number
  reviews?: number
  threads?: number
  ossRepos?: number
  newRepos?: number
  issuesOpened?: number
  issuesClosed?: number
  /** Share of top-repo activity in repos you own (0..1). */
  ownShare?: number
  activeDays?: number
  longestStreak?: number
  weekendShare?: number
  nightShare?: number
  morningShare?: number
  languages?: LanguageShare[]
}

/** A neutral baseline (nothing qualifies) with only the requested signals turned on. */
function input(p: Patch = {}): ArchetypeInput {
  const prs = p.prs ?? 0
  const merged = p.merged ?? 0
  const night = p.nightShare ?? 0
  const morning = p.morningShare ?? 0
  const chronotype = night >= 0.25 ? 'night-owl' : morning >= 0.25 ? 'early-bird' : 'daytime'
  const own = p.ownShare ?? 0.5
  return {
    profile: zero.profile,
    topRepos: [
      { fullName: 'me/home', url: 'https://github.com/me/home', activity: Math.round(own * 100), isOwn: true, language: null, stars: 0 },
      { fullName: 'org/away', url: 'https://github.com/org/away', activity: Math.round((1 - own) * 100), isOwn: false, language: null, stars: 0 },
    ],
    collaborators: [{ login: 'alice', avatarUrl: '', interactions: 4 }],
    languages: p.languages ?? [],
    totals: {
      ...zero.totals,
      contributions: exact(p.contributions ?? 300),
      commits: exact(p.commits ?? 200),
      pullRequests: exact(prs),
      pullRequestsMerged: exact(merged),
      mergeRate: { value: prs > 0 ? merged / prs : null, provenance: 'exact' },
      reviews: exact(p.reviews ?? 0),
      commentedThreads: exact(p.threads ?? 0),
      newRepos: exact(p.newRepos ?? 0),
      issuesOpened: exact(p.issuesOpened ?? 0),
      issuesClosed: exact(p.issuesClosed ?? 0),
    },
    calendar: {
      ...zero.calendar,
      total: p.contributions ?? 300,
      activeDays: p.activeDays ?? 80,
      weekendShare: p.weekendShare ?? 0.1,
      busiestDay: { date: '2025-03-14', count: 40 },
      busiestWeekday: { weekday: 3, count: 50 },
      byMonth: new Array<number>(12).fill(25),
      byWeekday: [10, 50, 50, 50, 50, 50, 10],
      longestStreak: { days: p.longestStreak ?? 4, start: '2025-02-01', end: '2025-02-04' },
    },
    timing: {
      hourly: new Array<number>(24).fill(0),
      sampleSize: 100,
      peakHour: night >= 0.25 ? 23 : 14,
      nightShare: night,
      morningShare: morning,
      chronotype,
    },
    prs: {
      ...zero.prs,
      medianHoursToMerge: merged > 0 ? 5 : null,
      ossPullRequests: exact(0),
      ossRepos: exact(p.ossRepos ?? 0),
    },
  }
}

const lang = (name: string, share: number): LanguageShare => ({ name, share, color: '#123456', repoCount: 1 })

describe('computeArchetype', () => {
  const cases: [ArchetypeId, Patch, string, RegExp[]][] = [
    ['weekend-warrior', { weekendShare: 0.52 }, 'The Weekend Warrior', [/52% of your contributions/]],
    ['the-closer', { prs: 40, merged: 38 }, 'The Closer', [/95% of your pull requests/, /38 pull requests merged/]],
    ['the-reviewer', { reviews: 80, prs: 20 }, 'The Reviewer', [/reviewed 80 pull requests and opened 20/, /4\.0 reviews/]],
    ['conversationalist', { threads: 300, commits: 120 }, 'The Connector', [/300 conversations joined/]],
    ['daily-driver', { longestStreak: 45 }, 'The Daily Driver', [/45 days in a row/]],
    [
      'polyglot',
      { languages: [lang('TypeScript', 0.3), lang('Rust', 0.2), lang('Go', 0.2), lang('Python', 0.15), lang('Ruby', 0.1), lang('Other', 0.05)] },
      'The Polyglot',
      [/5 languages/, /TypeScript at 30%/],
    ],
    ['open-source-wanderer', { ossRepos: 14 }, 'The Open Source Explorer', [/14 repos you don't own/]],
    ['the-pioneer', { newRepos: 12 }, 'The Pioneer', [/12 new repos/, /me\/home/]],
    [
      'the-maintainer',
      { issuesOpened: 30, issuesClosed: 20, ownShare: 0.8 },
      'The Maintainer',
      [/30 issues opened and 20 of yours closed/, /80% of your repo activity/, /me\/home/],
    ],
  ]

  it.each(cases)('awards %s with evidence quoting real numbers', (id, patch, title, evidence) => {
    const archetype = computeArchetype(input(patch))
    expect(archetype.id).toBe(id)
    expect(archetype.title).toBe(title)
    expect(archetype.tagline.length).toBeGreaterThan(10)
    expect(archetype.evidence.length).toBeGreaterThanOrEqual(2)
    expect(archetype.evidence.length).toBeLessThanOrEqual(3)
    for (const pattern of evidence) expect(archetype.evidence.join(' | ')).toMatch(pattern)
    expect(['green', 'blue', 'indigo', 'purple', 'pink', 'orange', 'yellow', 'red']).toContain(archetype.accent)
  })

  it('never awards a time-of-day archetype: that is what "Your rhythm" is for', () => {
    const owl = computeArchetype(input({ nightShare: 0.6 }))
    const lark = computeArchetype(input({ morningShare: 0.5 }))
    for (const a of [owl, lark]) expect(a.id).toBe('steady-builder')
    expect(ARCHETYPE_ORDER).not.toContain('night-owl' as ArchetypeId)
    expect(ARCHETYPE_ORDER).not.toContain('early-bird' as ArchetypeId)
  })

  it('the Maintainer needs to own the repos, not just file issues elsewhere', () => {
    expect(computeArchetype(input({ issuesOpened: 30, issuesClosed: 20, ownShare: 0.2 })).id).not.toBe('the-maintainer')
    expect(computeArchetype(input({ issuesOpened: 6, issuesClosed: 4, ownShare: 0.9 })).id).not.toBe('the-maintainer')
  })

  it('is deterministic', () => {
    const a = computeArchetype(input({ newRepos: 9, weekendShare: 0.5, longestStreak: 50 }))
    const b = computeArchetype(input({ newRepos: 9, weekendShare: 0.5, longestStreak: 50 }))
    expect(a).toEqual(b)
    const stats = computeStats(makeCollectedData(), { now: FIXTURE_NOW })
    expect(computeArchetype(stats)).toEqual(stats.archetype)
  })

  it('scores every archetype in [0, 1] in canonical order', () => {
    const scores = scoreArchetypes(input({ newRepos: 8, reviews: 30, prs: 5 }))
    expect(scores.map((s) => s.id)).toEqual([...ARCHETYPE_ORDER])
    expect(ARCHETYPE_ORDER).toHaveLength(10)
    for (const s of scores) {
      expect(s.score).toBeGreaterThanOrEqual(0)
      expect(s.score).toBeLessThanOrEqual(1)
    }
  })

  it('prefers the stronger signal, and breaks exact ties by canonical order', () => {
    expect(computeArchetype(input({ newRepos: 20, weekendShare: 0.36 })).id).toBe('the-pioneer')
    expect(computeArchetype(input({ weekendShare: 0.5, newRepos: 7 })).id).toBe('weekend-warrior')

    const tied = input({ weekendShare: 0.35, prs: 20, merged: 16 })
    const qualifying = scoreArchetypes(tied).filter((s) => s.qualifies)
    expect(qualifying.map((s) => s.id)).toEqual(['weekend-warrior', 'the-closer'])
    expect(qualifying[0]?.score).toBeCloseTo(qualifying[1]?.score ?? -1)
    expect(computeArchetype(tied).id).toBe('weekend-warrior')
  })

  it('needs enough volume: tiny samples cannot win a rate-based archetype', () => {
    expect(computeArchetype(input({ prs: 3, merged: 3 })).id).toBe('steady-builder')
    expect(computeArchetype(input({ reviews: 6, prs: 1 })).id).toBe('steady-builder')
    expect(computeArchetype(input({ contributions: 10, weekendShare: 0.9 })).id).toBe('steady-builder')
  })

  it('gives everyone a flattering archetype, including quiet and zero-activity users', () => {
    const quiet = computeArchetype(input({ contributions: 12, commits: 8, activeDays: 6 }))
    expect(quiet).toMatchObject({ id: 'steady-builder', title: 'The Quiet Builder' })
    expect(quiet.evidence.join(' ')).toMatch(/6 days/)

    const steady = computeArchetype(input({ contributions: 400 }))
    expect(steady).toMatchObject({ id: 'steady-builder', title: 'The Steady Builder' })
    expect(steady.evidence.join(' ')).toMatch(/400 contributions/)

    const empty = computeArchetype(zero)
    expect(empty).toMatchObject({ id: 'steady-builder', title: 'The Quiet Builder' })
    expect(empty.evidence[0]).toMatch(/fresh canvas/i)
    expect(empty.evidence.length).toBeGreaterThanOrEqual(2)
  })

  it('works on a full WrappedStats', () => {
    const stats: WrappedStats = computeStats(makeCollectedData(), { now: FIXTURE_NOW })
    expect(ARCHETYPE_ORDER).toContain(stats.archetype.id)
    expect(stats.archetype.evidence.length).toBeGreaterThanOrEqual(2)
  })
})
