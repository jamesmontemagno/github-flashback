/** Pure export planning: bitrates, codec preference, and engine choice from an injected capability probe. */
import type { Size, VideoAspectId } from '../../render/types.ts'
import type { ExportFormat } from '../types.ts'

export type WebCodecsVideoCodec = 'avc' | 'vp9' | 'av1' | 'vp8'
export type WebCodecsAudioCodec = 'aac' | 'opus'

export const DEFAULT_AUDIO_BITRATE = 128_000

const VIDEO_BITRATE_BY_ASPECT: Readonly<Record<VideoAspectId, number>> = {
  vertical: 8_000_000,
  landscape: 10_000_000,
  square: 7_000_000,
}

export function defaultVideoBitrate(aspect: VideoAspectId, size: Size, fps: number): number {
  const known = VIDEO_BITRATE_BY_ASPECT[aspect] as number | undefined
  if (known) return known
  return Math.round(size.width * size.height * fps * 0.13)
}

/** Preference order per container. MP4 prefers H.264 + AAC (plays everywhere); WebM is VP9/VP8 + Opus. */
export const CODEC_PREFERENCE: Readonly<
  Record<ExportFormat, { video: readonly WebCodecsVideoCodec[]; audio: readonly WebCodecsAudioCodec[] }>
> = {
  mp4: { video: ['avc', 'vp9', 'av1'], audio: ['aac', 'opus'] },
  webm: { video: ['vp9', 'vp8', 'av1'], audio: ['opus'] },
}

export interface VideoProbe {
  codec: WebCodecsVideoCodec
  width: number
  height: number
  bitrate: number
  frameRate: number
}

export interface AudioProbe {
  codec: WebCodecsAudioCodec
  channels: number
  sampleRate: number
  bitrate: number
}

/** What the browser can do. Injected so the planner is testable without WebCodecs. */
export interface ExportCapabilities {
  webCodecs: boolean
  mediaRecorder: boolean
  canEncodeVideo(probe: VideoProbe): Promise<boolean>
  canEncodeAudio(probe: AudioProbe): Promise<boolean>
  recorderSupports(mime: string): boolean
}

export interface ExportRequest {
  format?: ExportFormat
  aspect: VideoAspectId
  size: Size
  fps: number
  wantAudio: boolean
  audioChannels?: number
  audioSampleRate?: number
  videoBitrate?: number
  audioBitrate?: number
  /** Skip the WebCodecs engine entirely. */
  forceFallback?: boolean
}

export interface WebCodecsPlan {
  engine: 'webcodecs'
  format: ExportFormat
  video: WebCodecsVideoCodec
  /** null when no audio codec is encodable (or none was requested): the file will be silent. */
  audio: WebCodecsAudioCodec | null
  videoBitrate: number
  audioBitrate: number
}

export interface RecorderPlan {
  engine: 'mediarecorder'
  format: ExportFormat
  mime: string
  videoBitrate: number
  audioBitrate: number
}

export interface ExportPlan {
  webcodecs: WebCodecsPlan | null
  recorder: RecorderPlan | null
}

const WEBM_RECORDER_MIMES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm;codecs=av1,opus',
  'video/webm',
] as const

const MP4_RECORDER_MIMES = [
  'video/mp4;codecs=avc1.640028,mp4a.40.2',
  'video/mp4;codecs=avc1,mp4a.40.2',
  'video/mp4;codecs=avc1',
  'video/mp4',
] as const

export function recorderFormatOf(mime: string): ExportFormat {
  return mime.startsWith('video/mp4') ? 'mp4' : 'webm'
}

/** First MediaRecorder MIME type the browser accepts, trying the requested container first. */
export function selectRecorderMime(
  preferred: ExportFormat | undefined,
  isSupported: (mime: string) => boolean,
): string | null {
  const webmFirst = preferred !== 'mp4'
  const order = webmFirst
    ? [...WEBM_RECORDER_MIMES, ...MP4_RECORDER_MIMES]
    : [...MP4_RECORDER_MIMES, ...WEBM_RECORDER_MIMES]
  return order.find((mime) => isSupported(mime)) ?? null
}

async function chooseWebCodecs(
  format: ExportFormat,
  request: ExportRequest,
  caps: ExportCapabilities,
  videoBitrate: number,
  audioBitrate: number,
  wantAudio: boolean,
): Promise<WebCodecsPlan | null> {
  const preference = CODEC_PREFERENCE[format]
  const sampleRate = request.audioSampleRate ?? 48000
  const channels = request.audioChannels ?? 2
  for (const video of preference.video) {
    const videoOk = await caps.canEncodeVideo({
      codec: video,
      width: request.size.width,
      height: request.size.height,
      bitrate: videoBitrate,
      frameRate: request.fps,
    })
    if (!videoOk) continue
    if (!wantAudio) return { engine: 'webcodecs', format, video, audio: null, videoBitrate, audioBitrate }
    for (const audio of preference.audio) {
      if (await caps.canEncodeAudio({ codec: audio, channels, sampleRate, bitrate: audioBitrate })) {
        return { engine: 'webcodecs', format, video, audio, videoBitrate, audioBitrate }
      }
    }
  }
  return null
}

/**
 * Order the containers are tried in. With no explicit request, MP4 only wins when it can really be H.264 (the
 * widely playable combination); otherwise WebM (VP9 + Opus) is more dependable than VP9-in-MP4.
 */
async function pickWebCodecs(
  request: ExportRequest,
  caps: ExportCapabilities,
  videoBitrate: number,
  audioBitrate: number,
  wantAudio: boolean,
): Promise<WebCodecsPlan | null> {
  const choose = (format: ExportFormat): Promise<WebCodecsPlan | null> =>
    chooseWebCodecs(format, request, caps, videoBitrate, audioBitrate, wantAudio)
  if (request.format === 'webm') return (await choose('webm')) ?? (await choose('mp4'))
  const mp4 = await choose('mp4')
  if (request.format === 'mp4') return mp4 ?? (await choose('webm'))
  if (mp4?.video === 'avc') return mp4
  return (await choose('webm')) ?? mp4
}

/**
 * Decide how to export. Order: WebCodecs with audio (requested/preferred container first), then the real-time
 * MediaRecorder engine (keeps the music), and only as a last resort a silent WebCodecs file.
 */
export async function planExport(request: ExportRequest, caps: ExportCapabilities): Promise<ExportPlan> {
  const videoBitrate = request.videoBitrate ?? defaultVideoBitrate(request.aspect, request.size, request.fps)
  const audioBitrate = request.audioBitrate ?? DEFAULT_AUDIO_BITRATE
  const useWebCodecs = caps.webCodecs && !request.forceFallback

  let webcodecs: WebCodecsPlan | null = null
  if (useWebCodecs) webcodecs = await pickWebCodecs(request, caps, videoBitrate, audioBitrate, request.wantAudio)

  let recorder: RecorderPlan | null = null
  if (caps.mediaRecorder) {
    const mime = selectRecorderMime(request.format, (candidate) => caps.recorderSupports(candidate))
    if (mime) {
      recorder = { engine: 'mediarecorder', format: recorderFormatOf(mime), mime, videoBitrate, audioBitrate }
    }
  }

  if (!webcodecs && !recorder && request.wantAudio && useWebCodecs) {
    webcodecs = await pickWebCodecs(request, caps, videoBitrate, audioBitrate, false)
  }
  return { webcodecs, recorder }
}

export function describeCodecs(plan: WebCodecsPlan): string {
  return plan.audio ? `${plan.video}+${plan.audio}` : plan.video
}
