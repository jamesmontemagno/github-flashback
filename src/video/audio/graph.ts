/** Shared synth graph: buses, ducking, ping-pong delay, convolution reverb, and the pre-mastering compressor/saturator. */
import { mulberry32 } from '../../util/rng.ts'
import type { Rng } from '../../util/rng.ts'
import { generateImpulse, generateNoise, saturationCurve } from './fx.ts'
import { intensityAt } from './intensity.ts'
import type { SoundtrackPlan } from './planTypes.ts'
import { musicStyle } from './styles.ts'
import type { MusicTimbre } from './styles.ts'

export type BusName = 'music' | 'drums' | 'fx'

export interface SynthGraph {
  ctx: BaseAudioContext
  /** Per-style sound design (see styles.ts). */
  timbre: MusicTimbre
  buses: Record<BusName, GainNode>
  reverbSend: GainNode
  delaySend: GainNode
  noise: AudioBuffer
  /** Seeded random offset (seconds) into the shared noise buffer, so each noise hit differs but renders are repeatable. */
  noiseOffset(): number
  rng: Rng
  /** Queue a finished voice's last node for disconnection at `at` (context seconds). */
  retire(node: AudioNode, at: number): void
  /** Disconnect every queued voice whose time has passed, so the engine stops pulling its dead nodes. */
  release(now: number): void
}

const NOISE_SECONDS = 6

/** Headroom before the compressor and saturator: the summed voices are hot, and the mastering pass restores the level. */
const PREMASTER_TRIM = 0.3

export function createGraph(ctx: BaseAudioContext, plan: SoundtrackPlan): SynthGraph {
  const sampleRate = ctx.sampleRate
  const timbre = musicStyle(plan.style).timbre
  const premaster = ctx.createGain()

  const buses: Record<BusName, GainNode> = {
    music: ctx.createGain(),
    drums: ctx.createGain(),
    fx: ctx.createGain(),
  }
  buses.music.gain.value = 1
  buses.drums.gain.value = 0.75
  buses.fx.gain.value = 0.7
  buses.drums.connect(premaster)
  buses.fx.connect(premaster)
  const opening = plan.cues.find((cue) => cue.kind === 'latch' || cue.kind === 'shutter')
  if (opening) {
    // Bring the score into focus on the first click. Leave the mechanical sounds on the dry FX bus.
    const filter = createFilter(ctx)
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(420, 0)
    filter.frequency.setValueAtTime(420, opening.t)
    filter.frequency.exponentialRampToValueAtTime(Math.min(sampleRate / 2, 14000), opening.t + 0.5)
    buses.music.connect(filter).connect(premaster)
  } else {
    buses.music.connect(premaster)
  }

  applyDucking(buses.music.gain, plan)

  const reverbSend = ctx.createGain()
  const convolver = ctx.createConvolver()
  const [left, right] = generateImpulse({
    seconds: 2.3,
    sampleRate,
    seed: plan.seed ^ 0x5eed,
    decay: 2.0,
    brightness: 8000,
  })
  const impulse = ctx.createBuffer(2, left.length, sampleRate)
  impulse.copyToChannel(left as Float32Array<ArrayBuffer>, 0)
  impulse.copyToChannel(right as Float32Array<ArrayBuffer>, 1)
  convolver.buffer = impulse
  const reverbHigh = ctx.createBiquadFilter()
  reverbHigh.type = 'highpass'
  reverbHigh.frequency.value = 220
  const reverbLow = ctx.createBiquadFilter()
  reverbLow.type = 'lowpass'
  reverbLow.frequency.value = 7500
  const reverbReturn = ctx.createGain()
  reverbReturn.gain.value = 0.34 * timbre.reverb
  reverbSend.connect(convolver)
  convolver.connect(reverbHigh)
  reverbHigh.connect(reverbLow)
  reverbLow.connect(reverbReturn)
  reverbReturn.connect(premaster)

  const delaySend = ctx.createGain()
  const delayOut = ctx.createGain()
  delayOut.gain.value = 0.5
  const delayTime = plan.beat * 0.75
  const delayLeft = ctx.createDelay(2)
  const delayRight = ctx.createDelay(2)
  delayLeft.delayTime.value = delayTime
  delayRight.delayTime.value = delayTime
  const tone = ctx.createBiquadFilter()
  tone.type = 'lowpass'
  tone.frequency.value = 3200
  const feedLeftToRight = ctx.createGain()
  const feedRightToLeft = ctx.createGain()
  feedLeftToRight.gain.value = 0.4
  feedRightToLeft.gain.value = 0.4
  const panLeft = ctx.createStereoPanner()
  panLeft.pan.value = -0.7
  const panRight = ctx.createStereoPanner()
  panRight.pan.value = 0.7
  delaySend.connect(tone)
  tone.connect(delayLeft)
  delayLeft.connect(panLeft)
  delayLeft.connect(feedLeftToRight)
  feedLeftToRight.connect(delayRight)
  delayRight.connect(panRight)
  delayRight.connect(feedRightToLeft)
  feedRightToLeft.connect(delayLeft)
  panLeft.connect(delayOut)
  panRight.connect(delayOut)
  delayOut.connect(premaster)
  const delayToReverb = ctx.createGain()
  delayToReverb.gain.value = 0.35
  delayOut.connect(delayToReverb)
  delayToReverb.connect(reverbSend)

  const compressor = ctx.createDynamicsCompressor()
  compressor.threshold.value = -17
  compressor.knee.value = 12
  compressor.ratio.value = 2
  compressor.attack.value = 0.015
  compressor.release.value = 0.25
  const shaper = ctx.createWaveShaper()
  shaper.curve = saturationCurve(0.9)
  shaper.oversample = '2x'
  premaster.gain.value = PREMASTER_TRIM
  applyEnergy(premaster.gain, plan)
  premaster.connect(compressor)
  compressor.connect(shaper)
  shaper.connect(ctx.destination)

  const noise = ctx.createBuffer(1, Math.round(NOISE_SECONDS * sampleRate), sampleRate)
  noise.copyToChannel(generateNoise(NOISE_SECONDS, sampleRate, plan.seed ^ 0xa11ce) as Float32Array<ArrayBuffer>, 0)
  const offsets = mulberry32((plan.seed ^ 0x0ff5e7) >>> 0)
  let retiring: { node: AudioNode; at: number }[] = []

  return {
    ctx,
    timbre,
    buses,
    reverbSend,
    delaySend,
    noise,
    noiseOffset: () => offsets() * (NOISE_SECONDS - 3),
    rng: mulberry32((plan.seed ^ 0x7a11) >>> 0),
    retire: (node, at) => {
      retiring.push({ node, at })
    },
    release: (now) => {
      retiring = retiring.filter((entry) => {
        if (entry.at > now) return true
        entry.node.disconnect()
        return false
      })
    },
  }
}

function applyDucking(gain: AudioParam, plan: SoundtrackPlan): void {
  gain.setValueAtTime(1, 0)
  for (const point of plan.duck) gain.linearRampToValueAtTime(point.gain, point.t)
}

/** Overall level swing (dB) between the sparsest and the fullest section, on top of what the extra layers add. */
const ENERGY_RANGE_DB = 7
const ENERGY_STEP = 0.25

/** Breathing room for the intro and a push into the finale: master level follows the scene intensity curve. */
function applyEnergy(gain: AudioParam, plan: SoundtrackPlan): void {
  const level = (t: number): number =>
    PREMASTER_TRIM * 10 ** ((-ENERGY_RANGE_DB * (1 - intensityAt(plan.scenes, plan.sceneLevels, t)) ** 0.8) / 20)
  gain.setValueAtTime(level(0), 0)
  for (let t = ENERGY_STEP; t < plan.duration + ENERGY_STEP; t += ENERGY_STEP) gain.linearRampToValueAtTime(level(t), t)
}

export interface VoiceRoute {
  bus: BusName
  /** Context time (seconds) at which every source of the voice has stopped and its envelope is silent. */
  until: number
  /** reverb send level (0..1) */
  reverb?: number
  /** ping-pong delay send level (0..1) */
  delay?: number
  /** stereo position -1..1 */
  pan?: number
}

/** Extra time after `until` before a voice is cut loose, covering filter ringing. */
const RETIRE_MARGIN = 0.1

/** Wire the last node of a voice to its bus, adding optional pan and FX sends. Voices are fire-and-forget; the graph disconnects them once `until` has passed. */
export function connectVoice(graph: SynthGraph, last: AudioNode, route: VoiceRoute): void {
  const { ctx } = graph
  let node = last
  if (route.pan) {
    const panner = ctx.createStereoPanner()
    panner.pan.value = Math.max(-1, Math.min(1, route.pan))
    node.connect(panner)
    node = panner
  }
  node.connect(graph.buses[route.bus])
  if (route.reverb) {
    const send = ctx.createGain()
    send.gain.value = route.reverb
    node.connect(send)
    send.connect(graph.reverbSend)
  }
  if (route.delay) {
    const send = ctx.createGain()
    send.gain.value = route.delay
    node.connect(send)
    send.connect(graph.delaySend)
  }
  graph.retire(last, route.until + RETIRE_MARGIN)
}

const FLOOR = 0.0001

/**
 * Biquad filter whose parameters are evaluated once per render quantum (k-rate).
 * Automated a-rate biquads recompute their coefficients for every sample, which made filter sweeps ~20x slower to render.
 */
export function createFilter(ctx: BaseAudioContext): BiquadFilterNode {
  const filter = ctx.createBiquadFilter()
  for (const param of [filter.frequency, filter.Q, filter.gain, filter.detune]) {
    try {
      param.automationRate = 'k-rate'
    } catch {
      // Engines that pin the rate keep their default, which only costs speed.
    }
  }
  return filter
}

/** Fast-attack, exponentially decaying envelope (pluck / blip / drum body). */
export function decayEnvelope(param: AudioParam, t: number, peak: number, attack: number, decay: number): void {
  param.setValueAtTime(FLOOR, t)
  param.linearRampToValueAtTime(Math.max(FLOOR * 2, peak), t + attack)
  param.exponentialRampToValueAtTime(FLOOR, t + attack + decay)
}

/** Attack / sustain / release envelope that ends at exactly `t + dur`. */
export function sustainEnvelope(
  param: AudioParam,
  t: number,
  dur: number,
  peak: number,
  attack: number,
  release: number,
): void {
  const a = Math.min(attack, dur * 0.5)
  const r = Math.min(release, dur - a)
  param.setValueAtTime(FLOOR, t)
  param.linearRampToValueAtTime(Math.max(FLOOR * 2, peak), t + a)
  param.setValueAtTime(Math.max(FLOOR * 2, peak), t + dur - r)
  param.linearRampToValueAtTime(FLOOR, t + dur)
}

export function noiseSource(graph: SynthGraph, t: number, dur: number): AudioBufferSourceNode {
  const source = graph.ctx.createBufferSource()
  source.buffer = graph.noise
  source.loop = true
  source.start(t, graph.noiseOffset())
  source.stop(t + dur)
  return source
}

export function oscillator(
  ctx: BaseAudioContext,
  type: OscillatorType,
  frequency: number,
  start: number,
  stop: number,
  detuneCents = 0,
): OscillatorNode {
  const osc = ctx.createOscillator()
  osc.type = type
  osc.frequency.value = frequency
  osc.detune.value = detuneCents
  osc.start(start)
  osc.stop(stop)
  return osc
}
