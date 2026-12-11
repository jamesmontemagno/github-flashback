/**
 * Soundtrack planner (pure): turns { seed, scenes, cues, duration } into plain note/drum/FX events.
 * No WebAudio in here, so it is deterministic and unit-testable. The renderer just plays this plan.
 */
import { mulberry32 } from '../../util/rng.ts'
import type { Rng } from '../../util/rng.ts'
import type { AudioCue, AudioCueKind, SoundtrackInput } from '../types.ts'
import { intensityAt, sceneAt, sceneIntensities } from './intensity.ts'
import { DRIVE_HOOK, SPARKLE_STEPS, STEPS_PER_BAR, buildBassPattern, buildMotif } from './motif.ts'
import type {
  BarPlan,
  DrumEvent,
  DuckPoint,
  NoteEvent,
  PadEvent,
  ResolvedCue,
  SoundtrackDescription,
  SoundtrackPlan,
  SweepEvent,
} from './planTypes.ts'
import {
  bassMidi,
  buildChord,
  chooseKey,
  chooseProgression,
  chordLadder,
  progressionChords,
  tonicChord,
  voiceChord,
} from './theory.ts'
import type { ChordSpec } from './theory.ts'
import { musicStyle } from './styles.ts'
import type { MusicStyle } from './styles.ts'

/** Intensity thresholds at which layers enter. */
export const LAYER = {
  bass: 0.32,
  kickHalf: 0.3,
  kickFull: 0.45,
  lead: 0.46,
  hatOffbeat: 0.38,
  hatOpen: 0.5,
  fill: 0.55,
  clap: 0.6,
  hat16: 0.7,
} as const

export const TEMPO_RANGE = { min: 100, max: 120 } as const

export const DEFAULT_CUE_DURATION: Readonly<Record<AudioCueKind, number>> = {
  whoosh: 0.9,
  rewind: 0.5,
  latch: 0.22,
  shutter: 0.66,
  hit: 1.6,
  tick: 0.1,
  chime: 1.8,
  sparkle: 1.1,
  riser: 2,
  pop: 0.15,
  finale: 4,
}

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n))
const mod = (n: number, m: number): number => ((n % m) + m) % m

/** Independent seeded stream per musical layer, so tweaking one layer never reshuffles another. */
export function layerStream(seed: number, salt: number): Rng {
  return mulberry32((seed ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0)
}

export function resolveCues(cues: readonly AudioCue[], duration: number): ResolvedCue[] {
  return cues
    .filter((c) => Number.isFinite(c.t) && c.t >= 0 && c.t < duration)
    .map((c) => ({
      t: c.t,
      kind: c.kind,
      intensity: clamp(c.intensity ?? 0.7, 0, 1),
      duration: c.duration !== undefined && c.duration > 0 ? c.duration : DEFAULT_CUE_DURATION[c.kind],
    }))
    .sort((a, b) => a.t - b.t)
}

/** The big downbeat the piece is aligned to: first finale cue, else start of the last scene, else 88% in. */
export function findAnchor(
  cues: readonly ResolvedCue[],
  scenes: readonly { start: number }[],
  duration: number,
): number {
  const finale = cues.find((c) => c.kind === 'finale')
  if (finale) return finale.t
  const last = scenes[scenes.length - 1]
  if (last && last.start > 0.5) return last.start
  return duration * 0.88
}

/** Distance in beats (0..0.5) from `dt` seconds to the nearest beat. */
export function beatPhaseError(dt: number, beat: number): number {
  const x = dt / beat
  return Math.abs(x - Math.round(x))
}

/**
 * Tempo from the seed, nudged toward whichever tempo in the style's range lands scene cuts closest to beats
 * (measured against the anchor downbeat), so musical changes line up with visual ones.
 */
export function chooseTempo(
  seed: number,
  sceneStarts: readonly number[],
  anchorT: number,
  range: { min: number; max: number } = TEMPO_RANGE,
): number {
  const rng = layerStream(seed, 0)
  let best: number = range.min
  let bestScore = Infinity
  for (let bpm = range.min; bpm <= range.max; bpm++) {
    const beat = 60 / bpm
    const jitter = rng()
    let err = 0
    for (const start of sceneStarts) err += beatPhaseError(start - anchorT, beat)
    const score = (sceneStarts.length > 0 ? err / sceneStarts.length : 0) + jitter * 0.09
    if (score < bestScore) {
      bestScore = score
      best = bpm
    }
  }
  return best
}

export interface DuckHit {
  t: number
  /** gain at the bottom of the dip, 0..1 */
  trough: number
}

/** Breakpoints (linear ramps) for the sidechain-style ducking bus; times are strictly increasing. */
export function buildDuckEnvelope(hits: readonly DuckHit[], release: number): DuckPoint[] {
  const points: DuckPoint[] = []
  let lastT = -Infinity
  for (const hit of [...hits].sort((a, b) => a.t - b.t)) {
    const pre = hit.t - 0.004
    const low = hit.t + 0.012
    const up = hit.t + Math.max(0.05, release)
    if (pre <= lastT) continue
    points.push({ t: Math.max(0, pre), gain: 1 }, { t: low, gain: hit.trough }, { t: up, gain: 1 })
    lastT = up
  }
  return points
}

export function activeLayers(intensity: number, copilot = false): string[] {
  const layers = ['pad', 'arp']
  if (intensity >= LAYER.bass) layers.push('bass')
  if (intensity >= LAYER.kickHalf) layers.push(intensity >= LAYER.kickFull ? 'kick' : 'kick-half')
  if (intensity >= LAYER.hatOffbeat) layers.push('hats')
  if (intensity >= LAYER.clap) layers.push('clap')
  if (intensity >= LAYER.hat16) layers.push('hats-16th')
  if (copilot) layers.push('sparkle')
  return layers
}

const isCopilot = (id: string): boolean => id.toLowerCase().includes('copilot')

export function planSoundtrack(input: SoundtrackInput): SoundtrackPlan {
  const duration = Math.max(1, input.duration)
  const scenes = [...input.scenes].sort((a, b) => a.start - b.start)
  const style = musicStyle(input.style)
  const sceneLevels = sceneIntensities(scenes)
  const baseIntensity = (t: number): number => intensityAt(scenes, sceneLevels, t)
  const intensity = (t: number): number => clamp(baseIntensity(t) + style.energy, 0, 1)
  const cues = resolveCues(input.cues, duration)
  const anchorT = findAnchor(cues, scenes, duration)

  const bpm = chooseTempo(
    input.seed,
    scenes.slice(1).map((s) => s.start),
    anchorT,
    style.tempo,
  )
  const beat = 60 / bpm
  const barDuration = beat * 4
  const stepDur = beat / 4

  const template = chooseProgression(layerStream(input.seed, 1), style.progressions)
  const key = chooseKey(layerStream(input.seed, 2), template.mode)
  const chords = progressionChords(template, key)
  const tonic = tonicChord(key)

  // Bar grid aligned so the anchor lands exactly on a downbeat.
  const origin = mod(anchorT, barDuration)
  const firstBar = origin > 1e-6 ? -1 : 0
  const anchorBar = Math.round((anchorT - origin) / barDuration)

  const bars: BarPlan[] = []
  let previousVoicing: number[] | null = null
  for (let k = firstBar; ; k++) {
    const start = origin + k * barDuration
    if (start >= duration) break
    const chord: ChordSpec = k >= anchorBar ? tonic : (chords[mod(k - anchorBar, chords.length)] as ChordSpec)
    const voicing = voiceChord(chord, previousVoicing)
    previousVoicing = voicing
    bars.push({ index: k, start, chord, voicing, bassMidi: bassMidi(chord.rootPc) })
  }

  const motif = buildMotif(layerStream(input.seed, 3))
  const bassPattern = buildBassPattern(layerStream(input.seed, 4), style.bassRhythms)
  const rngDrums = layerStream(input.seed, 5)
  const rngHuman = layerStream(input.seed, 6)
  const rngSparkle = layerStream(input.seed, 7)

  const pads: PadEvent[] = []
  const lead: NoteEvent[] = []
  const arp: NoteEvent[] = []
  const sparkle: NoteEvent[] = []
  const bass: NoteEvent[] = []
  const drums: DrumEvent[] = []

  const opening = cues.find((c) => c.kind === 'latch' || c.kind === 'shutter')
  const playAt = opening ? opening.t + 0.12 : 0
  const hasFinale = cues.some((c) => c.kind === 'finale')
  const breakStart = anchorT > 8 * beat ? anchorT - 2 * beat : anchorT
  const eps = 1e-6

  for (const bar of bars) {
    // Sustain the last chord under the closing shot rather than starting another loop over the stinger.
    const finale = hasFinale && bar.index === anchorBar
    const barEnd = finale ? duration : bar.start + barDuration
    const padStart = Math.max(0, bar.start)
    if (barEnd - padStart >= 0.25) {
      const level = intensity((padStart + barEnd) / 2)
      pads.push({
        t: padStart,
        dur: barEnd - padStart + (finale ? 0 : 0.5),
        notes: bar.voicing,
        level: 0.7 + 0.3 * level,
        brightness: level,
      })
    }

    if (finale) break

    const ladder = chordLadder(bar.chord, 8, style.arpLow)
    const sparkleLadder = chordLadder(bar.chord, 7, 67)
    const phraseBar = mod(bar.index - anchorBar, DRIVE_HOOK.length)
    const bassSteps: { t: number; step: number }[] = []

    // Follow the moving pad voices an octave up. The same hook reharmonizes in each seeded score.
    let hasLead = false
    for (const [step, voice, length] of DRIVE_HOOK[phraseBar]) {
      const t = bar.start + step * stepDur
      const level = intensity(t)
      const dur = Math.min(length * stepDur, breakStart - t)
      if (t < playAt || level < LAYER.lead || dur < stepDur) continue
      lead.push({ t, dur, midi: bar.voicing[voice] + 12, vel: 0.52 + 0.32 * level, pan: phraseBar === 1 ? 0.14 : -0.12 })
      hasLead = true
    }
    for (let s = 0; s < STEPS_PER_BAR; s++) {
      const t = bar.start + s * stepDur + (s % 2 === 1 ? style.swing * stepDur : 0)
      if (t < playAt - eps || t >= duration) continue
      const i = opening && t < scenes[0]?.end ? Math.max(0.34, intensity(t)) : intensity(t)
      const inBreak = t >= breakStart - eps && t < anchorT - eps
      const beatStep = s % 4 === 0
      const beatIndex = Math.floor(s / 4)

      // Pull the plucks back under the hook; save the sixteenth-note fills for its rests.
      const density = Math.min(hasLead ? 0.65 : 0.89, 0.1 + i)
      if (!inBreak && motif.priority[s] <= density) {
        const idx = motif.ladderIndex[s]
        const vel = (beatStep ? 0.8 : 0.6) * (0.5 + 0.5 * i) * (0.9 + rngHuman() * 0.2) * (hasLead ? 0.58 : 1)
        const pan = clamp((idx / 7) * 1.1 - 0.55 + (rngHuman() - 0.5) * 0.2, -0.8, 0.8)
        const tt = Math.max(playAt, t + (rngHuman() - 0.5) * 0.008)
        if (tt < duration) arp.push({ t: tt, dur: stepDur * (beatStep ? 2.4 : 1.6), midi: ladder[idx], vel, pan })
      }

      // Priority 1 is a rest, even at peak intensity.
      if (i >= LAYER.bass && !inBreak && bassPattern[s].priority < Math.min(1, 0.25 + (i - LAYER.bass) * 1.3)) {
        bassSteps.push({ t, step: s })
      }

      if (!inBreak) {
        const full = i >= LAYER.kickFull && !style.halfTime
        // Half-time: once the backbeat clap owns beat 3, the kick moves off it to a pickup on the and-of-3.
        const backbeat = style.halfTime && i >= LAYER.kickFull
        if (beatStep && (full || (i >= LAYER.kickHalf && beatIndex % 2 === 0)) && !(backbeat && s === 8)) {
          drums.push({ t, kind: 'kick', vel: (beatIndex === 0 ? 0.95 : 0.85) + 0.05 * i, pan: 0 })
        }
        if (backbeat && s === 10) drums.push({ t, kind: 'kick', vel: 0.72 + 0.05 * i, pan: 0 })
        if (i >= LAYER.hatOffbeat && s % 4 === 2) {
          drums.push({
            t,
            kind: i >= LAYER.hatOpen ? 'openHat' : 'hat',
            vel: 0.45 + rngDrums() * 0.1,
            pan: 0.25 + rngDrums() * 0.2,
          })
        }
        if (i >= LAYER.hat16 && s % 2 === 1) {
          drums.push({
            t,
            kind: 'hat',
            vel: (s % 4 === 1 ? 0.2 : 0.3) * (0.8 + rngDrums() * 0.4),
            pan: (rngDrums() - 0.5) * 0.6,
          })
        }
        if (style.halfTime ? backbeat && s === 8 : i >= LAYER.clap && s % 8 === 4) {
          drums.push({ t, kind: 'clap', vel: 0.55 + 0.2 * i, pan: 0 })
        }
        if (phraseBar === 3 && i >= LAYER.fill && i < LAYER.hat16 && s >= 12) {
          drums.push({ t, kind: 'hat', vel: 0.22 + (s - 12) * 0.1, pan: (rngDrums() - 0.5) * 0.4 })
        }
      } else if (t >= anchorT - beat - eps) {
        // Hat roll into the downbeat while kick and bass drop out.
        drums.push({ t, kind: 'hat', vel: 0.3 + 0.18 * (s % 4), pan: (rngDrums() - 0.5) * 0.4 })
      }

      const scene = sceneAt(scenes, t)
      if (!inBreak && scene && isCopilot(scene.id) && SPARKLE_STEPS.includes(s)) {
        const idx = mod(s * 3 + bar.index, sparkleLadder.length)
        sparkle.push({
          t,
          dur: 0.3,
          midi: sparkleLadder[idx] as number,
          vel: 0.3 + rngSparkle() * 0.2,
          pan: s % 2 === 0 ? -0.55 : 0.55,
        })
      }
    }

    bassSteps.forEach((entry, n) => {
      const next = bassSteps[n + 1]
      const gapSteps = next ? Math.round((next.t - entry.t) / stepDur) : STEPS_PER_BAR - entry.step
      const interval = (bassPattern[entry.step] as { interval: number }).interval
      bass.push({
        t: entry.t,
        dur: Math.min(gapSteps, 3) * stepDur * 0.9,
        midi: bar.bassMidi + interval,
        vel: 0.85,
        pan: 0,
      })
    })
  }

  if (anchorT < duration - 0.5) {
    drums.push({ t: anchorT, kind: 'crash', vel: 1, pan: 0 }, { t: anchorT, kind: 'clap', vel: 0.9, pan: 0 })
  }

  const sweeps: SweepEvent[] = []
  scenes.forEach((scene, idx) => {
    if (idx === 0) return
    const previous = scenes[idx - 1]
    if (!previous) return
    const dur = Math.min(beat * 4, (previous.end - previous.start) * 0.5)
    if (dur < 0.5) return
    sweeps.push({ t: Math.max(0, scene.start - dur), dur, level: 0.5 + 0.5 * (sceneLevels[idx] as number) })
  })

  const kicks = drums.filter((d) => d.kind === 'kick')
  const duck = buildDuckEnvelope(
    kicks.map((k) => ({ t: k.t, trough: clamp(0.82 - 0.4 * intensity(k.t), 0.4, 0.85) })),
    beat * 0.42,
  )

  const byTime = <T extends { t: number }>(a: T, b: T): number => a.t - b.t
  return {
    seed: input.seed,
    style: style.id,
    duration,
    bpm,
    beat,
    barDuration,
    anchorT,
    key,
    progressionId: template.id,
    bars,
    pads: pads.sort(byTime),
    lead: lead.sort(byTime),
    arp: arp.sort(byTime),
    sparkle: sparkle.sort(byTime),
    bass: bass.sort(byTime),
    drums: drums.sort(byTime),
    sweeps: sweeps.sort(byTime),
    duck,
    cues,
    sceneLevels,
    scenes: scenes.map((s) => ({ id: s.id, start: s.start, end: s.end })),
  }
}

export function chordAtTime(plan: SoundtrackPlan, t: number): ChordSpec {
  let current: BarPlan | undefined = plan.bars[0]
  for (const bar of plan.bars) {
    if (bar.start <= t + 1e-9) current = bar
    else break
  }
  return current ? current.chord : buildChord(plan.key.rootPc, 'maj')
}

export function planIntensityAt(plan: SoundtrackPlan, t: number): number {
  return intensityAt(plan.scenes, plan.sceneLevels, t)
}

/** Layers a style actually plays at an intensity: its energy offset shifts the thresholds and half-time changes the kit. */
function styleLayers(style: MusicStyle, intensity: number, copilot: boolean): string[] {
  const shifted = clamp(intensity + style.energy, 0, 1)
  const layers = activeLayers(shifted, copilot)
  if (!style.halfTime) return layers
  const kit = layers.filter((l) => l !== 'kick' && l !== 'kick-half' && l !== 'clap')
  if (shifted >= LAYER.kickFull) kit.push('kick-half-time', 'clap')
  else if (shifted >= LAYER.kickHalf) kit.push('kick-half')
  return kit
}

export function describeSoundtrack(input: SoundtrackInput): SoundtrackDescription {
  const plan = planSoundtrack(input)
  const chordSymbols: string[] = []
  for (const bar of plan.bars) {
    if (!chordSymbols.includes(bar.chord.symbol)) chordSymbols.push(bar.chord.symbol)
  }
  const style = musicStyle(plan.style)
  return {
    style: plan.style,
    mood: style.mood,
    bpm: plan.bpm,
    key: plan.key.name,
    progression: plan.progressionId,
    chords: chordSymbols,
    anchorT: plan.anchorT,
    sections: plan.scenes.map((scene, idx) => {
      const mid = (scene.start + scene.end) / 2
      const layers = styleLayers(style, planIntensityAt(plan, mid), isCopilot(scene.id))
      if (plan.lead.some((note) => note.t >= scene.start && note.t < scene.end)) layers.push('lead')
      return {
        id: scene.id,
        start: scene.start,
        end: scene.end,
        intensity: plan.sceneLevels[idx] as number,
        layers,
      }
    }),
    counts: {
      pads: plan.pads.length,
      lead: plan.lead.length,
      arp: plan.arp.length,
      sparkle: plan.sparkle.length,
      bass: plan.bass.length,
      drums: plan.drums.length,
      sweeps: plan.sweeps.length,
      cues: plan.cues.length,
    },
  }
}
