/** Plain-data shapes produced by the soundtrack planner and consumed by the WebAudio renderer. */
import type { AudioCueKind } from '../types.ts'
import type { MusicStyleId } from './styles.ts'
import type { ChordSpec, KeySignature } from './theory.ts'

export interface ResolvedCue {
  t: number
  kind: AudioCueKind
  /** 0..1 */
  intensity: number
  /** seconds (tail / sweep length) */
  duration: number
}

export interface BarPlan {
  /** Bar index relative to the anchor bar grid (may be -1 for the partial opening bar). */
  index: number
  /** seconds; may be negative for the partial opening bar */
  start: number
  chord: ChordSpec
  /** Ascending MIDI notes for the pad. */
  voicing: number[]
  bassMidi: number
}

export interface PadEvent {
  t: number
  dur: number
  notes: number[]
  /** 0..1 loudness */
  level: number
  /** 0..1 filter openness */
  brightness: number
}

export interface NoteEvent {
  t: number
  dur: number
  midi: number
  /** 0..1 */
  vel: number
  /** -1..1 */
  pan: number
}

export type DrumKind = 'kick' | 'hat' | 'openHat' | 'clap' | 'crash'

export interface DrumEvent {
  t: number
  kind: DrumKind
  vel: number
  pan: number
}

export interface SweepEvent {
  t: number
  dur: number
  /** 0..1 */
  level: number
  /** 'up' (default) is the rising scene-transition noise sweep; 'down' is the tape-rewind sweep. */
  direction?: 'up' | 'down'
  /** Seeds the jitter and noise position of a 'down' sweep so each one differs but renders stay repeatable. */
  seed?: number
}

export interface DuckPoint {
  t: number
  gain: number
}

export interface SoundtrackPlan {
  seed: number
  /** Profile archetype or dedicated cut style. */
  style: MusicStyleId
  duration: number
  bpm: number
  /** seconds per beat */
  beat: number
  /** seconds per 4/4 bar */
  barDuration: number
  /** Time (s) of the downbeat the whole piece is aligned to: the finale cue, or the last scene start. */
  anchorT: number
  key: KeySignature
  progressionId: string
  bars: BarPlan[]
  pads: PadEvent[]
  lead: NoteEvent[]
  arp: NoteEvent[]
  sparkle: NoteEvent[]
  bass: NoteEvent[]
  drums: DrumEvent[]
  sweeps: SweepEvent[]
  duck: DuckPoint[]
  cues: ResolvedCue[]
  /** Per-scene musical intensity (same order as `scenes`). */
  sceneLevels: number[]
  scenes: { id: string; start: number; end: number }[]
}

export interface SoundtrackSection {
  id: string
  start: number
  end: number
  intensity: number
  layers: string[]
}

export interface SoundtrackDescription {
  style: MusicStyleId
  mood: string
  bpm: number
  key: string
  progression: string
  chords: string[]
  anchorT: number
  sections: SoundtrackSection[]
  counts: { pads: number; lead: number; arp: number; sparkle: number; bass: number; drums: number; sweeps: number; cues: number }
}
