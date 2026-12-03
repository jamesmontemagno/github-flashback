import { describe, expect, it } from 'vitest'
import { mulberry32 } from '../../util/rng.ts'
import { generateImpulse, generateNoise, saturationCurve } from './fx.ts'
import { fromDb, masterChannels, measureLoudness, samplePeak, toDb } from './loudness.ts'
import {
  MAJOR_SCALE,
  PROGRESSIONS,
  bassMidi,
  buildChord,
  chooseKey,
  chordLadder,
  chordPitchClasses,
  midiToHz,
  noteName,
  notesInRange,
  pentatonicStep,
  progressionChords,
  scaleIntervals,
  tonicChord,
  voiceChord,
} from './theory.ts'
import { encodeWav } from './wav.ts'

const SAMPLE_RATE = 48000

function stereoSine(seconds: number, amplitude: number, hz = 1000): Float32Array[] {
  const length = Math.round(seconds * SAMPLE_RATE)
  const channel = new Float32Array(length)
  for (let i = 0; i < length; i++) channel[i] = amplitude * Math.sin((2 * Math.PI * hz * i) / SAMPLE_RATE)
  return [channel, Float32Array.from(channel)]
}

describe('theory helpers', () => {
  it('converts MIDI to Hz and names pitch classes', () => {
    expect(midiToHz(69)).toBeCloseTo(440)
    expect(midiToHz(57)).toBeCloseTo(220)
    expect(noteName(14)).toBe('D')
    expect(noteName(-2)).toBe('Bb')
  })

  it('builds scale note sets and chords', () => {
    expect(scaleIntervals('major')).toBe(MAJOR_SCALE)
    expect(notesInRange(0, MAJOR_SCALE, 60, 72)).toEqual([60, 62, 64, 65, 67, 69, 71, 72])
    const chord = buildChord(14, 'min')
    expect(chord.symbol).toBe('Dm7')
    expect(chordPitchClasses(chord)).toEqual([2, 5, 9, 0])
  })

  it('picks a key and progression that start on the tonic and resolve cleanly', () => {
    const key = chooseKey(mulberry32(3), 'major')
    expect(key.name).toMatch(/ major$/)
    for (const template of PROGRESSIONS) {
      const chords = progressionChords(template, { ...key, mode: template.mode })
      expect(chords[0]?.rootPc).toBe(key.rootPc)
    }
    expect(tonicChord(key).rootPc).toBe(key.rootPc)
  })

  it('voices chords ascending, in range, and close to the previous voicing', () => {
    const chord = buildChord(7, 'maj')
    const first = voiceChord(chord, null)
    const next = voiceChord(buildChord(0, 'dom7'), first)
    for (const voicing of [first, next]) {
      expect(voicing).toEqual([...voicing].sort((a, b) => a - b))
      for (const note of voicing) {
        expect(note).toBeGreaterThanOrEqual(53)
        expect(note).toBeLessThanOrEqual(76)
      }
    }
    expect(Math.abs(avg(next) - avg(first))).toBeLessThan(6)
  })

  it('keeps bass roots in D2..C#3 and arpeggio ladders ascending', () => {
    for (let pc = 0; pc < 12; pc++) {
      const midi = bassMidi(pc)
      expect(midi).toBeGreaterThanOrEqual(38)
      expect(midi).toBeLessThanOrEqual(49)
      expect(((midi % 12) + 12) % 12).toBe(pc)
    }
    const ladder = chordLadder(buildChord(9, 'min'), 8, 60)
    expect(ladder).toHaveLength(8)
    for (let i = 1; i < ladder.length; i++) expect(ladder[i]!).toBeGreaterThan(ladder[i - 1]!)
  })

  it('maps 0..1 onto the pentatonic scale', () => {
    const key = { rootPc: 0, mode: 'major' as const, name: 'C major' }
    expect(pentatonicStep(key, 0)).toBe(72)
    expect(pentatonicStep(key, 1)).toBeGreaterThan(pentatonicStep(key, 0.5))
    expect(pentatonicStep(key, 5)).toBe(pentatonicStep(key, 1))
  })
})

describe('loudness and mastering', () => {
  it('measures a full-scale-ish stereo sine per BS.1770', () => {
    const lufs = measureLoudness(stereoSine(3, 0.5), SAMPLE_RATE)
    expect(lufs).toBeGreaterThan(-6.6)
    expect(lufs).toBeLessThan(-5.4)
  })

  it('reports silence as -Infinity without NaNs', () => {
    const silent = [new Float32Array(SAMPLE_RATE * 2), new Float32Array(SAMPLE_RATE * 2)]
    const report = masterChannels(silent, SAMPLE_RATE)
    expect(report.lufs).toBe(-Infinity)
    expect(silent[0]!.every((v) => v === 0)).toBe(true)
  })

  it('normalises to the target loudness without exceeding the peak ceiling', () => {
    const rng = mulberry32(11)
    const channels = stereoSine(8, 0.04, 220).map((ch) => {
      for (let i = 0; i < ch.length; i += 5000) ch[i] = (ch[i] as number) + (rng() - 0.5) * 1.2
      return ch
    })
    const report = masterChannels(channels, SAMPLE_RATE, { targetLufs: -14, ceilingDb: -1.5 })
    expect(report.peakDb).toBeLessThanOrEqual(-1.5 + 0.01)
    expect(Math.abs(report.lufs - -14)).toBeLessThan(1)
    expect(toDb(samplePeak(channels))).toBeCloseTo(report.peakDb, 5)
    expect(channels.every((ch) => ch.every(Number.isFinite))).toBe(true)
  })

  it('fades in from silence and out to silence', () => {
    const channels = stereoSine(6, 0.3)
    masterChannels(channels, SAMPLE_RATE, { fadeIn: 0.3, fadeOut: 1.5 })
    const left = channels[0] as Float32Array
    expect(Math.abs(left[0] as number)).toBeLessThan(1e-3)
    expect(Math.abs(left[left.length - 1] as number)).toBeLessThan(1e-3)
    const peakBetween = (from: number, to: number): number =>
      left.slice(Math.round(from * SAMPLE_RATE), Math.round(to * SAMPLE_RATE)).reduce((m, v) => Math.max(m, Math.abs(v)), 0)
    expect(peakBetween(2, 3)).toBeGreaterThan(peakBetween(5.85, 6) * 5)
  })

  it('round-trips dB conversions', () => {
    expect(fromDb(toDb(0.25))).toBeCloseTo(0.25)
    expect(toDb(0)).toBe(-Infinity)
  })
})

describe('signal helpers', () => {
  it('generates a deterministic, finite, decaying stereo impulse response', () => {
    const options = { seconds: 1.6, sampleRate: 24000, seed: 99 }
    const [left, right] = generateImpulse(options)
    const [left2] = generateImpulse(options)
    expect(Array.from(left.slice(0, 2000))).toEqual(Array.from(left2.slice(0, 2000)))
    expect(left.length).toBe(Math.round(1.6 * 24000))
    expect(left.every(Number.isFinite)).toBe(true)
    expect(Array.from(left.slice(3000, 6000))).not.toEqual(Array.from(right.slice(3000, 6000)))
    const energy = (data: Float32Array, from: number, to: number): number =>
      data.slice(from, to).reduce((sum, v) => sum + v * v, 0)
    expect(energy(left, 0, 8000)).toBeGreaterThan(energy(left, 30000, 38000))
  })

  it('seeds noise reproducibly within -1..1', () => {
    const a = generateNoise(0.1, 8000, 5)
    const b = generateNoise(0.1, 8000, 5)
    expect(Array.from(a)).toEqual(Array.from(b))
    expect(a.every((v) => v >= -1 && v <= 1)).toBe(true)
  })

  it('builds an odd, bounded saturation curve', () => {
    const curve = saturationCurve(1, 257)
    expect(curve[128]).toBeCloseTo(0)
    expect(curve[256]).toBeCloseTo(-(curve[0] as number))
    expect(Math.max(...curve)).toBeLessThanOrEqual(1)
  })
})

describe('encodeWav', () => {
  it('writes a valid PCM16 header and clamps samples', () => {
    const data = [Float32Array.from([0, 1, -1, 2]), Float32Array.from([0, 0.5, -0.5, -2])]
    const view = new DataView(encodeWav(data, 44100, 'pcm16'))
    const tag = (offset: number): string => String.fromCharCode(...[0, 1, 2, 3].map((i) => view.getUint8(offset + i)))
    expect(tag(0)).toBe('RIFF')
    expect(tag(8)).toBe('WAVE')
    expect(view.getUint16(20, true)).toBe(1)
    expect(view.getUint16(22, true)).toBe(2)
    expect(view.getUint32(24, true)).toBe(44100)
    expect(view.getUint32(40, true)).toBe(4 * 2 * 2)
    expect(view.byteLength).toBe(44 + 16)
    expect(view.getInt16(44 + 4, true)).toBe(0x7fff)
    expect(view.getInt16(44 + 8, true)).toBe(-0x8000)
    expect(view.getInt16(44 + 12, true)).toBe(0x7fff)
  })

  it('writes float32 samples verbatim', () => {
    const view = new DataView(encodeWav([Float32Array.from([0.25, -0.5])], 8000, 'float32'))
    expect(view.getUint16(20, true)).toBe(3)
    expect(view.getFloat32(44, true)).toBeCloseTo(0.25)
    expect(view.getFloat32(48, true)).toBeCloseTo(-0.5)
  })
})

function avg(values: readonly number[]): number {
  return values.reduce((a, b) => a + b, 0) / values.length
}
