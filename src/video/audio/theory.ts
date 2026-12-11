/** Pure music theory helpers for the generative soundtrack: pitch maths, keys, chords, voicings, progressions. */
import { pick } from '../../util/rng.ts'
import type { Rng } from '../../util/rng.ts'

export type ScaleMode = 'major' | 'mixolydian'
export type ChordQuality = 'maj' | 'maj7' | 'min' | 'dom7'

export const MAJOR_SCALE: readonly number[] = [0, 2, 4, 5, 7, 9, 11]
export const MIXOLYDIAN_SCALE: readonly number[] = [0, 2, 4, 5, 7, 9, 10]
export const MAJOR_PENTATONIC: readonly number[] = [0, 2, 4, 7, 9]

const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const

/** Friendly, bright-sounding keys that sit well for bass and pad registers (pitch classes). */
const KEY_ROOTS: readonly number[] = [0, 2, 3, 4, 5, 7, 9, 10]

export function midiToHz(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12)
}

export function mod12(n: number): number {
  return ((n % 12) + 12) % 12
}

export function noteName(pitchClass: number): string {
  return NOTE_NAMES[mod12(pitchClass)] as string
}

export function scaleIntervals(mode: ScaleMode): readonly number[] {
  return mode === 'major' ? MAJOR_SCALE : MIXOLYDIAN_SCALE
}

/** Every note of a scale/interval set between low and high (inclusive MIDI numbers), ascending. */
export function notesInRange(
  rootPc: number,
  intervals: readonly number[],
  lowMidi: number,
  highMidi: number,
): number[] {
  const pcs = new Set(intervals.map((i) => mod12(rootPc + i)))
  const out: number[] = []
  for (let m = Math.ceil(lowMidi); m <= highMidi; m++) {
    if (pcs.has(mod12(m))) out.push(m)
  }
  return out
}

export interface KeySignature {
  rootPc: number
  mode: ScaleMode
  /** e.g. "Eb major" */
  name: string
}

export interface ChordSpec {
  /** e.g. "Dadd9", "Bm7", "A7" */
  symbol: string
  rootPc: number
  quality: ChordQuality
  /** Chord tone offsets above the root within one octave, ascending (e.g. [0, 4, 7] + colour tone). */
  tones: readonly number[]
}

const QUALITY_TONES: Record<ChordQuality, readonly number[]> = {
  maj: [0, 2, 4, 7], // add9
  maj7: [0, 4, 7, 11],
  min: [0, 3, 7, 10], // m7
  dom7: [0, 4, 7, 10],
}

const QUALITY_SUFFIX: Record<ChordQuality, string> = { maj: 'add9', maj7: 'maj7', min: 'm7', dom7: '7' }

export function buildChord(rootPc: number, quality: ChordQuality): ChordSpec {
  const pc = mod12(rootPc)
  return { symbol: `${noteName(pc)}${QUALITY_SUFFIX[quality]}`, rootPc: pc, quality, tones: QUALITY_TONES[quality] }
}

export function chordPitchClasses(chord: ChordSpec): number[] {
  return chord.tones.map((t) => mod12(chord.rootPc + t))
}

interface ProgressionStep {
  /** semitones above the key root */
  semis: number
  quality: ChordQuality
}

export interface ProgressionTemplate {
  id: string
  mode: ScaleMode
  /** Always starts on the tonic so the final cadence can resolve to I. */
  steps: readonly ProgressionStep[]
}

export const PROGRESSIONS: readonly ProgressionTemplate[] = [
  {
    id: 'anthem',
    mode: 'major',
    steps: [
      { semis: 0, quality: 'maj' },
      { semis: 9, quality: 'min' },
      { semis: 5, quality: 'maj' },
      { semis: 7, quality: 'dom7' },
    ],
  },
  {
    id: 'uplift',
    mode: 'major',
    steps: [
      { semis: 0, quality: 'maj' },
      { semis: 7, quality: 'maj' },
      { semis: 9, quality: 'min' },
      { semis: 5, quality: 'maj' },
    ],
  },
  {
    id: 'glow',
    mode: 'major',
    steps: [
      { semis: 0, quality: 'maj' },
      { semis: 5, quality: 'maj' },
      { semis: 9, quality: 'min' },
      { semis: 7, quality: 'dom7' },
    ],
  },
  {
    id: 'bright',
    mode: 'major',
    steps: [
      { semis: 0, quality: 'maj' },
      { semis: 4, quality: 'min' },
      { semis: 5, quality: 'maj' },
      { semis: 7, quality: 'dom7' },
    ],
  },
  {
    id: 'sunrise',
    mode: 'mixolydian',
    steps: [
      { semis: 0, quality: 'maj' },
      { semis: 10, quality: 'maj' },
      { semis: 5, quality: 'maj' },
      { semis: 10, quality: 'maj' },
    ],
  },
  {
    id: 'drive',
    mode: 'mixolydian',
    steps: [
      { semis: 0, quality: 'maj' },
      { semis: 10, quality: 'maj' },
      { semis: 5, quality: 'maj' },
      { semis: 0, quality: 'maj' },
    ],
  },
  {
    id: 'sunset',
    mode: 'major',
    steps: [
      { semis: 0, quality: 'maj7' },
      { semis: 4, quality: 'min' },
      { semis: 9, quality: 'min' },
      { semis: 5, quality: 'maj7' },
      { semis: 0, quality: 'maj' },
      { semis: 2, quality: 'min' },
      { semis: 5, quality: 'maj7' },
      { semis: 7, quality: 'dom7' },
    ],
  },
  {
    id: 'skyline',
    mode: 'mixolydian',
    steps: [
      { semis: 0, quality: 'maj' },
      { semis: 7, quality: 'min' },
      { semis: 8, quality: 'maj7' },
      { semis: 10, quality: 'maj' },
    ],
  },
  {
    // I - iii - vi - ii: soft and reflective (lo-fi / late night styles).
    id: 'nocturne',
    mode: 'major',
    steps: [
      { semis: 0, quality: 'maj' },
      { semis: 4, quality: 'min' },
      { semis: 9, quality: 'min' },
      { semis: 2, quality: 'min' },
    ],
  },
  {
    // I - IV - bVI - bVII: cinematic, heroic lift. The borrowed bVI-bVII climb lands on I at every phrase
    // start and at the anchor, instead of sitting on I for two bars before the finale.
    id: 'heroic',
    mode: 'mixolydian',
    steps: [
      { semis: 0, quality: 'maj' },
      { semis: 5, quality: 'maj' },
      { semis: 8, quality: 'maj' },
      { semis: 10, quality: 'maj' },
    ],
  },
]

export function chooseKey(rng: Rng, mode: ScaleMode): KeySignature {
  const rootPc = pick(rng, KEY_ROOTS)
  return { rootPc, mode, name: `${noteName(rootPc)} ${mode}` }
}

/** Picks a progression, optionally limited to `ids` (unknown ids are ignored; an empty match falls back to all). */
export function chooseProgression(rng: Rng, ids?: readonly string[]): ProgressionTemplate {
  const allowed = ids ? PROGRESSIONS.filter((p) => ids.includes(p.id)) : []
  return pick(rng, allowed.length > 0 ? allowed : PROGRESSIONS.slice(0, 6))
}

/** Chords of a progression resolved against a key. */
export function progressionChords(template: ProgressionTemplate, key: KeySignature): ChordSpec[] {
  return template.steps.map((s) => buildChord(key.rootPc + s.semis, s.quality))
}

/** The tonic chord (used for the final resolution and the finale stinger). */
export function tonicChord(key: KeySignature): ChordSpec {
  return buildChord(key.rootPc, 'maj')
}

/**
 * Smooth pad voicing: pick one note per chord tone inside [low, high], staying close to the previous voicing.
 * Returns ascending MIDI notes.
 */
export function voiceChord(chord: ChordSpec, previous: readonly number[] | null, low = 53, high = 76): number[] {
  const target = previous && previous.length > 0 ? previous.reduce((a, b) => a + b, 0) / previous.length : 62
  const notes = chordPitchClasses(chord).map((pc) => {
    let best = -1
    let bestDist = Infinity
    for (let m = low; m <= high; m++) {
      if (mod12(m) !== pc) continue
      const d = Math.abs(m - target)
      if (d < bestDist) {
        bestDist = d
        best = m
      }
    }
    return best
  })
  return notes.sort((a, b) => a - b)
}

/** Bass root for a chord, kept within D2..C#3 (MIDI 38..49) so it stays audible on small speakers. */
export function bassMidi(rootPc: number): number {
  return 38 + mod12(mod12(rootPc) - 38)
}

/** An ascending ladder of chord tones starting around middle-high register, for arpeggios. */
export function chordLadder(chord: ChordSpec, count = 8, lowMidi = 64): number[] {
  const base = lowMidi + mod12(chord.rootPc - lowMidi)
  const n = chord.tones.length
  const out: number[] = []
  for (let j = 0; j < count; j++) {
    out.push(base + (chord.tones[j % n] as number) + 12 * Math.floor(j / n))
  }
  return out
}

/** Pentatonic scale degree for 0..1, spanning two octaves from `lowMidi`. Used for pitched UI ticks. */
export function pentatonicStep(key: KeySignature, amount: number, lowMidi = 72): number {
  const notes = notesInRange(key.rootPc, MAJOR_PENTATONIC, lowMidi, lowMidi + 24)
  const idx = Math.min(notes.length - 1, Math.max(0, Math.round(amount * (notes.length - 1))))
  return notes[idx] as number
}
