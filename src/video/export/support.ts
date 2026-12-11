import type { Size } from '../../render/types.ts'
import { videoSizes } from '../../render/types.ts'
import type { ExportFormat, ExportSupport } from '../types.ts'
import { VIDEO_FPS } from '../types.ts'
import { browserCapabilities } from './capabilities.ts'
import { describeCodecs, planExport, recorderFormatOf, selectRecorderMime } from './codecs.ts'
import type { ExportCapabilities, ExportPlan } from './codecs.ts'

export interface DetectOptions {
  /** Size the encoder is probed with (H.264 limits vary with resolution). Default 1080x1920. */
  size?: Size
  fps?: number
  /** Inject capabilities (tests). */
  capabilities?: ExportCapabilities
}

/** Pure: turn a plan + capabilities into the public `ExportSupport` summary. */
export async function buildSupport(
  caps: ExportCapabilities,
  size: Size,
  fps: number,
): Promise<ExportSupport> {
  const base = { aspect: 'vertical' as const, size, fps, wantAudio: true }
  const [auto, mp4Only, webmOnly]: ExportPlan[] = await Promise.all([
    planExport(base, caps),
    planExport({ ...base, format: 'mp4' }, caps),
    planExport({ ...base, format: 'webm' }, caps),
  ])

  const mp4Wc = mp4Only.webcodecs?.format === 'mp4' ? mp4Only.webcodecs : null
  const webmWc = webmOnly.webcodecs?.format === 'webm' ? webmOnly.webcodecs : null
  const recorderMp4 = caps.mediaRecorder && selectRecorderMime('mp4', (m) => caps.recorderSupports(m))?.startsWith('video/mp4')
  const recorderWebm = caps.mediaRecorder && selectRecorderMime('webm', (m) => caps.recorderSupports(m))?.startsWith('video/webm')
  const recorderMime = auto.recorder?.mime ?? null

  const mp4 = mp4Wc !== null || recorderMp4 === true
  const webm = webmWc !== null || recorderWebm === true
  let preferred: ExportFormat | null = null
  if (auto.webcodecs) preferred = auto.webcodecs.format
  else if (auto.recorder) preferred = recorderFormatOf(auto.recorder.mime)

  const support: ExportSupport = {
    mp4,
    webm,
    preferred,
    details: {
      webCodecs: caps.webCodecs,
      mediaRecorder: caps.mediaRecorder,
      mp4Codecs: mp4Wc ? describeCodecs(mp4Wc) : null,
      webmCodecs: webmWc ? describeCodecs(webmWc) : null,
      recorderMime,
    },
  }
  if (preferred === null) support.reason = unsupportedReason(caps)
  return support
}

export function unsupportedReason(caps: ExportCapabilities): string {
  if (!caps.webCodecs && !caps.mediaRecorder) {
    return 'This browser can neither encode video (WebCodecs) nor record a canvas (MediaRecorder). Try a recent Chrome, Edge, Safari, or Firefox.'
  }
  if (caps.webCodecs) {
    return 'This browser exposes video encoding, but none of the H.264, VP9, VP8, or AV1 encoders are usable here (hardware encoder missing or blocked).'
  }
  return 'This browser can record a canvas, but none of the WebM or MP4 video formats are available.'
}

/** Truthfully probes what this browser can export (real `isConfigSupported` / `isTypeSupported` calls). */
export async function detectExportSupport(options: DetectOptions = {}): Promise<ExportSupport> {
  const size = options.size ?? videoSizes.vertical
  const caps = options.capabilities ?? browserCapabilities()
  return buildSupport(caps, size, options.fps ?? VIDEO_FPS)
}
