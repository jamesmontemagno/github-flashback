/**
 * Browser-side half of the export spike. Playwright calls `window.harness.*`; large artifacts are handed back
 * through real browser downloads (`harness.download`) so they land on disk byte-for-byte.
 */
import { AbortedError } from '../src/data/errors.ts'
import type { VideoAspectId } from '../src/render/types.ts'
import { videoSizes } from '../src/render/types.ts'
import { describeSoundtrack, encodeWav, planSoundtrack, renderSoundtrackDetailed } from '../src/video/audio/index.ts'
import { playCue } from '../src/video/audio/cues.ts'
import { playDrum, playSweep } from '../src/video/audio/drums.ts'
import { createGraph } from '../src/video/audio/graph.ts'
import type { SynthGraph } from '../src/video/audio/graph.ts'
import { measureLoudness, samplePeak, toDb } from '../src/video/audio/loudness.ts'
import { planIntensityAt } from '../src/video/audio/plan.ts'
import { playBass, playLead, playPad, playPluck } from '../src/video/audio/voices.ts'
import { renderJustInTime } from '../src/video/audio/schedule.ts'
import type { VoiceJob } from '../src/video/audio/schedule.ts'
import { detectExportSupport, exportVideo } from '../src/video/export/index.ts'
import { remuxRecording } from '../src/video/export/remux.ts'
import { makeClickTrack, makeTestProject, realisticSoundtrackInput } from '../src/video/export/testProject.ts'
import type { ExportFormat, ExportProgress, ExportSupport } from '../src/video/types.ts'

type AudioSource = 'soundtrack' | 'click' | 'none'

interface ExportRunOptions {
  aspect: VideoAspectId
  duration: number
  audio: AudioSource
  format?: ExportFormat
  forceFallback?: boolean
  videoBitrate?: number
  abortAfterMs?: number
  seed?: number
}

interface MemorySample {
  tMs: number
  heapMB: number
}

interface ExportRunReport {
  ok: boolean
  errorName?: string
  errorMessage?: string
  fileName?: string
  mime?: string
  extension?: ExportFormat
  codec?: string
  engine?: string
  hasAudio?: boolean
  bytes?: number
  durationSeconds?: number
  elapsedMs: number
  encodeFps: number
  phases: { phase: string; atMs: number; fraction: number }[]
  progressMonotonic: boolean
  progressAfterAbort: number
  maxMainThreadStallMs: number
  p95MainThreadStallMs: number
  memory: MemorySample[]
  peakHeapMB: number
  audioRenderMs: number
}

interface RenderAudioReport {
  renderMs: number
  offlineRenderMs: number
  masterMs: number
  lufs: number
  peakDb: number
  gainDb: number
  maxReductionDb: number
  sampleRate: number
  channels: number
  length: number
  seconds: number
  tempo: number
  key: string
  progression: string
  cues: number
  wavBytes: number
}

interface DetectReport {
  userAgent: string
  support: ExportSupport
  videoEncoders: Record<string, boolean>
  audioEncoders: Record<string, boolean>
  nativeVideoConfigs: Record<string, boolean>
  recorderTypes: Record<string, boolean>
  crossOriginIsolated: boolean
}

const stash: { video: Blob | null; wav: Blob | null } = { video: null, wav: null }
const logEl = document.getElementById('log')
function log(message: string): void {
  if (logEl) logEl.textContent += `${message}\n`
}

function heapMB(): number {
  const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory
  return memory ? memory.usedJSHeapSize / 1048576 : 0
}

/** Samples heap and measures main-thread stalls (gap between 10 ms timer ticks) while an export runs. */
function startMonitor(): { stop: () => { memory: MemorySample[]; maxStall: number; p95Stall: number } } {
  const started = performance.now()
  const memory: MemorySample[] = []
  const gaps: number[] = []
  let last = performance.now()
  let lastSample = 0
  const id = setInterval(() => {
    const now = performance.now()
    gaps.push(now - last - 10)
    last = now
    if (now - lastSample >= 500) {
      lastSample = now
      memory.push({ tMs: Math.round(now - started), heapMB: Math.round(heapMB() * 10) / 10 })
    }
  }, 10)
  return {
    stop: () => {
      clearInterval(id)
      const sorted = [...gaps].sort((a, b) => a - b)
      const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 0
      return { memory, maxStall: Math.max(0, ...gaps), p95Stall: Math.max(0, p95) }
    },
  }
}

async function probeEncoders(): Promise<Omit<DetectReport, 'userAgent' | 'support' | 'crossOriginIsolated'>> {
  const mediabunny = await import('mediabunny')
  const videoEncoders: Record<string, boolean> = {}
  for (const codec of ['avc', 'vp9', 'av1', 'vp8', 'hevc'] as const) {
    for (const aspect of ['vertical', 'landscape'] as const) {
      const { width, height } = videoSizes[aspect]
      videoEncoders[`${codec}@${width}x${height}`] = await mediabunny.canEncodeVideo(codec, {
        width,
        height,
        bitrate: 8_000_000,
        frameRate: 30,
      })
    }
  }
  const audioEncoders: Record<string, boolean> = {}
  for (const codec of ['aac', 'opus'] as const) {
    audioEncoders[codec] = await mediabunny.canEncodeAudio(codec, { numberOfChannels: 2, sampleRate: 48000, bitrate: 128000 })
  }
  const nativeVideoConfigs: Record<string, boolean> = {}
  if (typeof VideoEncoder !== 'undefined') {
    for (const codec of ['avc1.640028', 'avc1.64002a', 'avc1.640032', 'avc1.4d0028', 'vp09.00.40.08', 'av01.0.08M.08', 'vp8']) {
      try {
        const result = await VideoEncoder.isConfigSupported({ codec, width: 1080, height: 1920, bitrate: 8_000_000, framerate: 30 })
        nativeVideoConfigs[`${codec}@1080x1920`] = result.supported === true
      } catch {
        nativeVideoConfigs[`${codec}@1080x1920`] = false
      }
    }
  }
  const recorderTypes: Record<string, boolean> = {}
  if (typeof MediaRecorder !== 'undefined') {
    for (const mime of [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm;codecs=av1,opus',
      'video/webm',
      'video/mp4;codecs=avc1.640028,mp4a.40.2',
      'video/mp4;codecs=avc1,mp4a.40.2',
      'video/mp4',
    ]) {
      recorderTypes[mime] = MediaRecorder.isTypeSupported(mime)
    }
  }
  return { videoEncoders, audioEncoders, nativeVideoConfigs, recorderTypes }
}

async function detect(): Promise<DetectReport> {
  const support = await detectExportSupport()
  return {
    userAgent: navigator.userAgent,
    support,
    crossOriginIsolated: self.crossOriginIsolated,
    ...(await probeEncoders()),
  }
}

async function renderAudio(options: { seed?: number; sampleRate?: number } = {}): Promise<RenderAudioReport> {
  const input = realisticSoundtrackInput(options.seed ?? 20260101)
  const started = performance.now()
  const { buffer, plan, report, timings } = await renderSoundtrackDetailed(input, { sampleRate: options.sampleRate ?? 48000 })
  const renderMs = performance.now() - started
  const channels: Float32Array[] = []
  for (let c = 0; c < buffer.numberOfChannels; c++) channels.push(buffer.getChannelData(c))
  const wav = encodeWav(channels, buffer.sampleRate, 'float32')
  stash.wav = new Blob([wav], { type: 'audio/wav' })
  const description = describeSoundtrack(input)
  return {
    renderMs: Math.round(renderMs),
    offlineRenderMs: Math.round(timings.offlineRenderMs),
    masterMs: Math.round(timings.masterMs),
    lufs: report.lufs,
    peakDb: report.peakDb,
    gainDb: report.gainDb,
    maxReductionDb: report.maxReductionDb,
    sampleRate: buffer.sampleRate,
    channels: buffer.numberOfChannels,
    length: buffer.length,
    seconds: buffer.duration,
    tempo: plan.bpm,
    key: description.key,
    progression: description.progression,
    cues: plan.cues.length,
    wavBytes: stash.wav.size,
  }
}

/** Diagnostic: render each layer alone (first `seconds` of the timeline), scheduled up front vs just in time, and report wall time. */
function layerJobs(plan: ReturnType<typeof planSoundtrack>): Record<string, (g: SynthGraph) => VoiceJob[]> {
  const jobsOf = <T extends { t: number }>(events: readonly T[], run: (event: T) => void): VoiceJob[] =>
    events.map((event) => ({ t: event.t, run: () => run(event) }))
  return {
    graphOnly: () => [],
    pads: (g) => jobsOf(plan.pads, (e) => playPad(g, e)),
    lead: (g) => jobsOf(plan.lead, (e) => playLead(g, e)),
    arp: (g) => jobsOf(plan.arp, (e) => playPluck(g, e, planIntensityAt(plan, e.t))),
    bass: (g) => jobsOf(plan.bass, (e) => playBass(g, e)),
    drums: (g) => jobsOf(plan.drums, (e) => playDrum(g, e)),
    sweeps: (g) => jobsOf(plan.sweeps, (e) => playSweep(g, e)),
    cues: (g) => jobsOf(plan.cues, (e) => playCue(g, plan, e)),
  }
}

async function profileAudio(
  options: { seconds?: number; only?: string[]; jitOnly?: boolean } = {},
): Promise<Record<string, number>> {
  const seconds = options.seconds ?? 10
  const plan = planSoundtrack(realisticSoundtrackInput(20260101))
  const layers = layerJobs(plan)
  const result: Record<string, number> = {}
  for (const [name, makeJobs] of Object.entries(layers)) {
    if (options.only && !options.only.includes(name)) continue
    for (const mode of options.jitOnly ? (['jit'] as const) : (['upfront', 'jit'] as const)) {
      const ctx = new OfflineAudioContext(2, Math.round(seconds * 48000), 48000)
      const graph = createGraph(ctx, plan)
      const jobs = makeJobs(graph).filter((job) => job.t < seconds)
      const started = performance.now()
      if (mode === 'upfront') {
        jobs.forEach((job) => job.run())
        await ctx.startRendering()
      } else {
        await renderJustInTime(ctx, { jobs, release: (now) => graph.release(now) })
      }
      result[`${name} ${mode} (${jobs.length})`] = Math.round(performance.now() - started)
    }
  }
  return result
}

interface LayerLevel {
  intro: number
  mid: number
  finale: number
  peakDb: number
}

/** Diagnostic: solo loudness (LUFS) of each layer in three windows, to balance the mix. */
async function layerLevels(options: { only?: string[] } = {}): Promise<Record<string, LayerLevel>> {
  const plan = planSoundtrack(realisticSoundtrackInput(20260101))
  const rate = 48000
  const windowOf = (data: Float32Array[], from: number, to: number): Float32Array[] =>
    data.map((channel) => channel.slice(Math.round(from * rate), Math.round(to * rate)))
  const result: Record<string, LayerLevel> = {}
  for (const [name, makeJobs] of Object.entries(layerJobs(plan))) {
    if (name === 'graphOnly' || (options.only && !options.only.includes(name))) continue
    const ctx = new OfflineAudioContext(2, Math.ceil(plan.duration * rate), rate)
    const graph = createGraph(ctx, plan)
    const buffer = await renderJustInTime(ctx, { jobs: makeJobs(graph), release: (now) => graph.release(now) })
    const data = [buffer.getChannelData(0), buffer.getChannelData(1)]
    result[name] = {
      intro: Math.round(measureLoudness(windowOf(data, 0.5, 4), rate) * 10) / 10,
      mid: Math.round(measureLoudness(windowOf(data, 14, 19), rate) * 10) / 10,
      finale: Math.round(measureLoudness(windowOf(data, 36, 41), rate) * 10) / 10,
      peakDb: Math.round(toDb(samplePeak(data)) * 10) / 10,
    }
  }
  return result
}

async function exportProject(options: ExportRunOptions): Promise<ExportRunReport> {
  const seed = options.seed ?? 20260101
  const project = makeTestProject(options.aspect, options.duration, seed)
  let audio: AudioBuffer | null = null
  let audioRenderMs = 0
  if (options.audio === 'soundtrack') {
    const started = performance.now()
    audio = (await renderSoundtrackDetailed({ duration: project.duration, cues: project.cues, scenes: project.scenes, seed })).buffer
    audioRenderMs = Math.round(performance.now() - started)
  } else if (options.audio === 'click') {
    audio = makeClickTrack(project.duration)
  }

  const phases: ExportRunReport['phases'] = []
  const controller = new AbortController()
  let abortedAt = Infinity
  let progressAfterAbort = 0
  let lastFraction = -1
  let monotonic = true
  let lastPhase = ''
  const started = performance.now()
  const monitor = startMonitor()
  if (options.abortAfterMs !== undefined) {
    setTimeout(() => {
      abortedAt = performance.now()
      controller.abort()
    }, options.abortAfterMs)
  }
  const onProgress = (p: ExportProgress): void => {
    const now = performance.now()
    if (now > abortedAt + 50) progressAfterAbort++
    if (p.fraction < lastFraction) monotonic = false
    lastFraction = p.fraction
    if (p.phase !== lastPhase) {
      lastPhase = p.phase
      phases.push({ phase: p.phase, atMs: Math.round(now - started), fraction: Math.round(p.fraction * 1000) / 1000 })
    }
  }

  const base = { audioRenderMs, phases, memory: [] as MemorySample[] }
  try {
    const result = await exportVideo({
      project,
      audio,
      format: options.format,
      forceFallback: options.forceFallback,
      videoBitrate: options.videoBitrate,
      meta: { username: 'octocat', year: 2026 },
      onProgress,
      signal: controller.signal,
    })
    const elapsedMs = performance.now() - started
    const { memory, maxStall, p95Stall } = monitor.stop()
    stash.video = result.blob
    return {
      ...base,
      ok: true,
      fileName: result.fileName,
      mime: result.mime,
      extension: result.extension,
      codec: result.codec,
      engine: result.engine,
      hasAudio: result.hasAudio,
      bytes: result.blob.size,
      durationSeconds: result.durationSeconds,
      elapsedMs: Math.round(elapsedMs),
      encodeFps: Math.round((project.duration * project.fps * 10) / (elapsedMs / 1000)) / 10,
      progressMonotonic: monotonic,
      progressAfterAbort,
      maxMainThreadStallMs: Math.round(maxStall),
      p95MainThreadStallMs: Math.round(p95Stall),
      memory,
      peakHeapMB: Math.max(0, ...memory.map((m) => m.heapMB)),
    }
  } catch (error) {
    const elapsedMs = performance.now() - started
    // Give any straggling callbacks a moment to (wrongly) fire after an abort.
    await new Promise((resolve) => setTimeout(resolve, 300))
    const { memory, maxStall, p95Stall } = monitor.stop()
    return {
      ...base,
      ok: false,
      errorName: error instanceof AbortedError ? 'AbortedError' : error instanceof Error ? error.name : 'unknown',
      errorMessage: error instanceof Error ? error.message : String(error),
      elapsedMs: Math.round(elapsedMs),
      encodeFps: 0,
      progressMonotonic: monotonic,
      progressAfterAbort,
      maxMainThreadStallMs: Math.round(maxStall),
      p95MainThreadStallMs: Math.round(p95Stall),
      memory,
      peakHeapMB: Math.max(0, ...memory.map((m) => m.heapMB)),
    }
  }
}

function download(which: 'video' | 'wav', fileName: string): boolean {
  const blob = stash[which]
  if (!blob) return false
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return true
}

interface ProbeOptions {
  clock: 'audio' | 'wall'
  carrier: boolean
  settleMs: number
  remux?: boolean
  aspect?: VideoAspectId
}

/** Experiment: how a bare MediaRecorder + WebAudio capture lines up audio and video (not shipped). */
async function recorderProbe(options: ProbeOptions): Promise<string[]> {
  const lines: string[] = []
  const duration = 6
  const project = makeTestProject(options.aspect ?? 'vertical', duration)
  const click = makeClickTrack(duration)
  const canvas = document.createElement('canvas')
  canvas.width = project.size.width
  canvas.height = project.size.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('no 2d context')
  project.renderFrame(ctx, 0)
  const stream = canvas.captureStream(0)
  const videoTrack = stream.getVideoTracks()[0] as MediaStreamTrack & { requestFrame?: () => void }
  const audioContext = new AudioContext({ sampleRate: click.sampleRate })
  const destination = audioContext.createMediaStreamDestination()
  if (options.carrier) {
    const carrier = audioContext.createOscillator()
    const mute = audioContext.createGain()
    mute.gain.value = 0
    carrier.connect(mute).connect(destination)
    carrier.start()
  }
  const source = audioContext.createBufferSource()
  source.buffer = click
  source.connect(destination)
  for (const track of destination.stream.getAudioTracks()) stream.addTrack(track)
  const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9,opus', videoBitsPerSecond: 8_000_000 })
  const chunks: Blob[] = []
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data)
  }
  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve()
  })
  await audioContext.resume()
  if (options.settleMs > 0) await new Promise((resolve) => setTimeout(resolve, options.settleMs))
  if (options.settleMs < 0) {
    const waitStart = performance.now()
    while (audioContext.currentTime === 0) await new Promise((resolve) => setTimeout(resolve, 5))
    lines.push(`audio clock started after ${(performance.now() - waitStart).toFixed(0)}ms`)
  }
  lines.push(
    `ctx state=${audioContext.state} base=${audioContext.baseLatency} out=${audioContext.outputLatency} t=${audioContext.currentTime.toFixed(3)}`,
  )
  const perfOrigin = performance.now()
  const audioOrigin = audioContext.currentTime
  const clock = (): number =>
    options.clock === 'audio' ? audioContext.currentTime - audioOrigin : (performance.now() - perfOrigin) / 1000
  recorder.start(1000)
  source.start()
  lines.push(`recorder.start+source.start at perf +${(performance.now() - perfOrigin).toFixed(1)}ms`)
  let frames = 0
  let firstFrameAt = -1
  let t = clock()
  while (t < duration) {
    project.renderFrame(ctx, t)
    videoTrack.requestFrame?.()
    if (firstFrameAt < 0) firstFrameAt = performance.now() - perfOrigin
    frames++
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    t = clock()
  }
  lines.push(`first frame requested at +${firstFrameAt.toFixed(1)}ms, frames=${frames}, ended perf +${(performance.now() - perfOrigin).toFixed(0)}ms`)
  recorder.stop()
  await stopped
  for (const track of stream.getTracks()) track.stop()
  void audioContext.close()
  const raw = new Blob(chunks, { type: 'video/webm' })
  stash.video = options.remux ? (await remuxRecording(raw, 'webm')).blob : raw
  return lines
}

const harness = { detect, renderAudio, profileAudio, layerLevels, exportProject, recorderProbe, download }
export type Harness = typeof harness
;(window as unknown as { harness: Harness }).harness = harness
log('harness ready')
