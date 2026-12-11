import { describe, expect, it } from 'vitest'
import { AbortedError } from '../../data/errors.ts'
import type { ExportProgress } from '../types.ts'
import { raceAbort } from './abort.ts'
import { exportFileName, sanitizeFileSegment } from './filename.ts'
import { PHASE_RANGES, createProgressReporter, overallFraction } from './progress.ts'
import { decodeFrameCode, frameCodeBits, isFlashFrame, testCues, testScenes } from './testProject.ts'

describe('exportFileName', () => {
  it('follows github-flashback-{year}-{username}-{aspect}.{ext}', () => {
    expect(exportFileName('vertical', 'mp4', { username: 'Octocat', year: 2025 })).toBe(
      'github-flashback-2025-octocat-vertical.mp4',
    )
    expect(exportFileName('landscape', 'webm', { username: 'a-b', year: 2024 })).toBe(
      'github-flashback-2024-a-b-landscape.webm',
    )
  })

  it('defaults the year, skips an unknown username, and never leaks path characters', () => {
    const now = new Date(2030, 5, 1)
    expect(exportFileName('square', 'mp4', undefined, now)).toBe('github-flashback-2030-square.mp4')
    expect(exportFileName('square', 'mp4', { username: '../x\\y z' }, now)).toBe('github-flashback-2030-x-y-z-square.mp4')
    expect(sanitizeFileSegment('--Foo__Bar--')).toBe('foo-bar')
  })

  it('tags a variant cut between the username and the aspect', () => {
    expect(exportFileName('vertical', 'mp4', { username: 'Octocat', year: 2025, variant: 'copilot' })).toBe(
      'github-flashback-2025-octocat-copilot-vertical.mp4',
    )
  })
})

describe('progress', () => {
  it('has contiguous phase ranges covering 0..1', () => {
    const order = ['preparing', 'rendering', 'encoding', 'muxing', 'done'] as const
    expect(PHASE_RANGES.preparing[0]).toBe(0)
    for (let i = 1; i < order.length; i++) {
      expect(PHASE_RANGES[order[i]!][0]).toBeCloseTo(PHASE_RANGES[order[i - 1]!][1])
    }
    expect(PHASE_RANGES.done[1]).toBe(1)
  })

  it('maps within-phase progress and clamps bad values', () => {
    expect(overallFraction('rendering', 0)).toBeCloseTo(0.03)
    expect(overallFraction('rendering', 0.5)).toBeCloseTo(0.49)
    expect(overallFraction('rendering', 7)).toBeCloseTo(0.95)
    expect(overallFraction('rendering', -1)).toBeCloseTo(0.03)
    expect(overallFraction('rendering', Number.NaN)).toBeCloseTo(0.03)
    expect(overallFraction('done', 0)).toBe(1)
  })

  it('never reports a decreasing fraction and attaches frame counters', () => {
    const seen: ExportProgress[] = []
    const reporter = createProgressReporter((p) => seen.push(p), 100)
    reporter.report('rendering', 0.5, 50)
    reporter.report('rendering', 0.2, 20)
    reporter.report('muxing', 0.5)
    reporter.report('done', 1)
    const fractions = seen.map((p) => p.fraction)
    expect(fractions).toEqual([...fractions].sort((a, b) => a - b))
    expect(seen[0]).toMatchObject({ phase: 'rendering', frame: 50, totalFrames: 100 })
    expect(seen[2]).not.toHaveProperty('frame')
    expect(seen[3]?.fraction).toBe(1)
  })

  it('tolerates a missing callback', () => {
    expect(() => createProgressReporter(undefined, 10).report('preparing', 0)).not.toThrow()
  })
})

describe('raceAbort', () => {
  it('passes values and errors through without a signal or abort', async () => {
    await expect(raceAbort(Promise.resolve(3), undefined)).resolves.toBe(3)
    await expect(raceAbort(Promise.resolve(4), new AbortController().signal)).resolves.toBe(4)
    await expect(raceAbort(Promise.reject(new Error('boom')), new AbortController().signal)).rejects.toThrow('boom')
  })

  it('rejects immediately with AbortedError if already aborted', async () => {
    const controller = new AbortController()
    controller.abort()
    await expect(raceAbort(Promise.resolve(1), controller.signal)).rejects.toBeInstanceOf(AbortedError)
  })

  it('rejects as soon as the signal aborts, without waiting for the pending promise', async () => {
    const controller = new AbortController()
    const never = new Promise<number>(() => {})
    const raced = raceAbort(never, controller.signal)
    controller.abort()
    await expect(raced).rejects.toBeInstanceOf(AbortedError)
  })
})

describe('test project evidence helpers', () => {
  it('round-trips the frame index through the on-screen binary code', () => {
    for (const frame of [0, 1, 255, 1349, 65535]) {
      expect(decodeFrameCode(frameCodeBits(frame))).toBe(frame)
    }
  })

  it('flashes once per second and lays out ordered, non-overlapping scenes', () => {
    expect([0, 1, 29, 30, 31, 60].map((f) => isFlashFrame(f, 30))).toEqual([true, false, false, true, false, true])
    const scenes = testScenes(8)
    expect(scenes[0]?.start).toBe(0)
    expect(scenes[scenes.length - 1]?.end).toBe(8)
    for (let i = 1; i < scenes.length; i++) expect(scenes[i]!.start).toBe(scenes[i - 1]!.end)
  })

  it('places cues at known times inside the duration', () => {
    const cues = testCues(8)
    expect(cues.every((c) => c.t >= 0 && c.t < 8)).toBe(true)
    expect(cues.filter((c) => c.kind === 'tick').map((c) => c.t)).toEqual([1, 2, 3, 4, 5, 6, 7])
    expect(cues.some((c) => c.kind === 'finale')).toBe(true)
    expect(cues.map((c) => c.t)).toEqual([...cues.map((c) => c.t)].sort((a, b) => a - b))
  })
})
