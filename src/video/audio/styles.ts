/**
 * Profile archetypes and dedicated film cuts steer the soundtrack (tempo, harmony, groove, and energy) while
 * the seed still picks the key, melody, and exact pattern, so two people with the same archetype get different songs.
 */
import type { ArchetypeId } from '../../stats/types.ts'

export type MusicStyleId = ArchetypeId | 'default' | 'city-drive' | 'victory-lap' | 'afterglow'

export interface MusicStyle {
  id: MusicStyleId
  /** Short description, surfaced in soundtrack descriptions/diagnostics. */
  mood: string
  tempo: { min: number; max: number }
  /** Progression ids from theory.ts PROGRESSIONS the seed may choose from. */
  progressions: readonly string[]
  /** Indices into motif.ts BASS_RHYTHMS the seed may choose from. */
  bassRhythms: readonly number[]
  /** 0..0.5 of a 16th step: delays off-beat 16ths for a shuffled feel (below ~0.1 is inaudible, 0.33 = triplet). */
  swing: number
  /** Added to the scene intensity curve (clamped), shifting when layers enter. */
  energy: number
  /** Laid-back half-time groove: backbeat clap on beat 3 only, kick on 1 plus a pickup on the and-of-3. */
  halfTime: boolean
  /** Lowest MIDI note of the arpeggio ladder (default 60). */
  arpLow: number
  timbre: MusicTimbre
}

/** Sound-design knobs read by the renderer (the planner ignores them). */
export interface MusicTimbre {
  /** Arpeggio pluck oscillator: saw = classic synth, square = hollow/chip, triangle = soft keys. */
  arpWave: 'sawtooth' | 'square' | 'triangle'
  /** Multiplier on pad and pluck filter cutoffs (<1 darker, >1 brighter). */
  tone: number
  /** Multiplier on the reverb return level (<1 drier, >1 more spacious). */
  reverb: number
}

const timbre = (arpWave: MusicTimbre['arpWave'], tone: number, reverb: number): MusicTimbre => ({ arpWave, tone, reverb })

const DEFAULT_PROGRESSIONS = ['anthem', 'uplift', 'glow', 'bright', 'sunrise', 'drive', 'sunset'] as const
const ALL_RHYTHMS = [0, 1, 2, 3] as const

export const MUSIC_STYLES: Readonly<Record<MusicStyleId, MusicStyle>> = {
  default: {
    id: 'default',
    mood: 'upbeat',
    tempo: { min: 100, max: 120 },
    progressions: DEFAULT_PROGRESSIONS,
    bassRhythms: ALL_RHYTHMS,
    swing: 0,
    energy: 0,
    halfTime: false,
    arpLow: 60,
    timbre: timbre('sawtooth', 1, 1),
  },
  'city-drive': {
    id: 'city-drive',
    mood: 'neon skyline and rolling octaves',
    tempo: { min: 108, max: 116 },
    progressions: ['skyline', 'drive'],
    bassRhythms: [3],
    swing: 0,
    energy: 0.06,
    halfTime: false,
    arpLow: 56,
    timbre: timbre('sawtooth', 0.88, 1.15),
  },
  'victory-lap': {
    id: 'victory-lap',
    mood: 'bright closing-credits anthem',
    tempo: { min: 118, max: 124 },
    progressions: ['uplift', 'heroic'],
    bassRhythms: [1, 3],
    swing: 0.03,
    energy: 0.08,
    halfTime: false,
    arpLow: 60,
    timbre: timbre('square', 0.94, 1.12),
  },
  afterglow: {
    id: 'afterglow',
    mood: 'violet twilight and glassy keys',
    tempo: { min: 98, max: 106 },
    progressions: ['glow', 'nocturne'],
    bassRhythms: [2],
    swing: 0.14,
    energy: 0,
    halfTime: true,
    arpLow: 57,
    timbre: timbre('triangle', 0.8, 1.3),
  },
  'weekend-warrior': {
    id: 'weekend-warrior',
    mood: 'bright and bouncy',
    tempo: { min: 116, max: 124 },
    progressions: ['bright', 'uplift'],
    bassRhythms: [2],
    swing: 0,
    energy: 0.06,
    halfTime: false,
    arpLow: 62,
    timbre: timbre('square', 1.1, 0.9),
  },
  'the-closer': {
    id: 'the-closer',
    mood: 'driving and punchy',
    tempo: { min: 118, max: 126 },
    progressions: ['drive', 'anthem'],
    bassRhythms: [1],
    swing: 0,
    energy: 0.1,
    halfTime: false,
    arpLow: 60,
    timbre: timbre('sawtooth', 1.2, 0.75),
  },
  'the-reviewer': {
    id: 'the-reviewer',
    mood: 'thoughtful and focused',
    tempo: { min: 96, max: 106 },
    progressions: ['nocturne', 'glow'],
    bassRhythms: [0],
    swing: 0.1,
    energy: -0.06,
    halfTime: false,
    arpLow: 62,
    timbre: timbre('triangle', 0.85, 1.15),
  },
  conversationalist: {
    id: 'conversationalist',
    mood: 'warm and swingy',
    tempo: { min: 100, max: 110 },
    progressions: ['uplift', 'glow'],
    bassRhythms: [2],
    swing: 0.22,
    energy: 0,
    halfTime: false,
    arpLow: 62,
    timbre: timbre('sawtooth', 0.9, 1),
  },
  'daily-driver': {
    id: 'daily-driver',
    mood: 'sunset cruise with a steady pulse',
    tempo: { min: 104, max: 112 },
    progressions: ['anthem', 'sunset'],
    bassRhythms: [3],
    swing: 0,
    energy: 0.04,
    halfTime: false,
    arpLow: 60,
    timbre: timbre('sawtooth', 0.93, 1.1),
  },
  polyglot: {
    id: 'polyglot',
    mood: 'eclectic and colourful',
    tempo: { min: 104, max: 116 },
    progressions: ['sunrise', 'heroic'],
    bassRhythms: [2],
    swing: 0.12,
    energy: 0.02,
    halfTime: false,
    arpLow: 62,
    timbre: timbre('square', 1, 1.1),
  },
  'open-source-wanderer': {
    id: 'open-source-wanderer',
    mood: 'dreamy and wandering',
    tempo: { min: 92, max: 104 },
    progressions: ['sunrise', 'nocturne'],
    bassRhythms: [1],
    swing: 0.14,
    energy: -0.05,
    halfTime: true,
    arpLow: 62,
    timbre: timbre('triangle', 0.9, 1.5),
  },
  'the-pioneer': {
    id: 'the-pioneer',
    mood: 'epic and heroic',
    tempo: { min: 112, max: 122 },
    progressions: ['heroic', 'anthem'],
    bassRhythms: [1],
    swing: 0,
    energy: 0.08,
    halfTime: false,
    arpLow: 60,
    timbre: timbre('sawtooth', 1.15, 1.35),
  },
  'the-maintainer': {
    id: 'the-maintainer',
    mood: 'calm and dependable',
    tempo: { min: 98, max: 108 },
    progressions: ['glow', 'anthem'],
    bassRhythms: [0],
    swing: 0,
    energy: -0.04,
    halfTime: false,
    arpLow: 60,
    timbre: timbre('sawtooth', 0.85, 1.05),
  },
  'steady-builder': {
    id: 'steady-builder',
    mood: 'lo-fi and chill',
    tempo: { min: 86, max: 96 },
    progressions: ['nocturne', 'glow'],
    bassRhythms: [0, 2],
    swing: 0.26,
    energy: -0.1,
    halfTime: true,
    arpLow: 57,
    timbre: timbre('triangle', 0.7, 1.2),
  },
}

export function musicStyle(id: MusicStyleId | undefined): MusicStyle {
  return id && Object.hasOwn(MUSIC_STYLES, id) ? MUSIC_STYLES[id] : MUSIC_STYLES.default
}
