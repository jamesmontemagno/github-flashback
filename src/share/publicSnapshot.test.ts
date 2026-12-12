import { describe, expect, it } from 'vitest'
import { sampleStats } from '../stats/sample.ts'
import { isPublicWrappedSnapshot, publicSnapshotFor } from './publicSnapshot.ts'

describe('public Flashback snapshots', () => {
  it('publishes the public stats so the full video can play, without Boost, billing, or local Copilot data', () => {
    const stats = sampleStats('heavy')
    const snapshot = publicSnapshotFor({
      ...stats,
      localCopilot: {} as never,
      copilot: { ...stats.copilot, premium: { totalRequests: 9, favoriteModel: 'x', byModel: [] }, credits: {} as never },
    })
    expect(snapshot).toMatchObject({ schemaVersion: 2, username: 'octocat', year: 2025 })
    expect(snapshot.stats.calendar.days.length).toBe(stats.calendar.days.length)
    expect(snapshot.stats).not.toHaveProperty('localCopilot')
    expect(snapshot.stats.boost).toBeNull()
    expect(snapshot.stats.yearHistory).toBeNull()
    expect(snapshot.stats.yearOverYear).toBeNull()
    expect(snapshot.stats.copilot.premium).toBeNull()
    expect(snapshot.stats.copilot).not.toHaveProperty('credits')
    expect(isPublicWrappedSnapshot(snapshot)).toBe(true)
  })

  it('refuses private-inclusive results', () => {
    const stats = sampleStats('heavy')
    expect(() => publicSnapshotFor({ ...stats, mode: 'boost', boost: { includesPrivate: true } })).toThrow(/Private-inclusive/)
    expect(publicSnapshotFor({ ...stats, mode: 'boost', boost: { includesPrivate: false } }).stats.mode).toBe('public')
  })

  it('does not publish a viewer-specific calendar even when searches were public', () => {
    const stats = sampleStats('heavy')
    expect(() => publicSnapshotFor({ ...stats, calendar: { ...stats.calendar, source: 'graphql' } })).toThrow(/Private-inclusive/)
  })

  it('rejects unknown fields, foreign URLs, mismatched owners, and private data', () => {
    const snapshot = publicSnapshotFor(sampleStats('heavy'))
    expect(isPublicWrappedSnapshot({ ...snapshot, extra: 1 })).toBe(false)
    expect(isPublicWrappedSnapshot({ ...snapshot, stats: { ...snapshot.stats, username: 'mona' } })).toBe(false)
    expect(isPublicWrappedSnapshot({ ...snapshot, stats: { ...snapshot.stats, boost: { includesPrivate: true } } })).toBe(false)
    expect(
      isPublicWrappedSnapshot({
        ...snapshot,
        stats: { ...snapshot.stats, profile: { ...snapshot.stats.profile, htmlUrl: 'javascript:alert(1)' } },
      }),
    ).toBe(false)
    expect(
      isPublicWrappedSnapshot({
        ...snapshot,
        stats: { ...snapshot.stats, profile: { ...snapshot.stats.profile, avatarUrl: 'https://evil.example/a.png' } },
      }),
    ).toBe(false)
  })

  it('still reads the first, totals-only links', () => {
    expect(
      isPublicWrappedSnapshot({
        schemaVersion: 1,
        username: 'octocat',
        year: 2025,
        generatedAt: '2025-12-31T00:00:00Z',
        displayName: null,
        avatarUrl: 'https://avatars.githubusercontent.com/u/1',
        totals: { contributions: 1, commits: 1, pullRequests: 0, issuesOpened: 0, activeDays: 1, longestStreakDays: 1 },
        languages: [],
        archetype: { title: 'T', tagline: 't' },
      }),
    ).toBe(true)
  })
})