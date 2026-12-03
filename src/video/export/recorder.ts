/**
 * Fallback export engine for browsers without a usable WebCodecs encoder: plays the project onto a canvas in REAL TIME
 * and records `canvas.captureStream()` (+ the soundtrack through a MediaStreamAudioDestinationNode) with MediaRecorder.
 * Takes as long as the video lasts, and a hidden tab can stall it; the UI should say so.
 */
import { AbortedError } from '../../data/errors.ts'
import type { ExportOptions, ExportResult } from '../types.ts'
import type { RecorderPlan } from './codecs.ts'
import { ExportFailedError } from './errors.ts'
import { raceAbort } from './abort.ts'
import { exportFileName } from './filename.ts'
import { createProgressReporter } from './progress.ts'
import { remuxRecording } from './remux.ts'

type CaptureTrack = MediaStreamTrack & { requestFrame?: () => void }

/** A real-time recording keeping fewer than this share of the nominal frames is treated as failed. */
const MIN_RECORDED_FRAME_RATIO = 0.1

/** Next animation tick: rAF while visible; a short timeout when the tab is hidden (audio playback keeps it unthrottled). */
function nextTick(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function' && document.visibilityState === 'visible') {
      requestAnimationFrame(() => resolve())
    } else {
      setTimeout(resolve, 16)
    }
  })
}

/**
 * `resume()` resolves before the audio device actually runs: `currentTime` can stay at 0 for over a second. Recording
 * before it moves puts a frozen first frame in the video and starts the audio track late, so wait for the clock.
 */
async function waitForAudioClock(context: AudioContext, throwIfAborted: () => void, timeoutMs = 4000): Promise<void> {
  const started = performance.now()
  while (context.currentTime === 0 && performance.now() - started < timeoutMs) {
    throwIfAborted()
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

export async function exportWithMediaRecorder(options: ExportOptions, plan: RecorderPlan): Promise<ExportResult> {
  const { project, signal } = options
  const { size, fps, duration } = project
  const totalFrames = Math.max(1, Math.round(duration * fps))
  const progress = createProgressReporter(options.onProgress, totalFrames)
  const throwIfAborted = (): void => {
    if (signal?.aborted) throw new AbortedError()
  }

  throwIfAborted()
  progress.report('preparing', 0)
  await raceAbort(project.preload(), signal)
  throwIfAborted()

  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new ExportFailedError('Could not create a 2D canvas context for rendering.')
  project.renderFrame(ctx, 0)

  // captureStream(0) + requestFrame() snapshots exactly the frames we draw; fall back to a fixed-rate capture.
  const manual = 'requestFrame' in CanvasCaptureMediaStreamTrack.prototype
  const stream = canvas.captureStream(manual ? 0 : fps)
  const videoTrack = stream.getVideoTracks()[0] as CaptureTrack | undefined
  if (!videoTrack) throw new ExportFailedError('The canvas did not provide a video track.')

  let audioContext: AudioContext | null = null
  let audioSource: AudioBufferSourceNode | null = null
  const audio = options.audio ?? null
  if (audio) {
    audioContext = new AudioContext({ sampleRate: audio.sampleRate })
    const destination = audioContext.createMediaStreamDestination()
    audioSource = audioContext.createBufferSource()
    audioSource.buffer = audio
    audioSource.connect(destination)
    for (const track of destination.stream.getAudioTracks()) stream.addTrack(track)
  }

  let recorder: MediaRecorder
  try {
    recorder = new MediaRecorder(stream, {
      mimeType: plan.mime,
      videoBitsPerSecond: plan.videoBitrate,
      ...(audio ? { audioBitsPerSecond: plan.audioBitrate } : {}),
    })
  } catch (error) {
    for (const track of stream.getTracks()) track.stop()
    if (audioContext) void audioContext.close()
    throw new ExportFailedError(`MediaRecorder could not start: ${error instanceof Error ? error.message : String(error)}`, {
      cause: error,
    })
  }
  const chunks: Blob[] = []
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data)
  }
  const stopped = new Promise<void>((resolve, reject) => {
    recorder.onstop = () => resolve()
    recorder.onerror = () => reject(new ExportFailedError('MediaRecorder reported an error.'))
  })
  stopped.catch(() => {})

  const cleanup = (): void => {
    if (recorder.state !== 'inactive') {
      try {
        recorder.stop()
      } catch {
        // already stopped
      }
    }
    for (const track of stream.getTracks()) track.stop()
    try {
      audioSource?.stop()
    } catch {
      // never started
    }
    if (audioContext && audioContext.state !== 'closed') void audioContext.close()
  }

  try {
    if (audioContext) {
      await audioContext.resume()
      await waitForAudioClock(audioContext, throwIfAborted)
    }
    progress.report('preparing', 1)
    const clock =
      audioContext && audioContext.currentTime > 0
        ? (() => {
            const origin = audioContext.currentTime
            return () => audioContext.currentTime - origin
          })()
        : (() => {
            const origin = performance.now()
            return () => (performance.now() - origin) / 1000
          })()

    recorder.start(1000)
    audioSource?.start()
    let frame = 0
    let t = clock()
    while (t < duration) {
      throwIfAborted()
      project.renderFrame(ctx, t)
      videoTrack.requestFrame?.()
      frame = Math.min(totalFrames, frame + 1)
      progress.report('rendering', t / duration, frame)
      await nextTick()
      t = clock()
    }
    project.renderFrame(ctx, duration)
    videoTrack.requestFrame?.()
    progress.report('encoding', 0, totalFrames)
    await nextTick()
    recorder.stop()
    await stopped
    throwIfAborted()

    progress.report('muxing', 0, totalFrames)
    const raw = new Blob(chunks, { type: plan.mime.split(';')[0] })
    const { blob, videoFrames } = await remuxRecording(raw, plan.format)
    // A recording that kept a handful of frames is a silent failure (encoder starved); better to say so.
    if (videoFrames !== null && videoFrames < Math.max(2, totalFrames * MIN_RECORDED_FRAME_RATIO)) {
      throw new ExportFailedError(`The browser recorded only ${videoFrames} video frames; please try again.`)
    }
    progress.report('done', 1, totalFrames)
    return {
      blob,
      mime: blob.type || raw.type,
      extension: plan.format,
      codec: plan.mime.replace(/^video\/(webm|mp4);?\s*(codecs=)?/, '') || plan.format,
      durationSeconds: duration,
      hasAudio: audio !== null,
      fileName: exportFileName(project.aspect, plan.format, options.meta),
      engine: 'mediarecorder',
    }
  } catch (error) {
    if (signal?.aborted || error instanceof AbortedError) throw new AbortedError()
    if (error instanceof ExportFailedError) throw error
    throw new ExportFailedError(`Recording failed: ${error instanceof Error ? error.message : String(error)}`, {
      cause: error,
    })
  } finally {
    cleanup()
  }
}
