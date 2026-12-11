/** Pure DSP on Float32 channel data: ITU-R BS.1770 loudness, brickwall limiter, fades, and mastering to a target. */

export interface MasterOptions {
  /** Integrated loudness target in LUFS. */
  targetLufs?: number
  /** Sample-peak ceiling in dBFS. */
  ceilingDb?: number
  /** seconds */
  fadeIn?: number
  /** seconds */
  fadeOut?: number
}

export interface MasterReport {
  /** Integrated loudness after mastering (LUFS), -Infinity for silence. */
  lufs: number
  /** Sample peak after mastering (dBFS). */
  peakDb: number
  /** Total gain applied before limiting (dB). */
  gainDb: number
  /** Deepest limiter gain reduction (dB, >= 0). */
  maxReductionDb: number
}

export const toDb = (linear: number): number => (linear > 0 ? 20 * Math.log10(linear) : -Infinity)
export const fromDb = (db: number): number => 10 ** (db / 20)

/** Background-music loudness: ~5 LU under streaming level (-14) so the soundtrack sits behind the visuals. */
export const MUSIC_TARGET_LUFS = -19

interface Biquad {
  b0: number
  b1: number
  b2: number
  a1: number
  a2: number
}

/** The two K-weighting stages from BS.1770 (high shelf + RLB high-pass) for any sample rate. */
function kWeightingStages(sampleRate: number): [Biquad, Biquad] {
  const shelfF0 = 1681.9744509555319
  const shelfGain = 3.99984385397
  const shelfQ = 0.7071752369554193
  let k = Math.tan((Math.PI * shelfF0) / sampleRate)
  const vh = 10 ** (shelfGain / 20)
  const vb = vh ** 0.4996667741545416
  let a0 = 1 + k / shelfQ + k * k
  const shelf: Biquad = {
    b0: (vh + (vb * k) / shelfQ + k * k) / a0,
    b1: (2 * (k * k - vh)) / a0,
    b2: (vh - (vb * k) / shelfQ + k * k) / a0,
    a1: (2 * (k * k - 1)) / a0,
    a2: (1 - k / shelfQ + k * k) / a0,
  }
  const hpF0 = 38.13547087613982
  const hpQ = 0.5003270373253953
  k = Math.tan((Math.PI * hpF0) / sampleRate)
  a0 = 1 + k / hpQ + k * k
  const highpass: Biquad = {
    b0: 1,
    b1: -2,
    b2: 1,
    a1: (2 * (k * k - 1)) / a0,
    a2: (1 - k / hpQ + k * k) / a0,
  }
  return [shelf, highpass]
}

/** Integrated loudness (LUFS) of up to two channels with absolute (-70) and relative (-10 LU) gating. */
export function measureLoudness(channels: readonly Float32Array[], sampleRate: number): number {
  const length = channels[0]?.length ?? 0
  const hop = Math.max(1, Math.round(sampleRate * 0.1))
  const hops = Math.floor(length / hop)
  if (hops < 4) return -Infinity
  const energy = new Float64Array(hops)
  const [s1, s2] = kWeightingStages(sampleRate)
  for (const channel of channels) {
    let x1a = 0,
      x2a = 0,
      y1a = 0,
      y2a = 0
    let x1b = 0,
      x2b = 0,
      y1b = 0,
      y2b = 0
    const end = hops * hop
    for (let i = 0; i < end; i++) {
      const x = channel[i] as number
      const y = s1.b0 * x + s1.b1 * x1a + s1.b2 * x2a - s1.a1 * y1a - s1.a2 * y2a
      x2a = x1a
      x1a = x
      y2a = y1a
      y1a = y
      const z = s2.b0 * y + s2.b1 * x1b + s2.b2 * x2b - s2.a1 * y1b - s2.a2 * y2b
      x2b = x1b
      x1b = y
      y2b = y1b
      y1b = z
      energy[Math.floor(i / hop)] = (energy[Math.floor(i / hop)] as number) + z * z
    }
  }
  const blocks: number[] = []
  for (let b = 0; b + 4 <= hops; b++) {
    const ms = ((energy[b] as number) + (energy[b + 1] as number) + (energy[b + 2] as number) + (energy[b + 3] as number)) / (4 * hop)
    blocks.push(ms)
  }
  const lufsOf = (ms: number): number => -0.691 + 10 * Math.log10(ms)
  const absolute = blocks.filter((ms) => ms > 0 && lufsOf(ms) > -70)
  if (absolute.length === 0) return -Infinity
  const mean = (values: number[]): number => values.reduce((a, b) => a + b, 0) / values.length
  const relativeGate = lufsOf(mean(absolute)) - 10
  const gated = absolute.filter((ms) => lufsOf(ms) > relativeGate)
  return gated.length > 0 ? lufsOf(mean(gated)) : -Infinity
}

export function samplePeak(channels: readonly Float32Array[]): number {
  let peak = 0
  for (const channel of channels) {
    for (let i = 0; i < channel.length; i++) {
      const v = Math.abs(channel[i] as number)
      if (v > peak) peak = v
    }
  }
  return peak
}

export function applyGain(channels: readonly Float32Array[], gain: number): void {
  for (const channel of channels) {
    for (let i = 0; i < channel.length; i++) channel[i] = (channel[i] as number) * gain
  }
}

/** Raised-cosine fades. */
export function applyFades(
  channels: readonly Float32Array[],
  sampleRate: number,
  fadeIn: number,
  fadeOut: number,
): void {
  for (const channel of channels) {
    const n = channel.length
    const inLen = Math.min(n, Math.round(fadeIn * sampleRate))
    const outLen = Math.min(n, Math.round(fadeOut * sampleRate))
    for (let i = 0; i < inLen; i++) {
      channel[i] = (channel[i] as number) * (0.5 - 0.5 * Math.cos((Math.PI * i) / inLen))
    }
    for (let i = 0; i < outLen; i++) {
      const idx = n - 1 - i
      channel[idx] = (channel[idx] as number) * (0.5 - 0.5 * Math.cos((Math.PI * i) / outLen))
    }
  }
}

/**
 * Look-ahead brickwall limiter. Gain reduction is computed from the loudest channel, anticipated over the look-ahead
 * window and smoothed so |output| never exceeds `ceiling` (linear). Returns the deepest reduction in dB.
 */
export function limitPeaks(
  channels: readonly Float32Array[],
  ceiling: number,
  sampleRate: number,
  lookaheadMs = 5,
  releaseMs = 120,
): number {
  const n = channels[0]?.length ?? 0
  if (n === 0) return 0
  const window = Math.max(1, Math.round((sampleRate * lookaheadMs) / 1000))
  const needed = new Float32Array(n)
  let anyOver = false
  for (let i = 0; i < n; i++) {
    let peak = 0
    for (const channel of channels) {
      const v = Math.abs(channel[i] as number)
      if (v > peak) peak = v
    }
    if (peak > ceiling) {
      needed[i] = ceiling / peak
      anyOver = true
    } else {
      needed[i] = 1
    }
  }
  if (!anyOver) return 0

  // Minimum of `needed` over [i, i + window - 1] (monotonic deque, right to left).
  const reduce = new Float32Array(n)
  const deque = new Int32Array(n)
  let head = 0
  let tail = 0
  for (let i = n - 1; i >= 0; i--) {
    const v = needed[i] as number
    while (tail > head && (needed[deque[tail - 1] as number] as number) >= v) tail--
    deque[tail++] = i
    while ((deque[head] as number) > i + window - 1) head++
    reduce[i] = needed[deque[head] as number] as number
  }

  const prefix = new Float64Array(n + 1)
  for (let i = 0; i < n; i++) prefix[i + 1] = (prefix[i] as number) + (reduce[i] as number)

  const releaseCoef = 1 - Math.exp(-1 / ((releaseMs / 1000) * sampleRate))
  const first = reduce[0] as number
  let env = 1
  let deepest = 1
  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - window + 1)
    const missing = window - (i - lo + 1)
    const smoothed = ((prefix[i + 1] as number) - (prefix[lo] as number) + missing * first) / window
    env = smoothed < env ? smoothed : env + (smoothed - env) * releaseCoef
    if (env < deepest) deepest = env
    for (const channel of channels) channel[i] = (channel[i] as number) * env
  }
  return -toDb(deepest)
}

/** Fade, normalise to the target loudness, and brickwall-limit to the ceiling. Mutates the channel data. */
export function masterChannels(
  channels: readonly Float32Array[],
  sampleRate: number,
  options: MasterOptions = {},
): MasterReport {
  const { targetLufs = MUSIC_TARGET_LUFS, ceilingDb = -1.5, fadeIn = 0.3, fadeOut = 1.5 } = options
  const ceiling = fromDb(ceilingDb)
  applyFades(channels, sampleRate, fadeIn, fadeOut)
  const initial = measureLoudness(channels, sampleRate)
  if (!Number.isFinite(initial)) {
    return { lufs: -Infinity, peakDb: toDb(samplePeak(channels)), gainDb: 0, maxReductionDb: 0 }
  }
  let gainDb = targetLufs - initial
  applyGain(channels, fromDb(gainDb))
  let maxReductionDb = limitPeaks(channels, ceiling, sampleRate)
  let lufs = measureLoudness(channels, sampleRate)
  // The limiter eats some loudness: top it back up (bounded) and re-limit.
  for (let pass = 0; pass < 3 && Number.isFinite(lufs) && Math.abs(targetLufs - lufs) > 0.25; pass++) {
    const extra = Math.max(-6, Math.min(6, targetLufs - lufs))
    gainDb += extra
    applyGain(channels, fromDb(extra))
    maxReductionDb = Math.max(maxReductionDb, limitPeaks(channels, ceiling, sampleRate))
    lufs = measureLoudness(channels, sampleRate)
  }
  return { lufs, peakDb: toDb(samplePeak(channels)), gainDb, maxReductionDb }
}
