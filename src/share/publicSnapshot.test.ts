import { describe, expect, it } from 'vitest'
import { sampleStats } from '../stats/sample.ts'
import { isPublicWrappedSnapshot, publicSnapshotFor } from './publicSnapshot.ts'

describe('public Wrapped snapshots', () => {
  it('creates a compact allow-listed snapshot without private or Copilot details', () => {
    const snapshot = publicSnapshotFor(sampleStats('heavy'))
    expect(snapshot).toMatchObject({
      schemaVersion: 1,
      username: 'octocat',
      year: 2025,
    })
    expect(snapshot.languages.length).toBeLessThanOrEqual(5)
    expect(snapshot).not.toHaveProperty('boost')
    expect(snapshot).not.toHaveProperty('copilot')
    expect(snapshot).not.toHaveProperty('profile.bio')
    expect(isPublicWrappedSnapshot(snapshot)).toBe(true)
  })

  it('refuses private-inclusive results and strips local Copilot imports', () => {
    const stats = sampleStats('heavy')
    expect(() =>
      publicSnapshotFor({
        ...stats,
        mode: 'boost',
        boost: { includesPrivate: true },
      }),
    ).toThrow(/Private-inclusive/)
    const local = publicSnapshotFor({ ...stats, localCopilot: {} as never })
    expect(local).not.toHaveProperty('localCopilot')
  })

  it('rejects unknown fields, invalid image URLs, and malformed totals', () => {
    const snapshot = publicSnapshotFor(sampleStats('heavy'))
    expect(isPublicWrappedSnapshot({ ...snapshot, privateContributions: 42 })).toBe(false)
    expect(
      isPublicWrappedSnapshot({
        ...snapshot,
        avatarUrl: 'https://evil.example/avatar.png',
      }),
    ).toBe(false)
    expect(
      isPublicWrappedSnapshot({
        ...snapshot,
        totals: { ...snapshot.totals, commits: -1 },
      }),
    ).toBe(false)
  })
})
