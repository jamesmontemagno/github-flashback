import { describe, expect, it } from 'vitest'
import { demoRepoStats } from './demo.ts'
import { repoDesignCopy, repoHighlight } from './highlights.ts'
import { atLeast, exact, sampled, unavailable } from './stat.ts'

const stats = demoRepoStats(2024)

describe('repo poster stories', () => {
  it('shares the actual design and keeps lower-bound and current-language qualifiers', () => {
    const s = { ...stats, totals: { ...stats.totals, pullRequestsMerged: atLeast(200) } }
    expect(repoDesignCopy(s, 'ship').text).toContain('200+ merged PRs')
    expect(repoDesignCopy(s, 'stack').alt).toMatch(/TypeScript.*Current repository language mix/)
    expect(repoDesignCopy(s, 'pulse').alt).toContain('busiest week')
  })

  it('exposes a measured zero, but no design for unknown timing', () => {
    const s = { ...stats, speed: { ...stats.speed, medianMergeHours: unavailable(null), medianIssueCloseHours: unavailable(null), mergedWithinDay: exact(0) } }
    expect(repoHighlight(s, 'pace')).toMatchObject({ value: '0%', label: 'merged within 24h' })
    expect(repoHighlight({ ...s, speed: { ...s.speed, mergedWithinDay: exact(null) } }, 'pace')).toBeNull()
  })

  it('does not make a yearly Crew card out of a legacy all-time roster', () => {
    const s = { ...stats, people: { ...stats.people, scope: 'all-time' as const, truncated: true }, totals: { ...stats.totals, contributors: unavailable(0) } }
    expect(repoHighlight(s, 'crew')).toBeNull()
  })

  it('labels a dated author scan as partial even when it reached the end of the commit listing', () => {
    const people = { ...stats.people, contributors: sampled(stats.people.contributors.value), truncated: false }
    expect(repoDesignCopy({ ...stats, people }, 'crew').alt).toContain('Partial contributor list')
  })

  it('keeps a known Crew total without claiming to show unavailable profiles', () => {
    const s = { ...stats, people: { ...stats.people, contributors: unavailable([]) }, totals: { ...stats.totals, contributors: exact(40) } }
    expect(repoDesignCopy(s, 'crew').alt).toMatch(/40 contributors.*No identified profiles available/)
    expect(repoDesignCopy(s, 'crew').alt).not.toContain('Avatars or initials')
  })

  it('carries partial-year and sample labels into overview and specialty share copy', () => {
    const partial = { ...stats, through: '2024-06-30', isPartialYear: true }
    for (const design of ['yearbook', 'pulse', 'stars'] as const) {
      const { alt, text } = repoDesignCopy(partial, design)
      expect(alt).toContain('2024 through 2024-06-30 (sample data)')
      expect(text).toContain('2024 through 2024-06-30 (sample data)')
    }
  })
})
