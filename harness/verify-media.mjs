// Audits an exported test-project video with ffmpeg: frame order/timing via the on-frame binary counter,
// and A/V sync via the white flash on every whole second vs the click track's 1 kHz beeps.
//   node harness/verify-media.mjs <file> [--fps 30] [--width 1080] [--clicks]
import { spawnSync } from 'node:child_process'

const args = process.argv.slice(2)
const file = args[0]
if (!file) throw new Error('usage: node harness/verify-media.mjs <file> [--fps 30] [--clicks]')
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : fallback
}
const fps = Number(flag('fps', 30))
const BITS = 16
const BLOCK = 32

function ffmpeg(extra) {
  const result = spawnSync('ffmpeg', ['-v', 'error', '-i', file, ...extra], { maxBuffer: 1 << 30 })
  if (result.status !== 0) throw new Error(`ffmpeg failed: ${result.stderr.toString()}`)
  return result.stdout
}

function probe(entries) {
  const result = spawnSync('ffprobe', ['-v', 'error', ...entries, '-of', 'json', file])
  return JSON.parse(result.stdout.toString())
}

// 1. Frame counter + flash detection, one gray byte per bit / per 8x8 cell.
const code = ffmpeg([
  '-map', '0:v:0', '-fps_mode', 'passthrough',
  '-vf', `crop=${BITS * BLOCK}:${BLOCK}:0:0,scale=${BITS}:1:flags=area,format=gray`,
  '-f', 'rawvideo', '-',
])
const luma = ffmpeg(['-map', '0:v:0', '-fps_mode', 'passthrough', '-vf', 'scale=8:8:flags=area,format=gray', '-f', 'rawvideo', '-'])
const pts = probe(['-select_streams', 'v:0', '-show_entries', 'frame=pts_time']).frames.map((f) => Number(f.pts_time))

const frames = code.length / BITS
const decoded = []
for (let f = 0; f < frames; f++) {
  let value = 0
  for (let b = 0; b < BITS; b++) value = (value << 1) | (code[f * BITS + b] > 127 ? 1 : 0)
  decoded.push(value)
}
let wrongIndex = 0
let firstWrong = -1
decoded.forEach((value, i) => {
  if (value !== i) {
    wrongIndex++
    if (firstWrong < 0) firstWrong = i
  }
})
let maxPtsError = 0
pts.forEach((p, i) => {
  maxPtsError = Math.max(maxPtsError, Math.abs(p - decoded[i] / fps))
})
const flashFrames = []
for (let f = 0; f < frames; f++) {
  let sum = 0
  for (let i = 0; i < 64; i++) sum += luma[f * 64 + i]
  if (sum / 64 > 200) flashFrames.push(f)
}

// Presentation time at which each whole second of content first appears (robust to dropped frames).
const contentSeconds = Math.floor(decoded[decoded.length - 1] / fps)
const showsAt = []
for (let s = 0; s <= contentSeconds; s++) {
  const f = decoded.findIndex((value) => value >= s * fps)
  showsAt.push(f < 0 ? null : pts[f])
}
const lags = pts.map((p, i) => p - decoded[i] / fps).sort((a, b) => a - b)

const report = {
  file,
  decodedFrames: frames,
  firstDecodedIndex: decoded[0],
  lastDecodedIndex: decoded[decoded.length - 1],
  frameIndexMismatches: wrongIndex,
  firstMismatch: firstWrong,
  maxPtsVsCounterErrorMs: Math.round(maxPtsError * 1e5) / 100,
  videoContentLagMs: { min: Math.round(lags[0] * 1e4) / 10, median: Math.round(lags[lags.length >> 1] * 1e4) / 10, max: Math.round(lags[lags.length - 1] * 1e4) / 10 },
  flashFrames: flashFrames.length,
}

// 2. Audio beep onsets (only meaningful for the click track), on the container's own timeline.
if (args.includes('--clicks')) {
  const audioStart = Number(probe(['-select_streams', 'a:0', '-show_entries', 'stream=start_time']).streams[0].start_time)
  const raw = ffmpeg(['-map', '0:a:0', '-ac', '1', '-ar', '48000', '-f', 'f32le', '-'])
  const samples = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
  const onsets = []
  const refractory = 24000
  let lastOnset = -refractory
  for (let i = 0; i < samples.length; i++) {
    if (Math.abs(samples[i]) > 0.08 && i - lastOnset >= refractory) {
      onsets.push(audioStart + i / 48000)
      lastOnset = i
    }
  }
  report.audioStartTime = audioStart
  report.beepOnsets = onsets.map((o) => Math.round(o * 1e4) / 1e4)
  report.avOffsetMs = onsets.map((onset, s) => (showsAt[s] == null ? null : Math.round((onset - showsAt[s]) * 10000) / 10))
}

console.log(JSON.stringify(report, null, 2))
