/**
 * Primary export engine: render frames offline (as fast as the encoder accepts them) with WebCodecs and mux with
 * mediabunny into MP4 / WebM. mediabunny is imported lazily so it only loads when an export actually starts.
 */
import { AbortedError } from '../../data/errors.ts'
import type { ExportOptions, ExportResult } from '../types.ts'
import { describeCodecs } from './codecs.ts'
import type { WebCodecsPlan } from './codecs.ts'
import { ExportFailedError } from './errors.ts'
import { raceAbort } from './abort.ts'
import { exportFileName } from './filename.ts'
import { createProgressReporter } from './progress.ts'
import { createYielder } from './yield.ts'

/** Audio is fed in chunks this long, staying about `AUDIO_LEAD` seconds ahead of the video timestamp. */
const AUDIO_CHUNK_SECONDS = 0.5
const AUDIO_LEAD_SECONDS = 1

type FrameContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

interface FrameSurface {
  canvas: HTMLCanvasElement | OffscreenCanvas
  ctx: FrameContext
}

/** Same kind of surface as the live preview (a canvas element) when a DOM exists; OffscreenCanvas in workers. */
function createFrameSurface(width: number, height: number): FrameSurface {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new ExportFailedError('Could not create a 2D canvas context for rendering.')
    return { canvas, ctx }
  }
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new ExportFailedError('Could not create a 2D canvas context for rendering.')
  return { canvas, ctx }
}

/** Copy `[start, end)` frames of `source` into a standalone AudioBuffer for the encoder. */
export function sliceAudioBuffer(source: AudioBuffer, start: number, end: number): AudioBuffer {
  const length = Math.max(1, end - start)
  const chunk = new AudioBuffer({
    length,
    numberOfChannels: source.numberOfChannels,
    sampleRate: source.sampleRate,
  })
  for (let c = 0; c < source.numberOfChannels; c++) {
    chunk.copyToChannel(source.getChannelData(c).subarray(start, start + length) as Float32Array<ArrayBuffer>, c)
  }
  return chunk
}

export async function exportWithWebCodecs(options: ExportOptions, plan: WebCodecsPlan): Promise<ExportResult> {
  const { project, signal } = options
  const { fps, size } = project
  const totalFrames = Math.max(1, Math.round(project.duration * fps))
  const duration = totalFrames / fps
  const progress = createProgressReporter(options.onProgress, totalFrames)
  const throwIfAborted = (): void => {
    if (signal?.aborted) throw new AbortedError()
  }

  throwIfAborted()
  progress.report('preparing', 0)
  const mediabunny = await raceAbort(import('mediabunny'), signal)
  const { Output, Mp4OutputFormat, WebMOutputFormat, BufferTarget, CanvasSource, AudioBufferSource, Quality } = mediabunny

  const target = new BufferTarget()
  const output = new Output({
    format: plan.format === 'mp4' ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(),
    target,
  })

  // Resolves/rejects on abort so a pending encoder await never hangs after cancel().
  let rejectOnAbort: (reason: unknown) => void = () => {}
  const abortGate = new Promise<never>((_, reject) => {
    rejectOnAbort = reject
  })
  abortGate.catch(() => {})
  const onAbort = (): void => {
    rejectOnAbort(new AbortedError())
    void output.cancel().catch(() => {})
  }
  signal?.addEventListener('abort', onAbort, { once: true })
  const guard = <T>(promise: Promise<T>): Promise<T> => {
    promise.catch(() => {})
    return Promise.race([promise, abortGate])
  }

  try {
    await guard(project.preload())
    throwIfAborted()

    const surface = createFrameSurface(size.width, size.height)
    const videoSource = new CanvasSource(surface.canvas, {
      codec: plan.video,
      quality: new Quality({ bitrate: plan.videoBitrate }),
      keyFrameInterval: 2,
      latencyMode: 'quality',
    })
    output.addVideoTrack(videoSource, { frameRate: fps })

    const audio = plan.audio ? (options.audio ?? null) : null
    let audioSource: InstanceType<typeof AudioBufferSource> | null = null
    let audioFrames = 0
    if (audio && plan.audio) {
      audioSource = new AudioBufferSource({ codec: plan.audio, quality: new Quality({ bitrate: plan.audioBitrate }) })
      output.addAudioTrack(audioSource)
      audioFrames = Math.min(audio.length, Math.round(duration * audio.sampleRate))
    }
    let audioFed = 0
    const feedAudio = async (untilSeconds: number): Promise<void> => {
      if (!audio || !audioSource) return
      const wanted = Math.min(audioFrames, Math.round(untilSeconds * audio.sampleRate))
      const chunkFrames = Math.round(AUDIO_CHUNK_SECONDS * audio.sampleRate)
      while (audioFed < wanted) {
        const end = Math.min(audioFrames, audioFed + chunkFrames)
        await guard(audioSource.add(sliceAudioBuffer(audio, audioFed, end)))
        audioFed = end
      }
    }

    await guard(output.start())
    progress.report('preparing', 1)

    const maybeYield = createYielder()
    for (let i = 0; i < totalFrames; i++) {
      throwIfAborted()
      const t = i / fps
      project.renderFrame(surface.ctx, t)
      await guard(videoSource.add(t, 1 / fps))
      await feedAudio(t + AUDIO_LEAD_SECONDS)
      progress.report('rendering', (i + 1) / totalFrames, i + 1)
      await maybeYield()
    }

    throwIfAborted()
    await feedAudio(duration)
    progress.report('encoding', 0, totalFrames)
    videoSource.close()
    audioSource?.close()
    progress.report('muxing', 0, totalFrames)
    await guard(output.finalize())
    throwIfAborted()

    const buffer = target.buffer
    if (!buffer) throw new ExportFailedError('The muxer produced no output.')
    const mime = plan.format === 'mp4' ? 'video/mp4' : 'video/webm'
    progress.report('done', 1, totalFrames)
    return {
      blob: new Blob([buffer], { type: mime }),
      mime,
      extension: plan.format,
      codec: describeCodecs(plan),
      durationSeconds: duration,
      hasAudio: audioSource !== null,
      fileName: exportFileName(project.aspect, plan.format, options.meta),
      engine: 'webcodecs',
    }
  } catch (error) {
    await output.cancel().catch(() => {})
    if (signal?.aborted || error instanceof AbortedError) throw new AbortedError()
    if (error instanceof ExportFailedError) throw error
    throw new ExportFailedError(`Video encoding failed: ${error instanceof Error ? error.message : String(error)}`, {
      cause: error,
    })
  } finally {
    signal?.removeEventListener('abort', onAbort)
  }
}
