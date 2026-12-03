/** Offline soundtrack renderer: plan -> WebAudio graph -> OfflineAudioContext -> mastered AudioBuffer. */
import type { SoundtrackInput, SoundtrackOptions } from '../types.ts'
import { masterChannels } from './loudness.ts'
import type { MasterOptions, MasterReport } from './loudness.ts'
import type { MasterRequest, MasterResponse } from './masterWorker.ts'
import { planSoundtrack } from './plan.ts'
import type { SoundtrackPlan } from './planTypes.ts'
import { buildVoiceJobs, renderJustInTime } from './schedule.ts'

export interface RenderedSoundtrack {
  buffer: AudioBuffer
  plan: SoundtrackPlan
  report: MasterReport
  /** Wall-clock split of the work, for diagnostics. */
  timings: { offlineRenderMs: number; masterMs: number }
}

export interface DetailedSoundtrackOptions extends SoundtrackOptions {
  master?: MasterOptions
}

/** Mastering in a worker (transferred copies); falls back to the main thread if workers are unavailable or fail. */
async function masterOffThread(buffer: AudioBuffer, sampleRate: number, options?: MasterOptions): Promise<MasterReport> {
  const copies: Float32Array[] = []
  for (let c = 0; c < buffer.numberOfChannels; c++) copies.push(buffer.getChannelData(c).slice())
  if (typeof Worker !== 'undefined') {
    try {
      const response = await new Promise<MasterResponse>((resolve, reject) => {
        const worker = new Worker(new URL('./masterWorker.ts', import.meta.url), { type: 'module' })
        worker.onmessage = (event: MessageEvent<MasterResponse>) => {
          worker.terminate()
          resolve(event.data)
        }
        worker.onerror = (event) => {
          worker.terminate()
          reject(new Error(event.message || 'master worker failed'))
        }
        const request: MasterRequest = { channels: copies, sampleRate, options }
        worker.postMessage(request, copies.map((c) => c.buffer))
      })
      response.channels.forEach((data, c) => buffer.copyToChannel(data as Float32Array<ArrayBuffer>, c))
      return response.report
    } catch {
      // fall through to the main-thread path
    }
  }
  const channels: Float32Array[] = []
  for (let c = 0; c < buffer.numberOfChannels; c++) channels.push(buffer.getChannelData(c))
  return masterChannels(channels, sampleRate, options)
}

export async function renderSoundtrackDetailed(
  input: SoundtrackInput,
  options: DetailedSoundtrackOptions = {},
): Promise<RenderedSoundtrack> {
  const sampleRate = options.sampleRate ?? 48000
  const channelCount = options.channels ?? 2
  const plan = planSoundtrack(input)
  const length = Math.ceil(plan.duration * sampleRate)
  const ctx = new OfflineAudioContext(channelCount, length, sampleRate)
  const schedule = buildVoiceJobs(ctx, plan)
  const renderStart = performance.now()
  const buffer = await renderJustInTime(ctx, schedule)
  const masterStart = performance.now()
  const report = await masterOffThread(buffer, sampleRate, options.master)
  const masterEnd = performance.now()
  return {
    buffer,
    plan,
    report,
    timings: { offlineRenderMs: masterStart - renderStart, masterMs: masterEnd - masterStart },
  }
}

/** Render the full ~45 s soundtrack. 100 % synthesized, deterministic for a given `input.seed`. */
export async function renderSoundtrack(input: SoundtrackInput, options?: SoundtrackOptions): Promise<AudioBuffer> {
  return (await renderSoundtrackDetailed(input, options)).buffer
}
