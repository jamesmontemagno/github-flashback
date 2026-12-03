/**
 * Public export API.
 *
 *   detectExportSupport()  truthful capability probe (WebCodecs + mediabunny, MediaRecorder).
 *   exportVideo(options)   renders `project` (+ optional soundtrack) to an MP4/WebM Blob.
 *
 * Engines, in order: WebCodecs + mediabunny (offline, faster than real time), then a real-time MediaRecorder capture.
 * Abort rejects with `AbortedError` (src/data/errors.ts). Unsupported browsers reject with `ExportUnsupportedError`;
 * other failures reject with `ExportFailedError`.
 */
import { AbortedError } from '../../data/errors.ts'
import type { ExportOptions, ExportResult } from '../types.ts'
import { raceAbort } from './abort.ts'
import { browserCapabilities } from './capabilities.ts'
import { planExport } from './codecs.ts'
import type { ExportCapabilities } from './codecs.ts'
import { ExportFailedError, ExportUnsupportedError } from './errors.ts'
import { unsupportedReason } from './support.ts'
import { exportWithMediaRecorder } from './recorder.ts'
import { exportWithWebCodecs } from './webcodecs.ts'

export { detectExportSupport, buildSupport, unsupportedReason } from './support.ts'
export type { DetectOptions } from './support.ts'
export { exportFileName, sanitizeFileSegment } from './filename.ts'
export { ExportFailedError, ExportUnsupportedError } from './errors.ts'
export { defaultVideoBitrate, planExport } from './codecs.ts'

export interface ExportInternals {
  /** Inject capabilities (tests). */
  capabilities?: ExportCapabilities
}

export async function exportVideo(options: ExportOptions, internals: ExportInternals = {}): Promise<ExportResult> {
  const { project, signal } = options
  if (signal?.aborted) throw new AbortedError()
  // Probing codecs can take a moment on a cold start; show progress and stay cancellable meanwhile.
  options.onProgress?.({ phase: 'preparing', fraction: 0 })

  const caps = internals.capabilities ?? browserCapabilities()
  const plan = await raceAbort(
    planExport(
      {
        format: options.format,
        aspect: project.aspect,
        size: project.size,
        fps: project.fps,
        wantAudio: Boolean(options.audio),
        audioChannels: options.audio?.numberOfChannels,
        audioSampleRate: options.audio?.sampleRate,
        videoBitrate: options.videoBitrate,
        audioBitrate: options.audioBitrate,
        forceFallback: options.forceFallback,
      },
      caps,
    ),
    signal,
  )
  if (signal?.aborted) throw new AbortedError()

  if (plan.webcodecs) {
    try {
      return await exportWithWebCodecs(options, plan.webcodecs)
    } catch (error) {
      if (error instanceof AbortedError || signal?.aborted) throw new AbortedError()
      // Encoders can pass isConfigSupported and still fail at runtime; the recorder is the safety net.
      if (!plan.recorder) throw error
      console.warn('WebCodecs export failed, falling back to MediaRecorder', error)
    }
  }
  if (plan.recorder) {
    if (signal?.aborted) throw new AbortedError()
    return exportWithMediaRecorder(options, plan.recorder)
  }
  if (!plan.webcodecs) throw new ExportUnsupportedError(unsupportedReason(caps))
  throw new ExportFailedError('No export engine could complete the export.')
}
