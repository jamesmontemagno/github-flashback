/** Percussion and noise-based voices: kick, hats, clap, crash and the quiet scene-transition sweeps. */
import type { DrumEvent, SweepEvent } from './planTypes.ts'
import { connectVoice, decayEnvelope, noiseSource, oscillator } from './graph.ts'
import type { SynthGraph } from './graph.ts'

export function playKick(graph: SynthGraph, t: number, vel: number): void {
  const { ctx } = graph
  const stop = t + 0.7
  const body = oscillator(ctx, 'sine', 160, t, stop)
  body.frequency.setValueAtTime(165, t)
  body.frequency.exponentialRampToValueAtTime(46, t + 0.11)
  body.frequency.exponentialRampToValueAtTime(41, t + 0.5)
  const amp = ctx.createGain()
  amp.gain.setValueAtTime(0.0001, t)
  amp.gain.linearRampToValueAtTime(0.9 * vel, t + 0.003)
  amp.gain.exponentialRampToValueAtTime(0.35 * vel, t + 0.12)
  amp.gain.exponentialRampToValueAtTime(0.0001, t + 0.55)
  body.connect(amp)
  connectVoice(graph, amp, { bus: 'drums', until: stop })

  const click = noiseSource(graph, t, 0.02)
  const clickFilter = ctx.createBiquadFilter()
  clickFilter.type = 'highpass'
  clickFilter.frequency.value = 2200
  const clickAmp = ctx.createGain()
  decayEnvelope(clickAmp.gain, t, 0.16 * vel, 0.001, 0.012)
  click.connect(clickFilter)
  clickFilter.connect(clickAmp)
  connectVoice(graph, clickAmp, { bus: 'drums', until: t + 0.02 })
}

export function playHat(graph: SynthGraph, t: number, vel: number, open: boolean, pan: number): void {
  const { ctx } = graph
  const decay = open ? 0.24 : 0.035
  const source = noiseSource(graph, t, decay + 0.05)
  const high = ctx.createBiquadFilter()
  high.type = 'highpass'
  high.frequency.value = 7200
  const band = ctx.createBiquadFilter()
  band.type = 'peaking'
  band.frequency.value = 10500
  band.gain.value = 5
  band.Q.value = 0.8
  const amp = ctx.createGain()
  decayEnvelope(amp.gain, t, 0.26 * vel, 0.001, decay)
  source.connect(high)
  high.connect(band)
  band.connect(amp)
  connectVoice(graph, amp, { bus: 'drums', until: t + decay + 0.05, pan, reverb: open ? 0.12 : 0.05 })
}

export function playClap(graph: SynthGraph, t: number, vel: number): void {
  const { ctx } = graph
  const source = noiseSource(graph, t, 0.32)
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.value = 1500
  band.Q.value = 0.9
  const amp = ctx.createGain()
  const peak = 0.34 * vel
  amp.gain.setValueAtTime(0.0001, t)
  for (let n = 0; n < 3; n++) {
    const at = t + n * 0.011
    amp.gain.linearRampToValueAtTime(peak, at + 0.001)
    amp.gain.exponentialRampToValueAtTime(peak * 0.25, at + 0.009)
  }
  amp.gain.linearRampToValueAtTime(peak * 0.9, t + 0.036)
  amp.gain.exponentialRampToValueAtTime(0.0001, t + 0.26)
  source.connect(band)
  band.connect(amp)
  connectVoice(graph, amp, { bus: 'drums', until: t + 0.32, reverb: 0.35 })
}

export function playCrash(graph: SynthGraph, t: number, vel: number): void {
  const { ctx } = graph
  const decay = 2.6
  const source = noiseSource(graph, t, decay + 0.1)
  const high = ctx.createBiquadFilter()
  high.type = 'highpass'
  high.frequency.value = 4800
  const amp = ctx.createGain()
  amp.gain.setValueAtTime(0.0001, t)
  amp.gain.linearRampToValueAtTime(0.2 * vel, t + 0.004)
  amp.gain.exponentialRampToValueAtTime(0.0001, t + decay)
  source.connect(high)
  high.connect(amp)
  connectVoice(graph, amp, { bus: 'drums', until: t + decay + 0.1, reverb: 0.4 })
}

export function playDrum(graph: SynthGraph, event: DrumEvent): void {
  switch (event.kind) {
    case 'kick':
      return playKick(graph, event.t, event.vel)
    case 'hat':
      return playHat(graph, event.t, event.vel, false, event.pan)
    case 'openHat':
      return playHat(graph, event.t, event.vel, true, event.pan)
    case 'clap':
      return playClap(graph, event.t, event.vel)
    case 'crash':
      return playCrash(graph, event.t, event.vel)
  }
}

/** A quiet filtered-noise rise that peaks right as the next scene starts. */
export function playSweep(graph: SynthGraph, event: SweepEvent): void {
  const { ctx } = graph
  const end = event.t + event.dur
  const source = noiseSource(graph, event.t, event.dur + 0.1)
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.Q.value = 1.6
  band.frequency.setValueAtTime(320, event.t)
  band.frequency.exponentialRampToValueAtTime(5200, end)
  const amp = ctx.createGain()
  amp.gain.setValueAtTime(0.0001, event.t)
  amp.gain.exponentialRampToValueAtTime(0.25 * event.level, end - 0.02)
  amp.gain.linearRampToValueAtTime(0.0001, end + 0.08)
  source.connect(band)
  band.connect(amp)
  const pan = ctx.createStereoPanner()
  pan.pan.setValueAtTime(-0.45, event.t)
  pan.pan.linearRampToValueAtTime(0.45, end)
  amp.connect(pan)
  connectVoice(graph, pan, { bus: 'fx', until: end + 0.1, reverb: 0.3 })
}
