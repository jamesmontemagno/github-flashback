import { describe, expect, it } from 'vitest'
import { computeTiming, localAuthorHour } from './timing.ts'
import { makeCommit } from './fixtures.ts'

const at = (hour: number, offset = '-07:00', n = 1) =>
  Array.from({ length: n }, (_, i) =>
    makeCommit({ sha: `${hour}-${offset}-${i}`, authoredAt: `2025-03-11T${String(hour).padStart(2, '0')}:15:00.000${offset}` }),
  )

describe('localAuthorHour', () => {
  it('reads the author-local hour and ignores the UTC offset', () => {
    expect(localAuthorHour('2026-03-11T23:15:00.000-07:00')).toBe(23) // 06:15 UTC next day, but 11pm for the author
    expect(localAuthorHour('2026-03-11T00:05:00.000+09:00')).toBe(0)
    expect(localAuthorHour('2026-03-11T08:59:59Z')).toBe(8)
  })

  it('rejects malformed values', () => {
    expect(localAuthorHour('')).toBeNull()
    expect(localAuthorHour('yesterday')).toBeNull()
    expect(localAuthorHour('2026-03-11T25:00:00Z')).toBeNull()
  })
})

describe('computeTiming', () => {
  it('buckets by local hour regardless of the offset', () => {
    const timing = computeTiming([...at(23, '-07:00', 30), ...at(10, '+09:00', 2)])
    expect(timing.hourly).toHaveLength(24)
    expect(timing.hourly[23]).toBe(30)
    expect(timing.hourly[6]).toBe(0)
    expect(timing.hourly[10]).toBe(2)
    expect(timing.peakHour).toBe(23)
    expect(timing.sampleSize).toBe(32)
  })

  it('classifies a night owl (22:00-04:59) and an early bird (05:00-08:59)', () => {
    const owl = computeTiming([...at(22, '-07:00', 6), ...at(4, '-07:00', 6), ...at(13, '-07:00', 18)])
    expect(owl.nightShare).toBeCloseTo(0.4)
    expect(owl.chronotype).toBe('night-owl')

    const bird = computeTiming([...at(5, '-07:00', 6), ...at(8, '-07:00', 6), ...at(9, '-07:00', 18)])
    expect(bird.morningShare).toBeCloseTo(0.4)
    expect(bird.nightShare).toBe(0)
    expect(bird.chronotype).toBe('early-bird')
  })

  it('treats 21:59-ish and 09:00 as outside the windows', () => {
    const t = computeTiming([...at(21, '-07:00', 10), ...at(9, '-07:00', 10)])
    expect(t.nightShare).toBe(0)
    expect(t.morningShare).toBe(0)
    expect(t.chronotype).toBe('daytime')
  })

  it('uses the 25% threshold inclusively and needs a clear winner', () => {
    const exactly = computeTiming([...at(23, '-07:00', 5), ...at(12, '-07:00', 15)])
    expect(exactly.nightShare).toBe(0.25)
    expect(exactly.chronotype).toBe('night-owl')

    const tie = computeTiming([...at(23, '-07:00', 6), ...at(6, '-07:00', 6), ...at(12, '-07:00', 8)])
    expect(tie.chronotype).toBe('daytime')
  })

  it('reports "unknown" for samples under 20 and for no commits', () => {
    expect(computeTiming(at(23, '-07:00', 19)).chronotype).toBe('unknown')
    const empty = computeTiming([])
    expect(empty).toMatchObject({ sampleSize: 0, peakHour: null, nightShare: 0, morningShare: 0, chronotype: 'unknown' })
  })

  it('breaks peak-hour ties toward the earliest hour', () => {
    expect(computeTiming([...at(15, '-07:00', 2), ...at(9, '-07:00', 2)]).peakHour).toBe(9)
  })
})
