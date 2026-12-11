/** Turns a plan into time-stamped jobs and renders them "just in time" so the offline graph never holds hundreds of idle voices. */
import { playCue } from './cues.ts'
import { playDrum, playSweep } from './drums.ts'
import { createGraph } from './graph.ts'
import { planIntensityAt } from './plan.ts'
import type { SoundtrackPlan } from './planTypes.ts'
import { playBass, playGlint, playLead, playPad, playPluck } from './voices.ts'

/** One voice to instantiate: `run` builds its nodes, all of which start at or after `t`. */
export interface VoiceJob {
  t: number
  run: () => void
}

/** How far ahead of its start time a voice is created, in seconds. */
export const JIT_LOOKAHEAD = 0.3
const JIT_CHUNK = 0.5

export interface SoundtrackSchedule {
  jobs: VoiceJob[]
  /** Disconnect voices that have finished by context time `now`. */
  release(now: number): void
}

/** Plan -> voice jobs, sorted by start time (stable, so layer order is the tie-break). */
export function buildVoiceJobs(ctx: BaseAudioContext, plan: SoundtrackPlan): SoundtrackSchedule {
  const graph = createGraph(ctx, plan)
  const jobs: VoiceJob[] = []
  for (const pad of plan.pads) jobs.push({ t: pad.t, run: () => playPad(graph, pad) })
  for (const note of plan.lead) jobs.push({ t: note.t, run: () => playLead(graph, note) })
  for (const note of plan.arp) jobs.push({ t: note.t, run: () => playPluck(graph, note, planIntensityAt(plan, note.t)) })
  for (const note of plan.sparkle) jobs.push({ t: note.t, run: () => playGlint(graph, note) })
  for (const note of plan.bass) jobs.push({ t: note.t, run: () => playBass(graph, note) })
  for (const drum of plan.drums) jobs.push({ t: drum.t, run: () => playDrum(graph, drum) })
  for (const sweep of plan.sweeps) jobs.push({ t: sweep.t, run: () => playSweep(graph, sweep) })
  for (const cue of plan.cues) jobs.push({ t: cue.t, run: () => playCue(graph, plan, cue) })
  return { jobs: jobs.sort((a, b) => a.t - b.t), release: (now) => graph.release(now) }
}

/** Instantiate every job immediately. Fine for short contexts and tools; slow for long renders (see `renderJustInTime`). */
export function scheduleSoundtrack(ctx: BaseAudioContext, plan: SoundtrackPlan): void {
  for (const job of buildVoiceJobs(ctx, plan).jobs) job.run()
}

/**
 * Render with voices created in small batches via `OfflineAudioContext.suspend`, and finished voices disconnected.
 * Browsers pull every node still connected to the destination on every render quantum (idle, not-yet-started,
 * and long-finished voices alike), so scheduling the whole track up front, or never disconnecting, grows the cost
 * quadratically with the number of notes.
 */
export function renderJustInTime(ctx: OfflineAudioContext, schedule: SoundtrackSchedule): Promise<AudioBuffer> {
  const { jobs } = schedule
  return new Promise<AudioBuffer>((resolve, reject) => {
    let next = 0
    const flush = (until: number): void => {
      while (next < jobs.length && jobs[next].t < until) jobs[next++].run()
    }
    try {
      flush(JIT_LOOKAHEAD + JIT_CHUNK)
      const total = ctx.length / ctx.sampleRate
      for (let at = JIT_CHUNK; at < total; at += JIT_CHUNK) {
        const until = at + JIT_LOOKAHEAD + JIT_CHUNK
        ctx
          .suspend(at)
          .then(() => {
            schedule.release(ctx.currentTime)
            flush(until)
            return ctx.resume()
          })
          .catch(reject)
      }
    } catch (error) {
      reject(error)
      return
    }
    ctx.startRendering().then(resolve, reject)
  })
}
