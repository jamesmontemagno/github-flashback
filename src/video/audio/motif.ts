/** Seeded rhythmic/melodic patterns (pure): the arpeggio motif and bass rhythm that repeat every bar. */
import { pick } from '../../util/rng.ts'
import type { Rng } from '../../util/rng.ts'

export const STEPS_PER_BAR = 16

export interface Motif {
  /** Index into the chord ladder for each 16th step. */
  ladderIndex: number[]
  /** Lower = more essential. A step plays when priority <= current density. */
  priority: number[]
}

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n))

/** Build a 16-step arpeggio motif: a 4-note cell, answered a step higher, with 16th-note filler tones. */
export function buildMotif(rng: Rng): Motif {
  const cellShapes: readonly (readonly number[])[] = [
    [0, 2, 1, 3],
    [0, 1, 2, 1],
    [2, 0, 1, 3],
    [0, 2, 3, 2],
  ]
  const cell = pick(rng, cellShapes)
  const lift = pick(rng, [1, 2, 2])
  const ladderIndex = new Array<number>(STEPS_PER_BAR).fill(0)
  const priority = new Array<number>(STEPS_PER_BAR).fill(1)
  for (let slot = 0; slot < 8; slot++) {
    const step = slot * 2
    const base = cell[slot % 4] as number
    const idx = clamp(base + (slot >= 4 ? lift : 0), 0, 7)
    ladderIndex[step] = idx
    priority[step] = step % 4 === 0 ? 0 : 0.4 + (rng() - 0.5) * 0.08
  }
  for (let step = 1; step < STEPS_PER_BAR; step += 2) {
    const prev = ladderIndex[step - 1] as number
    ladderIndex[step] = clamp(prev + (rng() < 0.5 ? 1 : -1), 0, 7)
    priority[step] = 0.72 + rng() * 0.24
  }
  return { ladderIndex, priority }
}

/** [16th step, pad voice, length in 16ths]. Leave the third bar open for the arpeggio to answer. */
export const DRIVE_HOOK = [
  [[0, 1, 5], [6, 2, 2], [8, 3, 6]],
  [[0, 2, 7], [10, 1, 4]],
  [],
  [[2, 0, 3], [6, 1, 2], [8, 2, 6]],
] as const

const OCTAVE_PULSE = [0, 1, 0.15, 1, 0.1, 1, 0.32, 1, 0, 1, 0.15, 1, 0.1, 1, 0.35, 1]

/** Candidate bass rhythms: priority per 16th step (1 = never). */
const BASS_RHYTHMS: readonly (readonly number[])[] = [
  // offbeat bounce (house)
  [0.6, 1, 0, 1, 1, 1, 0.05, 1, 0.7, 1, 0.1, 1, 1, 1, 0.45, 1],
  // rolling eighths
  [0.1, 1, 0.3, 1, 0.2, 1, 0.35, 1, 0.1, 1, 0.3, 1, 0.2, 1, 0.5, 1],
  // syncopated
  [0, 1, 1, 0.2, 1, 1, 0.1, 1, 0.5, 1, 0.15, 1, 0.3, 1, 0.45, 1],
  OCTAVE_PULSE,
]

export interface BassStep {
  priority: number
  /** semitone offset applied to the chord root (0, +12 octave, +7 fifth) */
  interval: number
}

export function buildBassPattern(rng: Rng, rhythms?: readonly number[]): BassStep[] {
  const allowed = (rhythms ?? []).map((i) => BASS_RHYTHMS[i]).filter((r): r is readonly number[] => r !== undefined)
  const rhythm = pick(rng, allowed.length > 0 ? allowed : BASS_RHYTHMS)
  return rhythm.map((priority, step) => {
    if (rhythm === OCTAVE_PULSE) return { priority, interval: step % 4 === 2 ? 12 : 0 }
    const roll = rng()
    const interval = step >= 8 && roll < 0.28 ? 12 : step === 14 && roll > 0.8 ? 7 : 0
    return { priority, interval }
  })
}

/** 16th steps that carry a sparkle note for the Copilot chapter. */
export const SPARKLE_STEPS: readonly number[] = [1, 3, 6, 9, 11, 14]
