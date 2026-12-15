import { describe, expect, it } from 'vitest'
import {
  clamp,
  formatAge,
  formatCommitSearch,
  formatCountdown,
  formatDate,
  formatHours,
  formatInt,
  formatTimestamp,
  formatTimeLeft,
  hourLabel,
  plural,
  weekdayOf,
} from './fmt.ts'
import { statBadge } from './provenance.ts'

describe('fmt', () => {
  it('formats numbers and plurals', () => {
    expect(formatInt(12345.6)).toBe('12,346')
    expect(plural(1, 'day')).toBe('day')
    expect(plural(2, 'day')).toBe('days')
    expect(clamp(9, 0, 5)).toBe(5)
  })

  it('formats ISO dates without timezone drift', () => {
    expect(formatDate('2025-03-14')).toBe('March 14, 2025')
    expect(formatDate('2025-03-14', 'short')).toBe('Mar 14, 2025')
    expect(formatDate('2025-12-31', 'monthDay')).toBe('December 31')
    expect(weekdayOf('2025-03-14')).toBe(5)
  })

  it('formats saved timestamps in the visitor’s local time zone', () => {
    const timestamp = Date.UTC(2026, 11, 12, 1, 40)
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
    expect(formatTimestamp(timestamp)).toBe(new Intl.DateTimeFormat('en-US', {
      dateStyle: 'medium', timeStyle: 'short', timeZone,
    }).format(timestamp))
  })

  it('labels hours and durations', () => {
    expect(hourLabel(0)).toBe('12 AM')
    expect(hourLabel(12)).toBe('12 PM')
    expect(hourLabel(23)).toBe('11 PM')
    expect(formatHours(0.01)).toBe('under a minute')
    expect(formatHours(0.5)).toBe('30 minutes')
    expect(formatHours(5)).toBe('5 hours')
    expect(formatHours(72)).toBe('3 days')
    expect(formatHours(24 * 21)).toBe('3 weeks')
    expect(formatHours(24 * 71)).toBe('71 days')
  })

  it('formats countdowns', () => {
    expect(formatCountdown(12.2)).toBe('13s')
    expect(formatCountdown(125)).toBe('2m 05s')
    expect(formatCountdown(-4)).toBe('0s')
  })
})

describe('formatAge', () => {
  it('says how long ago data was fetched in the largest whole unit', () => {
    expect(formatAge(0)).toBe('just now')
    expect(formatAge(59_000)).toBe('just now')
    expect(formatAge(5 * 60_000 + 30_000)).toBe('5 minutes ago')
    expect(formatAge(3 * 3_600_000)).toBe('3 hours ago')
    expect(formatAge(26 * 3_600_000)).toBe('yesterday')
    expect(formatAge(40 * 86_400_000)).toBe('40 days ago')
  })
})

describe('formatTimeLeft', () => {
  it('stays quiet while the wait is short or unknown, then rounds coarsely', () => {
    for (const seconds of [null, undefined, Number.NaN, 0, 19]) expect(formatTimeLeft(seconds)).toBeNull()
    expect(formatTimeLeft(20)).toBe('under a minute left')
    expect(formatTimeLeft(49)).toBe('under a minute left')
    expect(formatTimeLeft(50)).toBe('about a minute left')
    expect(formatTimeLeft(89)).toBe('about a minute left')
    expect(formatTimeLeft(150)).toBe('about 3 minutes left')
    expect(formatTimeLeft(300)).toBe('about 5 minutes left')
  })
})

describe('formatCommitSearch estimates', () => {
  it('reads as a projection, with the number of matches checked', () => {
    expect(formatCommitSearch({ checked: 400, totalMatches: 6604, distinct: 190, state: 'estimated', estimate: 3100 }))
      .toBe('Estimated about 3,100 commits · 400 matches checked')
    expect(formatCommitSearch({ checked: 1, totalMatches: null, distinct: 1, state: 'estimated' }))
      .toBe('Estimated about 1 commit · 1 match checked')
  })
})

describe('statBadge', () => {
  it('describes each provenance and appends the stat note', () => {
    expect(statBadge({ value: 1, provenance: 'exact' }).tone).toBe('exact')
    expect(statBadge({ value: 1, provenance: 'unavailable' }).tone).toBe('muted')
    const sampled = statBadge({ value: 1, provenance: 'sampled', note: 'Sampled 100 of 1,653 commits' })
    expect(sampled.description).toContain('Sampled 100 of 1,653 commits')
  })
})
