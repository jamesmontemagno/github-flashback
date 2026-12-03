/** Pure pitch selection for cue sounds (kept separate from WebAudio so it is unit-testable). */
import { MAJOR_PENTATONIC, bassMidi, chordLadder, notesInRange, pentatonicStep, tonicChord, voiceChord } from './theory.ts'
import type { ChordSpec, KeySignature } from './theory.ts'

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n))

/** Short UI tick: higher intensity -> higher note of the key's pentatonic scale (two octaves from C5-ish). */
export function tickMidi(key: KeySignature, intensity: number): number {
  return pentatonicStep(key, clamp01(intensity), 72)
}

/** Bell note: a chord tone of the current chord; intensity picks how high it rings. */
export function chimeMidi(chord: ChordSpec, intensity: number): number {
  const ladder = chordLadder(chord, 7, 72)
  return ladder[Math.round(clamp01(intensity) * (ladder.length - 1))] as number
}

/** Ascending run of chord tones for the Copilot sparkle arpeggio. */
export function sparkleMidis(chord: ChordSpec, count = 7): number[] {
  return chordLadder(chord, Math.max(1, count), 74)
}

export interface FinaleVoicing {
  /** Chord body (tonic add9), low-mid register. */
  chord: number[]
  /** Root of the tonic in the bass register, for the sub tail. */
  sub: number
  /** Glassy ascending bells above the chord. */
  bells: number[]
}

export function finaleVoicing(key: KeySignature): FinaleVoicing {
  const chord = tonicChord(key)
  const body = voiceChord(chord, null, 52, 74)
  const bells = chordLadder(chord, 6, 79)
  return { chord: body, sub: bassMidi(chord.rootPc), bells }
}

/** Every pentatonic pitch available in the tick range, for tests and the harness. */
export function tickScale(key: KeySignature): number[] {
  return notesInRange(key.rootPc, MAJOR_PENTATONIC, 72, 96)
}
