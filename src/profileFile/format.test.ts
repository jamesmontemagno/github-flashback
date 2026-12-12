import { describe, expect, it } from 'vitest'
import { sampleStats } from '../stats/sample.ts'
import { parseProfileFile, profileFileFor, profileFileName } from './format.ts'
import { clearOpenedProfile, getOpenedProfile, setOpenedProfile } from './openedStore.ts'

const SAVED = new Date('2026-12-12T16:00:00Z')

describe('Flashback data files', () => {
  it('round-trips a report without the AI usage import', () => {
    const stats = sampleStats('boost')
    const file = profileFileFor({ ...stats, localCopilot: {} as never }, SAVED)
    expect(file.stats).not.toHaveProperty('localCopilot')
    const parsed = parseProfileFile(JSON.stringify(file))
    expect(parsed).toEqual({ format: 'github-flashback.profile/1', savedAt: SAVED.toISOString(), stats: file.stats })
    expect(profileFileName(stats)).toBe(`github-flashback-${stats.year}-${stats.username}-data.json`)
  })

  it('rejects files that are not Flashback data or that link away from GitHub', () => {
    const file = profileFileFor(sampleStats('heavy'), SAVED)
    expect(() => parseProfileFile('not json')).toThrow(/not a GitHub Flashback data file/)
    expect(() => parseProfileFile(JSON.stringify({ ...file, format: 'other' }))).toThrow(/not a GitHub Flashback data file/)
    expect(() => parseProfileFile(JSON.stringify({ ...file, format: 'github-flashback.profile/9' }))).toThrow(/newer version/)
    expect(() => parseProfileFile(JSON.stringify({ ...file, stats: { ...file.stats, calendar: {} } }))).toThrow()
    const evil = { ...file.stats, profile: { ...file.stats.profile, htmlUrl: 'javascript:alert(1)' } }
    expect(() => parseProfileFile(JSON.stringify({ ...file, stats: evil }))).toThrow()
  })

  it('only stands in for the matching profile and year', () => {
    const file = profileFileFor(sampleStats('heavy', 2025), SAVED)
    setOpenedProfile(file)
    expect(getOpenedProfile(file.stats.username.toUpperCase(), 2025)).toBe(file)
    expect(getOpenedProfile(file.stats.username, 2024)).toBeNull()
    expect(getOpenedProfile('someone-else', 2025)).toBeNull()
    clearOpenedProfile()
    expect(getOpenedProfile(file.stats.username, 2025)).toBeNull()
  })
})
