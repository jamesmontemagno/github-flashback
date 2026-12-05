import { describe, expect, it } from 'vitest'
import { assessFreshness, isRetained, MAX_RETENTION_MS } from './freshness.ts'

const HOUR = 3_600_000
const DAY = 24 * HOUR

describe('assessFreshness', () => {
  const now = new Date('2026-03-12T12:00:00Z')
  const at = (ms: number) => now.getTime() - ms

  it('keeps the current year for the rest of the UTC day, and never 24 hours or more', () => {
    expect(assessFreshness({ year: 2026, through: '2026-03-12', storedAt: at(11 * HOUR) }, now)).toEqual({ usable: true, ageMs: 11 * HOUR })
    expect(assessFreshness({ year: 2026, through: '2026-03-11', storedAt: at(13 * HOUR) }, now)).toMatchObject({ usable: false, reason: 'new-day' })
    // A clock that runs behind still cannot keep a copy alive past a day.
    expect(assessFreshness({ year: 2026, through: '2026-03-12', storedAt: at(DAY) }, now)).toMatchObject({ usable: false, reason: 'too-old' })
  })

  it('keeps a finished past year for 30 days', () => {
    const entry = { year: 2025, through: '2025-12-31' as const }
    expect(assessFreshness({ ...entry, storedAt: at(29 * DAY) }, now)).toMatchObject({ usable: true })
    expect(assessFreshness({ ...entry, storedAt: at(30 * DAY) }, now)).toMatchObject({ usable: false, reason: 'too-old' })
  })

  it('refetches a past year that was saved before the year ended', () => {
    const savedInDecember = Date.UTC(2025, 11, 20)
    expect(assessFreshness({ year: 2025, through: '2025-12-20', storedAt: savedInDecember }, now)).toMatchObject({ usable: false, reason: 'year-ended' })
    // Even a mislabelled entry from before New Year is not trusted.
    expect(assessFreshness({ year: 2025, through: '2025-12-31', storedAt: savedInDecember }, now)).toMatchObject({ usable: false, reason: 'year-ended' })
  })

  it('never uses entries from the future or past retention', () => {
    expect(assessFreshness({ year: 2026, through: '2026-03-12', storedAt: at(-HOUR) }, now)).toEqual({ usable: false, ageMs: 0, reason: 'future' })
    expect(assessFreshness({ year: 2024, through: '2024-12-31', storedAt: at(MAX_RETENTION_MS + 1) }, now)).toMatchObject({ usable: false, reason: 'expired' })
  })
})

describe('isRetained', () => {
  const now = new Date('2026-03-12T12:00:00Z')

  it('holds entries for 90 days as a fallback', () => {
    expect(isRetained(now.getTime() - MAX_RETENTION_MS, now)).toBe(true)
    expect(isRetained(now.getTime() - MAX_RETENTION_MS - 1, now)).toBe(false)
    expect(isRetained(now.getTime() + 1, now)).toBe(false)
  })
})
