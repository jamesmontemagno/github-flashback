/**
 * SHARED CONTRACT for the video pipeline.
 *  - src/video/timeline/** and src/repo/video.ts build a `VideoProject` with deterministic renderFrame(t).
 *  - src/video/audio/**   turns a project's cues into a synthesized soundtrack `AudioBuffer`.
 *  - src/video/export/**  encodes frames + audio into an MP4 (WebCodecs) or WebM (MediaRecorder) `Blob`.
 * The live preview and the export call the SAME `renderFrame`, so what you see is what you download.
 */
import type { Ctx2D, Size, VideoAspectId } from '../render/types.ts'
import type { MusicStyleId } from './audio/styles.ts'

export const VIDEO_FPS = 30
/** Opening mechanical cue (deck latch or instant camera shutter), in seconds. */
export const LATCH_AT = 1.1

export type AudioCueKind =
  | 'latch' // cassette slipping into the deck
  | 'shutter' // instant camera and print rollers
  | 'whoosh' // scene transition sweep
  | 'rewind' // tape-scrub transition: short downward pitched sweep with filtered noise
  | 'hit' // big number slam / low impact
  | 'tick' // counting tick (use intensity 0..1 for pitch)
  | 'chime' // positive highlight
  | 'sparkle' // Copilot / delight
  | 'riser' // build-up into a reveal (use duration)
  | 'pop' // small UI pop
  | 'finale' // closing chord

export interface AudioCue {
  /** seconds from video start */
  t: number
  kind: AudioCueKind
  /** 0..1, default 0.7 */
  intensity?: number
  /** seconds, for cues with a tail (riser, finale) */
  duration?: number
}

export interface VideoScene {
  id: string // 'intro' | 'totals' | 'busiest' | 'rhythm' | 'languages' | 'repos' | 'streak' | 'copilot' | 'archetype' | 'outro' ...
  title: string
  /** Spoken description when the short timeline title omits data visible on the frame. */
  alt?: string
  /** seconds */
  start: number
  end: number
}

export interface VideoProject {
  aspect: VideoAspectId
  size: Size
  /** Total seconds, including credits and the finale. */
  duration: number
  fps: number
  scenes: VideoScene[]
  /** Musical/FX events; audio is derived purely from these (+ the seed) so it stays in sync. */
  cues: AudioCue[]
  /** Deterministic seed for audio + particle randomness (derive from username+year). */
  seed: number
  /** Soundtrack flavour, usually the viewer's archetype. Omitted = default upbeat style. */
  musicStyle?: MusicStyleId
  /** Load fonts/images used by the frames. Must resolve before the first renderFrame. */
  preload(): Promise<void>
  /** Draw the complete frame at time `t` seconds (0..duration). Must be pure w.r.t. `t` (no wall-clock). */
  renderFrame(ctx: Ctx2D, t: number): void
}

export interface SoundtrackOptions {
  /** 44100 or 48000. Default 48000. */
  sampleRate?: number
  /** stereo by default */
  channels?: 1 | 2
}

/** What the audio module needs from a project (keeps it decoupled from rendering). */
export interface SoundtrackInput {
  duration: number
  cues: AudioCue[]
  scenes: VideoScene[]
  seed: number
  style?: MusicStyleId
}

/** The soundtrack input for a project (single source so every caller passes the same style). */
export function soundtrackInputFor(project: VideoProject): SoundtrackInput {
  return { duration: project.duration, cues: project.cues, scenes: project.scenes, seed: project.seed, style: project.musicStyle }
}

export type ExportFormat = 'mp4' | 'webm'

export interface ExportSupport {
  /** WebCodecs H.264 + AAC -> MP4 (preferred). */
  mp4: boolean
  /** MediaRecorder WebM fallback. */
  webm: boolean
  /** Which format `exportVideo` will pick by default. */
  preferred: ExportFormat | null
  /** Human-readable reason when neither works (shown in UI). */
  reason?: string
  /** Probe details (which engine/codecs were found). Informational; the UI may show it in diagnostics. */
  details?: ExportSupportDetails
}

export interface ExportSupportDetails {
  webCodecs: boolean
  mediaRecorder: boolean
  /** Codec combos chosen for the WebCodecs path, e.g. "avc+aac", "vp9+opus"; null if that container is unavailable. */
  mp4Codecs: string | null
  webmCodecs: string | null
  /** MIME type MediaRecorder would use for the real-time fallback, if any. */
  recorderMime: string | null
}

export interface ExportProgress {
  phase: 'preparing' | 'rendering' | 'encoding' | 'muxing' | 'done'
  /** 0..1 overall */
  fraction: number
  frame?: number
  totalFrames?: number
}

export interface ExportMeta {
  username: string
  year: number
  /** Optional file-name tag for a variant cut, e.g. `copilot`. */
  variant?: string
}

export interface ExportOptions {
  project: VideoProject
  /** Pre-rendered soundtrack, or null/undefined for a silent video. */
  audio?: AudioBuffer | null
  format?: ExportFormat
  /** bits per second; sensible defaults per aspect */
  videoBitrate?: number
  /** bits per second; default 128 kbps (AAC/Opus) */
  audioBitrate?: number
  /** Used only for the suggested file name. */
  meta?: ExportMeta
  /** Skip WebCodecs and use the real-time MediaRecorder path (for testing / known-bad encoders). */
  forceFallback?: boolean
  onProgress?: (p: ExportProgress) => void
  /** Aborting rejects `exportVideo` with `AbortedError` (src/data/errors.ts) and releases all encoders. */
  signal?: AbortSignal
}

export interface ExportResult {
  blob: Blob
  mime: string
  /** 'mp4' | 'webm' */
  extension: ExportFormat
  codec: string
  durationSeconds: number
  hasAudio: boolean
  /** Suggested file name, e.g. "github-flashback-2026-octocat-vertical.mp4" */
  fileName: string
  /** Which pipeline produced the file. */
  engine?: 'webcodecs' | 'mediarecorder'
}
