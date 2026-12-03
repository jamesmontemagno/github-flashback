/** Pure signal-generation helpers (seeded noise, reverb impulse response, saturation curve) for the synth graph. */
import { mulberry32 } from '../../util/rng.ts'

export interface ImpulseOptions {
  /** seconds */
  seconds: number
  sampleRate: number
  seed: number
  /** Decay time to -60 dB in seconds. */
  decay?: number
  /** Initial one-pole lowpass cutoff in Hz; darkens progressively over the tail. */
  brightness?: number
  /** Predelay in seconds. */
  predelay?: number
}

/** Stereo decaying-noise impulse response with early reflections and a progressively darker tail. */
export function generateImpulse(options: ImpulseOptions): [Float32Array, Float32Array] {
  const { seconds, sampleRate, seed, decay = seconds * 0.85, brightness = 9000, predelay = 0.012 } = options
  const length = Math.max(1, Math.round(seconds * sampleRate))
  const pre = Math.round(predelay * sampleRate)
  const channels: [Float32Array, Float32Array] = [new Float32Array(length), new Float32Array(length)]
  channels.forEach((out, c) => {
    const rng = mulberry32((seed ^ Math.imul(c + 11, 0x85ebca6b)) >>> 0)
    let low = 0
    for (let i = pre; i < length; i++) {
      const t = (i - pre) / sampleRate
      const envelope = 10 ** ((-3 * t) / decay)
      const cutoff = Math.max(900, brightness * Math.exp(-t * 1.6))
      const coef = 1 - Math.exp((-2 * Math.PI * cutoff) / sampleRate)
      low += ((rng() * 2 - 1) - low) * coef
      const fadeIn = Math.min(1, t / 0.02)
      out[i] = low * envelope * fadeIn * 1.8
    }
    // Sparse early reflections give the room a sense of size.
    const taps = [0.017, 0.029, 0.043, 0.061, 0.083]
    taps.forEach((tap, n) => {
      const idx = pre + Math.round((tap + c * 0.003) * sampleRate)
      if (idx < length) out[idx] = (out[idx] as number) + (n % 2 === 0 ? 0.5 : -0.4) * 0.9 ** n
    })
  })
  const norm = Math.max(
    1e-9,
    Math.sqrt(
      (channels[0].reduce((a, v) => a + v * v, 0) + channels[1].reduce((a, v) => a + v * v, 0)) / (2 * sampleRate),
    ),
  )
  for (const ch of channels) for (let i = 0; i < length; i++) ch[i] = (ch[i] as number) / norm
  return channels
}

/** Seeded white noise (mono) so renders are reproducible. */
export function generateNoise(seconds: number, sampleRate: number, seed: number): Float32Array {
  const rng = mulberry32(seed >>> 0)
  const out = new Float32Array(Math.max(1, Math.round(seconds * sampleRate)))
  for (let i = 0; i < out.length; i++) out[i] = rng() * 2 - 1
  return out
}

/** Gentle tanh soft-saturation curve for a WaveShaperNode; `drive` ~1 is subtle. */
export function saturationCurve(drive: number, size = 2048): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(size)
  const norm = Math.tanh(drive)
  for (let i = 0; i < size; i++) {
    const x = (i / (size - 1)) * 2 - 1
    curve[i] = Math.tanh(drive * x) / norm
  }
  return curve
}
