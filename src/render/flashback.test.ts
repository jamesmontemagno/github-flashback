import { describe, expect, it } from 'vitest'
import { frameLabel, formatDateStamp, formatTimecode, polaroidGeometry, rewindSeconds, scrubIntensity, tearSlices } from './flashback.ts'

describe('Flashback timecode', () => {
  it('formats hours:minutes:seconds:frames', () => {
    expect(formatTimecode(0)).toBe('00:00:00:00')
    expect(formatTimecode(83.1)).toBe('00:01:23:03')
    expect(formatTimecode(3661.5)).toBe('01:01:01:15')
    expect(formatTimecode(-4)).toBe('00:00:00:00')
  })

  it('rewinds from a start time down to zero', () => {
    expect(rewindSeconds(0, 100)).toBe(100)
    expect(rewindSeconds(0.25, 100)).toBe(75)
    expect(rewindSeconds(1, 100)).toBe(0)
    expect(rewindSeconds(2, 100)).toBe(0)
  })

  it('stamps a camcorder date', () => {
    expect(formatDateStamp(new Date(2026, 11, 31))).toBe("'26 12 31")
    expect(formatDateStamp(new Date(2024, 0, 5))).toBe("'24 01 05")
  })
})

describe('tape scrub effects', () => {
  it('starts and ends clean and peaks mid-transition', () => {
    expect(scrubIntensity(0)).toBe(0)
    expect(scrubIntensity(1)).toBeCloseTo(0, 10)
    expect(scrubIntensity(0.5)).toBeCloseTo(1, 10)
    expect(scrubIntensity(0.25)).toBeLessThan(scrubIntensity(0.5))
  })

  it('tears nothing at zero intensity and is deterministic for a seed and time', () => {
    expect(tearSlices(1, 7, 0)).toEqual([])
    expect(tearSlices(1.02, 7, 1)).toEqual(tearSlices(1.02, 7, 1))
    expect(tearSlices(1.02, 7, 1)).not.toEqual(tearSlices(1.02, 8, 1))
  })

  it('holds a tear for 1/12 s, then moves it, and keeps slices inside the frame', () => {
    expect(tearSlices(1.0, 3, 1)).toEqual(tearSlices(1.05, 3, 1))
    expect(tearSlices(1.0, 3, 1)).not.toEqual(tearSlices(1.2, 3, 1))
    for (const s of tearSlices(2, 11, 1, 20)) {
      expect(s.y).toBeGreaterThanOrEqual(0)
      expect(s.y + s.h).toBeLessThanOrEqual(1 + 1e-9)
      expect(Math.abs(s.dx)).toBeLessThanOrEqual(0.034 + 1e-9)
    }
  })

  it('scales the horizontal shift with intensity', () => {
    const max = (k: number) => Math.max(...tearSlices(1, 5, k).map((s) => Math.abs(s.dx)))
    expect(max(0.25)).toBeLessThan(max(1))
  })
})

describe('Polaroid and film helpers', () => {
  it('lays the picture inside the paper with a deeper bottom strip', () => {
    const g = polaroidGeometry({ x: 10, y: 20, w: 800, h: 1000 })
    expect(g.photo.x).toBeGreaterThan(g.paper.x)
    expect(g.photo.x + g.photo.w).toBeLessThan(g.paper.x + g.paper.w)
    expect(g.photo.y - g.paper.y).toBeLessThan(g.caption.h)
    expect(g.caption.y).toBeCloseTo(g.photo.y + g.photo.h, 10)
    expect(g.caption.y + g.caption.h).toBeCloseTo(g.paper.y + g.paper.h, 10)
  })

  it('labels film frames like stock edge numbers', () => {
    expect([0, 1, 2, 3].map(frameLabel)).toEqual(['1A', '2', '3A', '4'])
  })
})
