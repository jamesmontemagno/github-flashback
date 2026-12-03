export { renderSoundtrack, renderSoundtrackDetailed } from './render.ts'
export { scheduleSoundtrack } from './schedule.ts'
export type { DetailedSoundtrackOptions, RenderedSoundtrack } from './render.ts'
export { playSoundtrack } from './playback.ts'
export type { PlaybackOptions, SoundtrackPlayback } from './playback.ts'
export {
  activeLayers,
  buildDuckEnvelope,
  chooseTempo,
  chordAtTime,
  describeSoundtrack,
  planSoundtrack,
  resolveCues,
} from './plan.ts'
export type {
  BarPlan,
  DrumEvent,
  NoteEvent,
  PadEvent,
  ResolvedCue,
  SoundtrackDescription,
  SoundtrackPlan,
  SweepEvent,
} from './planTypes.ts'
export { measureLoudness, masterChannels, samplePeak, toDb } from './loudness.ts'
export type { MasterOptions, MasterReport } from './loudness.ts'
export { encodeWav } from './wav.ts'
export { buildChord, chooseKey, chooseProgression, midiToHz, noteName, progressionChords } from './theory.ts'
