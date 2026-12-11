/** Melodic voices: stereo pads, a gliding lead, filtered plucks, glassy keys, and sub bass. */
import type { NoteEvent, PadEvent } from './planTypes.ts'
import { connectVoice, createFilter, decayEnvelope, oscillator, sustainEnvelope } from './graph.ts'
import type { SynthGraph } from './graph.ts'
import { midiToHz } from './theory.ts'

export function playPad(graph: SynthGraph, event: PadEvent): void {
  const { ctx, rng } = graph
  const end = event.t + event.dur
  const stop = end + 0.05

  const amp = ctx.createGain()
  sustainEnvelope(amp.gain, event.t, event.dur, 0.26 * event.level, 0.65, 0.9)

  const filter = createFilter(ctx)
  filter.type = 'lowpass'
  const cutoff = (650 + 2700 * event.brightness) * graph.timbre.tone
  filter.frequency.value = cutoff
  filter.Q.value = 0.7

  const lfo = oscillator(ctx, 'sine', 0.12 + rng() * 0.16, event.t, stop)
  const lfoDepth = ctx.createGain()
  lfoDepth.gain.value = cutoff * 0.28
  lfo.connect(lfoDepth)
  lfoDepth.connect(filter.frequency)

  const left = ctx.createStereoPanner()
  left.pan.value = -0.65
  const right = ctx.createStereoPanner()
  right.pan.value = 0.65
  const center = ctx.createGain()
  const sideGain = 0.34
  const mixBus = ctx.createGain()
  left.connect(mixBus)
  right.connect(mixBus)
  center.connect(mixBus)
  mixBus.connect(filter)
  filter.connect(amp)

  for (const note of event.notes) {
    const hz = midiToHz(note)
    const a = oscillator(ctx, 'sawtooth', hz, event.t, stop, -(5 + rng() * 5))
    const b = oscillator(ctx, 'sawtooth', hz, event.t, stop, 5 + rng() * 5)
    const c = oscillator(ctx, 'triangle', hz, event.t, stop)
    const ga = ctx.createGain()
    const gb = ctx.createGain()
    const gc = ctx.createGain()
    ga.gain.value = sideGain
    gb.gain.value = sideGain
    gc.gain.value = 0.3
    a.connect(ga)
    ga.connect(left)
    b.connect(gb)
    gb.connect(right)
    c.connect(gc)
    gc.connect(center)
  }
  connectVoice(graph, amp, { bus: 'music', until: stop, reverb: 0.5 })
}

/** Twin analog voices scoop into the note, then settle into a slight vibrato on longer notes. */
export function playLead(graph: SynthGraph, { t, dur, midi, vel, pan }: NoteEvent): void {
  const { ctx, timbre } = graph
  const hz = midiToHz(midi)
  const stop = t + dur + 0.05
  const filter = createFilter(ctx)
  filter.type = 'lowpass'
  filter.frequency.setValueAtTime(hz * 5 * timbre.tone, t)
  filter.frequency.exponentialRampToValueAtTime(hz * 2.2, t + dur)
  const vibrato = oscillator(ctx, 'sine', 4.8, t, stop)
  const depth = ctx.createGain()
  depth.gain.setValueAtTime(0, t)
  depth.gain.linearRampToValueAtTime(7, t + 0.45)
  vibrato.connect(depth)
  for (const [wave, cents] of [['sawtooth', -5], ['triangle', 5]] as const) {
    const voice = oscillator(ctx, wave, hz, t, stop, cents)
    voice.frequency.setValueAtTime(hz * 0.96, t)
    voice.frequency.exponentialRampToValueAtTime(hz, t + 0.065)
    depth.connect(voice.detune)
    voice.connect(filter)
  }
  const amp = ctx.createGain()
  sustainEnvelope(amp.gain, t, dur, 0.15 * vel, 0.038, 0.14)
  filter.connect(amp)
  connectVoice(graph, amp, { bus: 'music', until: stop, pan, delay: 0.38, reverb: 0.34 })
}

export function playPluck(graph: SynthGraph, event: NoteEvent, brightness: number): void {
  const { ctx, timbre } = graph
  const hz = midiToHz(event.midi)
  const decay = Math.max(0.22, event.dur * 1.1)
  const stop = event.t + decay + 0.1

  const amp = ctx.createGain()
  decayEnvelope(amp.gain, event.t, 0.76 * event.vel, 0.004, decay)

  const filter = createFilter(ctx)
  filter.type = 'lowpass'
  filter.Q.value = 2.2
  const open = (1600 + 3800 * brightness * event.vel) * timbre.tone
  filter.frequency.setValueAtTime(open, event.t)
  filter.frequency.exponentialRampToValueAtTime(520, event.t + decay * 0.8)

  const a = oscillator(ctx, timbre.arpWave, hz, event.t, stop, -7)
  const b = oscillator(ctx, timbre.arpWave, hz, event.t, stop, 7)
  const sub = oscillator(ctx, 'sine', hz, event.t, stop)
  const mix = ctx.createGain()
  // A square carries ~4.8 dB more power than a saw or triangle of the same peak, so trim it to keep the arp in balance.
  mix.gain.value = timbre.arpWave === 'square' ? 0.3 : 0.5
  const subGain = ctx.createGain()
  subGain.gain.value = 0.35
  a.connect(mix)
  b.connect(mix)
  sub.connect(subGain)
  mix.connect(filter)
  subGain.connect(filter)
  filter.connect(amp)
  connectVoice(graph, amp, { bus: 'music', until: stop, pan: event.pan, reverb: 0.28, delay: 0.32 })
}

/** High, glassy bell-ish note for the Copilot "sparkle" layer. */
export function playGlint(graph: SynthGraph, event: NoteEvent): void {
  const { ctx } = graph
  const hz = midiToHz(event.midi)
  const decay = 0.6
  const stop = event.t + decay + 0.1
  const amp = ctx.createGain()
  decayEnvelope(amp.gain, event.t, 0.3 * event.vel, 0.003, decay)
  const carrier = oscillator(ctx, 'sine', hz, event.t, stop)
  const overtone = oscillator(ctx, 'sine', hz * 2.76, event.t, stop)
  const overtoneGain = ctx.createGain()
  decayEnvelope(overtoneGain.gain, event.t, 0.25, 0.002, 0.18)
  carrier.connect(amp)
  overtone.connect(overtoneGain)
  overtoneGain.connect(amp)
  connectVoice(graph, amp, { bus: 'music', until: stop, pan: event.pan, reverb: 0.55, delay: 0.45 })
}

export function playBass(graph: SynthGraph, event: NoteEvent): void {
  const { ctx } = graph
  const hz = midiToHz(event.midi)
  const dur = Math.max(0.12, event.dur)
  const stop = event.t + dur + 0.08

  const amp = ctx.createGain()
  sustainEnvelope(amp.gain, event.t, dur + 0.04, 0.19 * event.vel, 0.008, 0.07)

  const filter = createFilter(ctx)
  filter.type = 'lowpass'
  filter.Q.value = 1.4
  filter.frequency.setValueAtTime(900, event.t)
  filter.frequency.exponentialRampToValueAtTime(260, event.t + 0.18)

  const sine = oscillator(ctx, 'sine', hz, event.t, stop)
  const saw = oscillator(ctx, 'sawtooth', hz, event.t, stop, 4)
  const sawGain = ctx.createGain()
  sawGain.gain.value = 0.43
  sine.connect(filter)
  saw.connect(sawGain)
  sawGain.connect(filter)
  filter.connect(amp)
  connectVoice(graph, amp, { bus: 'music', until: stop })
}
