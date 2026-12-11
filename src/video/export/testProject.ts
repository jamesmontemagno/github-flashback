/**
 * Mock `VideoProject` for tests and the export harness only (not imported by the app).
 * Every frame carries machine-readable evidence of its own timestamp so the exported file can be audited:
 *  - a 16-bit binary frame index (black/white blocks, top-left) decodable from a decoded video frame,
 *  - a full-frame white flash on every whole second (pairs with `makeClickTrack` for an A/V sync check),
 *  - a moving bar and a human-readable frame/time label.
 */
import type { Ctx2D, VideoAspectId } from '../../render/types.ts'
import { videoSizes } from '../../render/types.ts'
import type { AudioCue, SoundtrackInput, VideoProject, VideoScene } from '../types.ts'
import { VIDEO_FPS } from '../types.ts'

export const FRAME_CODE_BITS = 16
export const FRAME_CODE_BLOCK = 32

/** MSB-first bits of the frame index, as drawn in the top-left corner. */
export function frameCodeBits(frame: number): boolean[] {
  const bits: boolean[] = []
  for (let b = FRAME_CODE_BITS - 1; b >= 0; b--) bits.push(((frame >> b) & 1) === 1)
  return bits
}

export function decodeFrameCode(bits: readonly boolean[]): number {
  return bits.reduce((value, bit) => (value << 1) | (bit ? 1 : 0), 0)
}

export function isFlashFrame(frame: number, fps: number): boolean {
  return frame % fps === 0
}

export function testScenes(duration: number): VideoScene[] {
  const ids = ['intro', 'totals', 'copilot', 'outro'] as const
  const slice = duration / ids.length
  return ids.map((id, i) => ({ id, title: id, start: i * slice, end: (i + 1) * slice }))
}

/** Cues at known times: a tick every second, a whoosh per scene start, a riser into the outro, and a finale. */
export function testCues(duration: number): AudioCue[] {
  const scenes = testScenes(duration)
  const cues: AudioCue[] = []
  for (let s = 1; s < Math.floor(duration); s++) {
    cues.push({ t: s, kind: 'tick', intensity: s / duration })
  }
  for (const scene of scenes.slice(1)) cues.push({ t: scene.start, kind: 'whoosh', intensity: 0.7 })
  const copilot = scenes[2]
  if (copilot) cues.push({ t: copilot.start + 0.3, kind: 'sparkle', intensity: 0.8 })
  cues.push({ t: duration * 0.35, kind: 'hit', intensity: 0.9 })
  cues.push({ t: duration * 0.5, kind: 'chime', intensity: 0.7 })
  const outro = scenes[3]
  if (outro && duration >= 6) {
    cues.push({ t: outro.start - 1.2, kind: 'riser', duration: 1.2, intensity: 0.8 })
    cues.push({ t: outro.start + 0.2, kind: 'finale', duration: Math.min(2.5, duration - outro.start - 0.2) })
  }
  return cues.sort((a, b) => a.t - b.t)
}

const REALISTIC_SCENES: readonly (readonly [string, number])[] = [
  ['intro', 4],
  ['totals', 5],
  ['busiest', 5],
  ['rhythm', 5],
  ['languages', 5],
  ['repos', 5],
  ['streak', 4],
  ['copilot', 5],
  ['archetype', 4],
  ['outro', 3],
]

/** A realistic 10-scene, 45 s soundtrack input shaped like what the real timeline produces. */
export function realisticSoundtrackInput(seed: number): SoundtrackInput {
  const scenes: VideoScene[] = []
  let cursor = 0
  for (const [id, length] of REALISTIC_SCENES) {
    scenes.push({ id, title: id, start: cursor, end: cursor + length })
    cursor += length
  }
  const cues: AudioCue[] = []
  for (const scene of scenes.slice(1)) cues.push({ t: scene.start - 0.05, kind: 'whoosh', intensity: 0.7 })
  for (let i = 0; i < 12; i++) cues.push({ t: 4.6 + i * 0.2, kind: 'tick', intensity: i / 11 })
  cues.push({ t: 7.2, kind: 'hit', intensity: 0.85 })
  cues.push({ t: 12.4, kind: 'chime', intensity: 0.7 })
  cues.push({ t: 17.6, kind: 'pop', intensity: 0.6 })
  cues.push({ t: 21.8, kind: 'chime', intensity: 0.75 })
  cues.push({ t: 27.2, kind: 'pop', intensity: 0.6 })
  cues.push({ t: 31.1, kind: 'riser', duration: 1.6, intensity: 0.8 })
  cues.push({ t: 33.4, kind: 'sparkle', intensity: 0.9 })
  cues.push({ t: 37.8, kind: 'riser', duration: 1.4, intensity: 0.8 })
  cues.push({ t: 39.3, kind: 'hit', intensity: 1 })
  cues.push({ t: 42.2, kind: 'finale', duration: 2.8, intensity: 1 })
  cues.sort((a, b) => a.t - b.t)
  return { duration: cursor, cues, scenes, seed }
}

/** 1 kHz, 40 ms beeps starting exactly on every whole second (audio twin of the video flash). */
export function makeClickTrack(duration: number, sampleRate = 48000): AudioBuffer {
  const length = Math.round(duration * sampleRate)
  const buffer = new AudioBuffer({ length, numberOfChannels: 2, sampleRate })
  const beepLength = Math.round(0.04 * sampleRate)
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c)
    for (let second = 0; second < duration; second++) {
      const start = second * sampleRate
      for (let n = 0; n < beepLength && start + n < length; n++) {
        const envelope = Math.min(1, n / 48, (beepLength - n) / 48)
        data[start + n] = 0.5 * envelope * Math.sin((2 * Math.PI * 1000 * n) / sampleRate)
      }
    }
  }
  return buffer
}

export function makeTestProject(aspect: VideoAspectId, duration: number, seed = 20260101): VideoProject {
  const size = videoSizes[aspect]
  const fps = VIDEO_FPS
  const unit = Math.min(size.width, size.height)

  const renderFrame = (ctx: Ctx2D, t: number): void => {
    const { width, height } = size
    const frame = Math.round(t * fps)
    const flash = isFlashFrame(frame, fps)

    const hue = (t * 24) % 360
    const gradient = ctx.createLinearGradient(0, 0, width, height)
    gradient.addColorStop(0, `hsl(${hue} 70% 38%)`)
    gradient.addColorStop(1, `hsl(${(hue + 70) % 360} 75% 16%)`)
    ctx.fillStyle = flash ? '#ffffff' : gradient
    ctx.fillRect(0, 0, width, height)

    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `700 ${Math.round(unit * 0.22)}px sans-serif`
    ctx.lineWidth = Math.round(unit * 0.012)
    ctx.strokeStyle = '#000000'
    ctx.fillStyle = '#ffffff'
    const label = String(frame).padStart(4, '0')
    ctx.strokeText(label, width / 2, height * 0.45)
    ctx.fillText(label, width / 2, height * 0.45)
    ctx.font = `600 ${Math.round(unit * 0.06)}px sans-serif`
    ctx.fillText(`t = ${t.toFixed(3)} s`, width / 2, height * 0.45 + unit * 0.19)

    const barY = height * 0.8
    const barH = Math.round(unit * 0.05)
    ctx.fillStyle = 'rgba(0,0,0,0.45)'
    ctx.fillRect(width * 0.08, barY, width * 0.84, barH)
    ctx.fillStyle = '#2ee6a6'
    const barW = Math.round(unit * 0.08)
    const travel = width * 0.84 - barW
    ctx.fillRect(width * 0.08 + (t / duration) * travel, barY, barW, barH)

    ctx.fillStyle = '#000000'
    ctx.fillRect(0, 0, FRAME_CODE_BITS * FRAME_CODE_BLOCK, FRAME_CODE_BLOCK)
    ctx.fillStyle = '#ffffff'
    frameCodeBits(frame).forEach((bit, i) => {
      if (bit) ctx.fillRect(i * FRAME_CODE_BLOCK, 0, FRAME_CODE_BLOCK, FRAME_CODE_BLOCK)
    })
  }

  return {
    aspect,
    size,
    duration,
    fps,
    scenes: testScenes(duration),
    cues: testCues(duration),
    seed,
    preload: () => Promise.resolve(),
    renderFrame,
  }
}
