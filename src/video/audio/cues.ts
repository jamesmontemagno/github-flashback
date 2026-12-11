/** Synthesized sounds for every AudioCue kind. Each cue starts at `cue.t`; riser/finale shape themselves to `cue.duration`. */
import { chimeMidi, finaleVoicing, sparkleMidis, tickMidi } from './cuePitches.ts'
import { playSweep } from './drums.ts'
import { connectVoice, decayEnvelope, noiseSource, oscillator } from './graph.ts'
import type { SynthGraph } from './graph.ts'
import { chordAtTime } from './plan.ts'
import type { ResolvedCue, SoundtrackPlan } from './planTypes.ts'
import { midiToHz } from './theory.ts'

/** FM bell: sine carrier modulated by an inharmonic sine whose index decays quickly. */
function bell(graph: SynthGraph, t: number, hz: number, level: number, decay: number, pan: number, wet: number): void {
  const { ctx } = graph
  const stop = t + decay + 0.1
  const carrier = oscillator(ctx, 'sine', hz, t, stop)
  const modulator = oscillator(ctx, 'sine', hz * 3.5, t, stop)
  const index = ctx.createGain()
  index.gain.setValueAtTime(hz * 2.2, t)
  index.gain.exponentialRampToValueAtTime(hz * 0.05, t + decay * 0.6)
  modulator.connect(index)
  index.connect(carrier.frequency)
  const partial = oscillator(ctx, 'sine', hz * 2.01, t, stop)
  const partialGain = ctx.createGain()
  decayEnvelope(partialGain.gain, t, 0.3, 0.002, decay * 0.4)
  partial.connect(partialGain)
  const amp = ctx.createGain()
  decayEnvelope(amp.gain, t, level, 0.002, decay)
  carrier.connect(amp)
  partialGain.connect(amp)
  connectVoice(graph, amp, { bus: 'fx', until: stop, pan, reverb: wet, delay: wet * 0.5 })
}

function whoosh(graph: SynthGraph, cue: ResolvedCue): void {
  const { ctx } = graph
  const end = cue.t + cue.duration
  const source = noiseSource(graph, cue.t, cue.duration + 0.1)
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.Q.value = 1.1
  band.frequency.setValueAtTime(260, cue.t)
  band.frequency.exponentialRampToValueAtTime(5200, cue.t + cue.duration * 0.55)
  band.frequency.exponentialRampToValueAtTime(1800, end)
  const amp = ctx.createGain()
  const peak = 0.34 * (0.5 + 0.5 * cue.intensity)
  amp.gain.setValueAtTime(0.0001, cue.t)
  amp.gain.exponentialRampToValueAtTime(peak, cue.t + cue.duration * 0.4)
  amp.gain.exponentialRampToValueAtTime(0.0001, end)
  const pan = ctx.createStereoPanner()
  pan.pan.setValueAtTime(-0.75, cue.t)
  pan.pan.linearRampToValueAtTime(0.75, end)
  source.connect(band)
  band.connect(amp)
  amp.connect(pan)
  connectVoice(graph, pan, { bus: 'fx', until: end + 0.1, reverb: 0.3 })
}

/** Tape-scrub transition: the downward sweep from drums.ts, seeded by the soundtrack seed and the cue time. */
function rewind(graph: SynthGraph, plan: SoundtrackPlan, cue: ResolvedCue): void {
  playSweep(graph, {
    t: cue.t,
    dur: cue.duration,
    level: 0.35 + 0.65 * cue.intensity,
    direction: 'down',
    seed: (plan.seed ^ Math.round(cue.t * 1000)) >>> 0,
  })
}

/** Two dry mechanical clicks. The camera shutter closes faster than the cassette latch. */
function mechanicalClick(graph: SynthGraph, cue: ResolvedCue): void {
  const { ctx } = graph
  const clicks = cue.kind === 'shutter' ? [[0, 2750], [0.064, 1180]] : [[0, 810], [0.105, 2150]]
  for (const [delay, hz] of clicks) {
    const t = cue.t + delay
    const stop = t + 0.1
    const contact = ctx.createBiquadFilter()
    contact.type = 'bandpass'
    contact.frequency.value = hz
    contact.Q.value = 1.7
    noiseSource(graph, t, 0.1).connect(contact)
    const body = oscillator(ctx, 'triangle', hz / 4, t, stop)
    body.frequency.setValueAtTime(hz / 4, t)
    body.frequency.exponentialRampToValueAtTime(80, t + 0.065)
    const gain = ctx.createGain()
    decayEnvelope(gain.gain, t, cue.intensity * 0.52, 0.001, 0.07)
    contact.connect(gain)
    body.connect(gain)
    connectVoice(graph, gain, { bus: 'fx', until: stop })
  }
}

/** A little motor spins up and slows as the first print slides out. */
function rollers(graph: SynthGraph, cue: ResolvedCue): void {
  const { ctx } = graph
  const start = cue.t + 0.09
  const end = cue.t + Math.max(0.32, cue.duration)
  const motor = oscillator(ctx, 'triangle', 180, start, end)
  motor.frequency.exponentialRampToValueAtTime(410, start + 0.08)
  motor.frequency.linearRampToValueAtTime(350, end - 0.12)
  motor.frequency.exponentialRampToValueAtTime(150, end)
  const paper = ctx.createBiquadFilter()
  paper.type = 'bandpass'
  paper.frequency.value = 1420
  noiseSource(graph, start, end - start).connect(paper)
  const amp = ctx.createGain()
  amp.gain.setValueAtTime(0, start)
  amp.gain.linearRampToValueAtTime(0.075 * cue.intensity, start + 0.07)
  amp.gain.linearRampToValueAtTime(0.048 * cue.intensity, end - 0.08)
  amp.gain.linearRampToValueAtTime(0, end)
  paper.connect(amp)
  motor.connect(amp)
  connectVoice(graph, amp, { bus: 'fx', until: end })
}

function hit(graph: SynthGraph, cue: ResolvedCue): void {
  const { ctx } = graph
  const t = cue.t
  const level = 0.5 + 0.5 * cue.intensity
  const body = oscillator(ctx, 'sine', 120, t, t + 1.8)
  body.frequency.setValueAtTime(130, t)
  body.frequency.exponentialRampToValueAtTime(38, t + 0.32)
  const amp = ctx.createGain()
  amp.gain.setValueAtTime(0.0001, t)
  amp.gain.linearRampToValueAtTime(1.0 * level, t + 0.004)
  amp.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(1.7, cue.duration + 0.3))
  body.connect(amp)
  connectVoice(graph, amp, { bus: 'fx', until: t + 1.8, reverb: 0.2 })

  const click = noiseSource(graph, t, 0.05)
  const clickFilter = ctx.createBiquadFilter()
  clickFilter.type = 'bandpass'
  clickFilter.frequency.value = 2400
  clickFilter.Q.value = 0.7
  const clickAmp = ctx.createGain()
  decayEnvelope(clickAmp.gain, t, 0.3 * level, 0.001, 0.03)
  click.connect(clickFilter)
  clickFilter.connect(clickAmp)
  connectVoice(graph, clickAmp, { bus: 'fx', until: t + 0.05, reverb: 0.3 })

  const boom = noiseSource(graph, t, 0.6)
  const boomFilter = ctx.createBiquadFilter()
  boomFilter.type = 'lowpass'
  boomFilter.frequency.setValueAtTime(900, t)
  boomFilter.frequency.exponentialRampToValueAtTime(90, t + 0.5)
  const boomAmp = ctx.createGain()
  decayEnvelope(boomAmp.gain, t, 0.35 * level, 0.002, 0.5)
  boom.connect(boomFilter)
  boomFilter.connect(boomAmp)
  connectVoice(graph, boomAmp, { bus: 'fx', until: t + 0.6, reverb: 0.25 })
}

function tick(graph: SynthGraph, plan: SoundtrackPlan, cue: ResolvedCue): void {
  const { ctx } = graph
  const hz = midiToHz(tickMidi(plan.key, cue.intensity))
  const decay = Math.min(0.12, cue.duration)
  const stop = cue.t + decay + 0.05
  const blip = oscillator(ctx, 'triangle', hz, cue.t, stop)
  const shine = oscillator(ctx, 'sine', hz * 2, cue.t, stop)
  const shineGain = ctx.createGain()
  shineGain.gain.value = 0.3
  const amp = ctx.createGain()
  decayEnvelope(amp.gain, cue.t, 0.2 * (0.6 + 0.4 * cue.intensity), 0.002, decay)
  blip.connect(amp)
  shine.connect(shineGain)
  shineGain.connect(amp)
  connectVoice(graph, amp, { bus: 'fx', until: stop, reverb: 0.15, delay: 0.12 })
}

function chime(graph: SynthGraph, plan: SoundtrackPlan, cue: ResolvedCue): void {
  const chord = chordAtTime(plan, cue.t)
  const hz = midiToHz(chimeMidi(chord, cue.intensity))
  bell(graph, cue.t, hz, 0.16 * (0.6 + 0.4 * cue.intensity), cue.duration, 0, 0.5)
  bell(graph, cue.t + 0.09, hz * 1.5, 0.07, cue.duration * 0.7, 0.3, 0.55)
}

function sparkle(graph: SynthGraph, plan: SoundtrackPlan, cue: ResolvedCue): void {
  const chord = chordAtTime(plan, cue.t)
  const notes = sparkleMidis(chord, 8)
  const spacing = Math.min(0.09, (cue.duration * 0.7) / notes.length)
  notes.forEach((midi, n) => {
    const fade = 1 - n * 0.05
    bell(graph, cue.t + n * spacing, midiToHz(midi), 0.08 * fade * (0.6 + 0.4 * cue.intensity), 0.7, n % 2 === 0 ? -0.5 : 0.5, 0.65)
  })
}

function riser(graph: SynthGraph, plan: SoundtrackPlan, cue: ResolvedCue): void {
  const { ctx } = graph
  const end = cue.t + cue.duration
  const level = 0.55 + 0.45 * cue.intensity

  const source = noiseSource(graph, cue.t, cue.duration + 0.1)
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.Q.value = 2.4
  band.frequency.setValueAtTime(300, cue.t)
  band.frequency.exponentialRampToValueAtTime(7500, end)
  const noiseAmp = ctx.createGain()
  noiseAmp.gain.setValueAtTime(0.0001, cue.t)
  noiseAmp.gain.exponentialRampToValueAtTime(0.28 * level, end - 0.03)
  noiseAmp.gain.linearRampToValueAtTime(0.0001, end + 0.05)
  source.connect(band)
  band.connect(noiseAmp)
  connectVoice(graph, noiseAmp, { bus: 'fx', until: end + 0.1, reverb: 0.2 })

  const base = midiToHz(chordAtTime(plan, cue.t).rootPc + 48)
  const lowpass = ctx.createBiquadFilter()
  lowpass.type = 'lowpass'
  lowpass.Q.value = 3
  lowpass.frequency.setValueAtTime(350, cue.t)
  lowpass.frequency.exponentialRampToValueAtTime(6000, end)
  const sawAmp = ctx.createGain()
  sawAmp.gain.setValueAtTime(0.0001, cue.t)
  sawAmp.gain.exponentialRampToValueAtTime(0.09 * level, end - 0.03)
  sawAmp.gain.linearRampToValueAtTime(0.0001, end + 0.05)
  for (const detune of [-9, 9]) {
    const saw = oscillator(ctx, 'sawtooth', base, cue.t, end + 0.1, detune)
    saw.frequency.setValueAtTime(base, cue.t)
    saw.frequency.exponentialRampToValueAtTime(base * 4, end)
    saw.connect(lowpass)
  }
  lowpass.connect(sawAmp)
  connectVoice(graph, sawAmp, { bus: 'fx', until: end + 0.1, reverb: 0.2, pan: 0 })
}

function pop(graph: SynthGraph, cue: ResolvedCue): void {
  const { ctx } = graph
  const base = 420 + 320 * cue.intensity
  const stop = cue.t + cue.duration + 0.05
  const osc = oscillator(ctx, 'sine', base, cue.t, stop)
  osc.frequency.setValueAtTime(base, cue.t)
  osc.frequency.exponentialRampToValueAtTime(base * 2.2, cue.t + 0.05)
  const amp = ctx.createGain()
  decayEnvelope(amp.gain, cue.t, 0.34 * (0.6 + 0.4 * cue.intensity), 0.002, cue.duration)
  osc.connect(amp)
  connectVoice(graph, amp, { bus: 'fx', until: stop, reverb: 0.2 })
}

function finale(graph: SynthGraph, plan: SoundtrackPlan, cue: ResolvedCue): void {
  const { ctx } = graph
  const voicing = finaleVoicing(plan.key)
  const t = cue.t
  const tail = Math.max(2, cue.duration)
  const stop = t + tail + 0.2

  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.Q.value = 0.8
  filter.frequency.setValueAtTime(500, t)
  filter.frequency.exponentialRampToValueAtTime(5500, t + 0.12)
  filter.frequency.exponentialRampToValueAtTime(1400, t + tail)
  const amp = ctx.createGain()
  amp.gain.setValueAtTime(0.0001, t)
  amp.gain.linearRampToValueAtTime(0.26, t + 0.015)
  amp.gain.exponentialRampToValueAtTime(0.1, t + 0.8)
  amp.gain.exponentialRampToValueAtTime(0.0001, t + tail)
  const left = ctx.createStereoPanner()
  left.pan.value = -0.6
  const right = ctx.createStereoPanner()
  right.pan.value = 0.6
  left.connect(filter)
  right.connect(filter)
  filter.connect(amp)
  for (const note of voicing.chord) {
    const hz = midiToHz(note)
    const a = oscillator(ctx, 'sawtooth', hz, t, stop, -8)
    const b = oscillator(ctx, 'sawtooth', hz, t, stop, 8)
    const ga = ctx.createGain()
    const gb = ctx.createGain()
    ga.gain.value = 0.18
    gb.gain.value = 0.18
    a.connect(ga)
    ga.connect(left)
    b.connect(gb)
    gb.connect(right)
  }
  connectVoice(graph, amp, { bus: 'fx', until: stop, reverb: 0.6 })

  const sub = oscillator(ctx, 'sine', midiToHz(voicing.sub), t, stop)
  const subAmp = ctx.createGain()
  subAmp.gain.setValueAtTime(0.0001, t)
  subAmp.gain.linearRampToValueAtTime(0.7, t + 0.01)
  subAmp.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(tail, 3))
  sub.connect(subAmp)
  connectVoice(graph, subAmp, { bus: 'fx', until: stop })

  voicing.bells.forEach((midi, n) => {
    bell(graph, t + 0.05 + n * 0.075, midiToHz(midi), 0.07, 1.8, n % 2 === 0 ? -0.5 : 0.5, 0.7)
  })
}

export function playCue(graph: SynthGraph, plan: SoundtrackPlan, cue: ResolvedCue): void {
  switch (cue.kind) {
    case 'whoosh':
      return whoosh(graph, cue)
    case 'rewind':
      return rewind(graph, plan, cue)
    case 'shutter':
      rollers(graph, cue)
      return mechanicalClick(graph, cue)
    case 'latch':
      return mechanicalClick(graph, cue)
    case 'hit':
      return hit(graph, cue)
    case 'tick':
      return tick(graph, plan, cue)
    case 'chime':
      return chime(graph, plan, cue)
    case 'sparkle':
      return sparkle(graph, plan, cue)
    case 'riser':
      return riser(graph, plan, cue)
    case 'pop':
      return pop(graph, cue)
    case 'finale':
      return finale(graph, plan, cue)
  }
}
