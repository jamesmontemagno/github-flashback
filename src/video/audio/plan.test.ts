import { describe, expect, it } from 'vitest'
import type { AudioCue, SoundtrackInput, VideoScene } from '../types.ts'
import { realisticSoundtrackInput } from '../export/testProject.ts'
import {
  TEMPO_RANGE,
  activeLayers,
  beatPhaseError,
  buildDuckEnvelope,
  chooseTempo,
  describeSoundtrack,
  findAnchor,
  planSoundtrack,
  resolveCues,
} from './plan.ts'

const scene = (id: string, start: number, end: number): VideoScene => ({ id, title: id, start, end })

describe('resolveCues', () => {
  it('drops out-of-range cues, sorts, and fills defaults', () => {
    const cues: AudioCue[] = [
      { t: 5, kind: 'tick' },
      { t: -1, kind: 'pop' },
      { t: 99, kind: 'pop' },
      { t: Number.NaN, kind: 'hit' },
      { t: 2, kind: 'riser', duration: 1.5, intensity: 3 },
    ]
    const resolved = resolveCues(cues, 10)
    expect(resolved.map((c) => c.kind)).toEqual(['riser', 'tick'])
    expect(resolved[0]).toMatchObject({ t: 2, duration: 1.5, intensity: 1 })
    expect(resolved[1]?.intensity).toBe(0.7)
    expect(resolved[1]?.duration).toBeGreaterThan(0)
  })
})

describe('findAnchor', () => {
  it('prefers the finale cue, then the last scene start, then 88% of the duration', () => {
    const scenes = [{ start: 0 }, { start: 30 }]
    expect(findAnchor([{ t: 40, kind: 'finale', intensity: 1, duration: 3 }], scenes, 45)).toBe(40)
    expect(findAnchor([], scenes, 45)).toBe(30)
    expect(findAnchor([], [], 50)).toBeCloseTo(44)
  })
})

describe('tempo selection', () => {
  it('stays in range, is deterministic and prefers beat-aligned scene cuts', () => {
    const starts = [4, 9, 14, 19]
    const bpm = chooseTempo(7, starts, 29)
    expect(bpm).toBeGreaterThanOrEqual(TEMPO_RANGE.min)
    expect(bpm).toBeLessThanOrEqual(TEMPO_RANGE.max)
    expect(chooseTempo(7, starts, 29)).toBe(bpm)
    expect(chooseTempo(7, [], 29)).toBeGreaterThanOrEqual(TEMPO_RANGE.min)
  })

  it('measures distance to the nearest beat', () => {
    expect(beatPhaseError(1, 0.5)).toBeCloseTo(0)
    expect(beatPhaseError(0.25, 0.5)).toBeCloseTo(0.5)
  })
})

describe('buildDuckEnvelope', () => {
  it('emits strictly increasing breakpoints and skips hits that overlap the previous release', () => {
    const points = buildDuckEnvelope(
      [
        { t: 1, trough: 0.5 },
        { t: 1.02, trough: 0.5 },
        { t: 2, trough: 0.6 },
      ],
      0.2,
    )
    expect(points).toHaveLength(6)
    for (let i = 1; i < points.length; i++) expect(points[i]!.t).toBeGreaterThan(points[i - 1]!.t)
    expect(points[1]?.gain).toBe(0.5)
    expect(points[2]?.gain).toBe(1)
  })
})

describe('activeLayers', () => {
  it('adds layers as intensity rises', () => {
    expect(activeLayers(0.1)).toEqual(['pad', 'arp'])
    const full = activeLayers(0.9, true)
    expect(full).toEqual(expect.arrayContaining(['bass', 'kick', 'hats', 'clap', 'hats-16th', 'sparkle']))
  })
})

describe('planSoundtrack', () => {
  const input = realisticSoundtrackInput(20260101)
  const plan = planSoundtrack(input)

  it('is deterministic for a seed and changes with it', () => {
    expect(JSON.stringify(planSoundtrack(input))).toBe(JSON.stringify(plan))
    const other = planSoundtrack({ ...input, seed: 987654321 })
    expect(JSON.stringify(other)).not.toBe(JSON.stringify(plan))
  })

  it('uses a tempo in range and puts a bar downbeat exactly on the finale cue', () => {
    expect(plan.bpm).toBeGreaterThanOrEqual(100)
    expect(plan.bpm).toBeLessThanOrEqual(120)
    expect(plan.anchorT).toBeCloseTo(42.2)
    expect(plan.bars.some((bar) => Math.abs(bar.start - plan.anchorT) < 1e-6)).toBe(true)
  })

  it('resolves to the tonic from the anchor bar onward', () => {
    const tonic = plan.bars.find((bar) => Math.abs(bar.start - plan.anchorT) < 1e-6)
    expect(tonic?.chord.rootPc).toBe(plan.key.rootPc)
    expect(tonic?.chord.quality).toBe('maj')
  })

  it('keeps every event inside the piece and sorted by time', () => {
    const lists = [plan.pads, plan.arp, plan.sparkle, plan.bass, plan.drums, plan.sweeps]
    for (const list of lists) {
      for (let i = 0; i < list.length; i++) {
        const event = list[i]!
        expect(event.t).toBeGreaterThanOrEqual(0)
        expect(event.t).toBeLessThan(plan.duration)
        if (i > 0) expect(event.t).toBeGreaterThanOrEqual(list[i - 1]!.t)
      }
    }
    for (const bar of plan.bars) expect(bar.start).toBeLessThan(plan.duration)
  })

  it('builds from a sparse intro to a fuller finale', () => {
    const inRange = (from: number, to: number): number => plan.drums.filter((d) => d.t >= from && d.t < to).length
    expect(inRange(0, 4)).toBeLessThan(inRange(34, 42))
    expect(plan.sceneLevels[0]).toBeLessThan(plan.sceneLevels[plan.sceneLevels.length - 1] as number)
    expect(plan.drums.some((d) => d.kind === 'crash' && Math.abs(d.t - plan.anchorT) < 1e-6)).toBe(true)
  })

  it('only plays the sparkle layer over copilot scenes', () => {
    const copilot = input.scenes.find((s) => s.id === 'copilot') as VideoScene
    expect(plan.sparkle.length).toBeGreaterThan(0)
    for (const note of plan.sparkle) {
      expect(note.t).toBeGreaterThanOrEqual(copilot.start)
      expect(note.t).toBeLessThan(copilot.end)
    }
  })

  it('has a monotonic ducking envelope with gains in 0..1', () => {
    for (let i = 1; i < plan.duck.length; i++) expect(plan.duck[i]!.t).toBeGreaterThan(plan.duck[i - 1]!.t)
    for (const point of plan.duck) {
      expect(point.gain).toBeGreaterThan(0)
      expect(point.gain).toBeLessThanOrEqual(1)
    }
  })

  it('copes with unknown scene ids, no scenes and no cues', () => {
    const odd: SoundtrackInput = {
      duration: 20,
      seed: 5,
      cues: [],
      scenes: [scene('mystery-a', 0, 10), scene('mystery-b', 10, 20)],
    }
    const oddPlan = planSoundtrack(odd)
    expect(oddPlan.anchorT).toBeCloseTo(10)
    expect(oddPlan.sceneLevels[0]).toBeLessThan(oddPlan.sceneLevels[1] as number)

    const bare = planSoundtrack({ duration: 12, seed: 1, cues: [], scenes: [] })
    expect(bare.bars.length).toBeGreaterThan(0)
    expect(bare.pads.length).toBeGreaterThan(0)
  })
})

describe('describeSoundtrack', () => {
  it('summarises sections and layers as plain data', () => {
    const input = realisticSoundtrackInput(42)
    const description = describeSoundtrack(input)
    expect(description.sections).toHaveLength(input.scenes.length)
    expect(description.key).toMatch(/major|mixolydian/)
    expect(description.chords.length).toBeGreaterThan(2)
    const copilot = description.sections.find((s) => s.id === 'copilot')
    expect(copilot?.layers).toContain('sparkle')
    const intro = description.sections[0]
    expect(intro?.layers).toEqual(['pad', 'arp'])
    expect(description.counts.cues).toBe(input.cues.length)
  })
})
