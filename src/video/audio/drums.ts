/** Percussion and noise-based voices: kick, hats, clap, crash, and the quiet scene-transition sweeps (rising noise and the downward tape rewind). */
import { mulberry32 } from '../../util/rng.ts'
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
  const peak = 0.29 * vel
  amp.gain.setValueAtTime(0.0001, t)
  for (let n = 0; n < 3; n++) {
    const at = t + n * 0.011
    amp.gain.linearRampToValueAtTime(peak, at + 0.001)
    amp.gain.exponentialRampToValueAtTime(peak * 0.25, at + 0.009)
  }
  // A short gated noise tail over a falling drum tone gives the backbeat its tape-era snare sound.
  amp.gain.linearRampToValueAtTime(peak * 0.8, t + 0.036)
  amp.gain.exponentialRampToValueAtTime(peak * 0.24, t + 0.135)
  amp.gain.linearRampToValueAtTime(0.0001, t + 0.155)
  source.connect(band)
  band.connect(amp)
  connectVoice(graph, amp, { bus: 'drums', until: t + 0.32, reverb: 0.18 })

  const skin = oscillator(ctx, 'triangle', 235, t, t + 0.28)
  skin.frequency.setValueAtTime(235, t)
  skin.frequency.exponentialRampToValueAtTime(165, t + 0.09)
  const tone = ctx.createGain()
  decayEnvelope(tone.gain, t, 0.26 * vel, 0.003, 0.25)
  skin.connect(tone)
  connectVoice(graph, tone, { bus: 'drums', until: t + 0.28, reverb: 0.12 })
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
/** Tape rewind: a short pitched whine falling through a closing lowpass plus a thin band of noise sinking with it, kept well under the scene whooshes. */
function playRewindSweep(graph: SynthGraph, event: SweepEvent): void {
  const { ctx } = graph
  const rng = mulberry32((event.seed ?? 0) >>> 0)
  const end = event.t + event.dur
  const stop = end + 0.08

  const from = 1300 + rng() * 200
  const to = 170 + rng() * 30
  const whine = oscillator(ctx, 'triangle', from, event.t, stop)
  whine.frequency.setValueAtTime(from, event.t)
  whine.frequency.exponentialRampToValueAtTime(to, end)
  const lowpass = ctx.createBiquadFilter()
  lowpass.type = 'lowpass'
  lowpass.Q.value = 1.2
  lowpass.frequency.setValueAtTime(3200, event.t)
  lowpass.frequency.exponentialRampToValueAtTime(500, end)
  const whineAmp = ctx.createGain()
  whineAmp.gain.setValueAtTime(0.0001, event.t)
  whineAmp.gain.exponentialRampToValueAtTime(0.07 * event.level, event.t + event.dur * 0.15)
  whineAmp.gain.exponentialRampToValueAtTime(0.0001, end)
  whine.connect(lowpass)
  lowpass.connect(whineAmp)
  connectVoice(graph, whineAmp, { bus: 'fx', until: stop, reverb: 0.15 })

  // Its own noise offset keeps the shared noise-offset stream, and so every other voice, untouched.
  const hiss = ctx.createBufferSource()
  hiss.buffer = graph.noise
  hiss.loop = true
  hiss.start(event.t, rng() * Math.max(0, graph.noise.duration - 3))
  hiss.stop(stop)
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.Q.value = 1.4
  band.frequency.setValueAtTime(5200, event.t)
  band.frequency.exponentialRampToValueAtTime(600, end)
  const hissAmp = ctx.createGain()
  hissAmp.gain.setValueAtTime(0.0001, event.t)
  hissAmp.gain.exponentialRampToValueAtTime(0.12 * event.level, event.t + event.dur * 0.25)
  hissAmp.gain.exponentialRampToValueAtTime(0.0001, end)
  const pan = ctx.createStereoPanner()
  pan.pan.setValueAtTime(0.4, event.t)
  pan.pan.linearRampToValueAtTime(-0.4, end)
  hiss.connect(band)
  band.connect(hissAmp)
  hissAmp.connect(pan)
  connectVoice(graph, pan, { bus: 'fx', until: stop, reverb: 0.2 })
}

export function playSweep(graph: SynthGraph, event: SweepEvent): void {
  if (event.direction === 'down') return playRewindSweep(graph, event)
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
