/**
 * Flashback canvas kit: tape/VHS, film, and Polaroid effects for cards and video frames.
 *
 * Every primitive follows the render conventions (see env.ts): a pure function of its arguments, with time as an
 * explicit `t` (seconds) and randomness as an explicit `seed`, so previews, exports, and golden images agree. The
 * effects are decorative: they never carry data, and callers keep the numbers and text legible on top of them.
 */
import { flashback } from '../brand/colors.ts'
import { hashSeed, mulberry32 } from '../util/rng.ts'
import { withAlpha } from './color.ts'
import { type DrawEnv, withState } from './env.ts'
import { MONO, font } from './fonts.ts'
import type { Rect } from './layout.ts'
import { clamp, fract } from './motion.ts'
import { drawText, measureText, type TextStyle } from './text.ts'

const pad2 = (n: number): string => String(Math.max(0, Math.floor(n))).padStart(2, '0')

/** Tape counter: `00:01:23:04` (hours:minutes:seconds:frames). */
export function formatTimecode(seconds: number, fps = 30): string {
  const frames = Math.max(0, Math.floor(seconds * fps + 1e-6))
  const ff = frames % fps
  const total = Math.floor(frames / fps)
  return `${pad2(total / 3600)}:${pad2((total / 60) % 60)}:${pad2(total % 60)}:${pad2(ff)}`
}

/** Camcorder date stamp: `'26 12 31`. */
export function formatDateStamp(date: Date): string {
  return `'${pad2(date.getFullYear() % 100)} ${pad2(date.getMonth() + 1)} ${pad2(date.getDate())}`
}

/** Timecode that counts BACKWARD from `from` seconds to 0 as `p` goes 0 -> 1 (the "rewinding" counter). */
export function rewindSeconds(p: number, from: number): number {
  return from * (1 - clamp(p))
}

/** Bell-shaped 0..1..0 intensity for a transition progress, so scrub effects start and end clean. */
export function scrubIntensity(p: number): number {
  const q = clamp(p)
  return Math.sin(Math.PI * q) ** 1.5
}

export interface TearSlice {
  /** Top of the slice as a fraction of the rect height. */
  y: number
  /** Height of the slice as a fraction of the rect height. */
  h: number
  /** Horizontal shift as a fraction of the rect width (signed). */
  dx: number
}

/**
 * Deterministic horizontal tearing for a tape-scrub transition. The slices hold for 1/12 s so the picture jitters
 * like a head switching, not like flicker. `intensity` 0 returns no slices.
 */
export function tearSlices(t: number, seed: number, intensity: number, count = 7): TearSlice[] {
  const k = clamp(intensity)
  if (k <= 0) return []
  const rng = mulberry32(Math.floor(seed) * 104729 + Math.floor(t * 12) * 7919 + 13)
  const out: TearSlice[] = []
  for (let i = 0; i < count; i++) {
    const h = 0.012 + rng() * 0.06
    const y = rng() * (1 - h)
    const dir = rng() < 0.5 ? -1 : 1
    out.push({ y, h, dx: dir * (0.004 + rng() * 0.03) * k })
  }
  return out.sort((a, b) => a.y - b.y)
}

/** Fine horizontal scanlines over `rect`; `t` slowly rolls them (0 = static). */
export function drawScanlines(env: DrawEnv, rect: Rect, opts: { pitch?: number; alpha?: number; t?: number } = {}): void {
  const pitch = Math.max(2, opts.pitch ?? 4)
  const { ctx } = env
  withState(ctx, () => {
    ctx.beginPath()
    ctx.rect(rect.x, rect.y, rect.w, rect.h)
    ctx.clip()
    ctx.fillStyle = `rgba(0,0,0,${clamp(opts.alpha ?? 0.14)})`
    const offset = fract((opts.t ?? 0) * 0.05) * pitch
    for (let y = rect.y - pitch + offset; y < rect.y + rect.h; y += pitch) ctx.fillRect(rect.x, y, rect.w, pitch / 2)
  })
}

/** A soft bright band that rolls down the frame, with a few noise streaks: the "tracking" bar. */
export function drawTrackingBand(env: DrawEnv, rect: Rect, t: number, opts: { seed?: number; alpha?: number; speed?: number } = {}): void {
  const { ctx } = env
  const seed = opts.seed ?? 1
  const bandH = rect.h * 0.045
  const y = rect.y + fract(t * (opts.speed ?? 0.22) + seed * 0.137) * (rect.h + bandH) - bandH
  const alpha = clamp(opts.alpha ?? 0.1)
  withState(ctx, () => {
    ctx.beginPath()
    ctx.rect(rect.x, rect.y, rect.w, rect.h)
    ctx.clip()
    const g = ctx.createLinearGradient(0, y, 0, y + bandH)
    g.addColorStop(0, 'rgba(255,255,255,0)')
    g.addColorStop(0.5, `rgba(255,255,255,${alpha})`)
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(rect.x, y, rect.w, bandH)
    const rng = mulberry32(Math.floor(seed) * 31 + Math.floor(t * 10) * 977 + 5)
    ctx.fillStyle = `rgba(255,255,255,${alpha * 1.6})`
    for (let i = 0; i < 9; i++) {
      const w = rect.w * (0.02 + rng() * 0.1)
      ctx.fillRect(rect.x + rng() * (rect.w - w), y + rng() * bandH, w, Math.max(1, bandH * 0.06))
    }
  })
}

/**
 * Shifts horizontal slices of what is ALREADY drawn on the canvas (a head-switching tear). Call it after the scene
 * and before overlays. Needs a canvas that can draw onto itself (every 2D canvas can).
 */
export function tearCanvas(env: DrawEnv, rect: Rect, slices: readonly TearSlice[]): void {
  const { ctx } = env
  if (slices.length === 0) return
  const scale = ctx.getTransform().a || 1
  withState(ctx, () => {
    ctx.beginPath()
    ctx.rect(rect.x, rect.y, rect.w, rect.h)
    ctx.clip()
    for (const s of slices) {
      const sy = rect.y + s.y * rect.h
      const sh = Math.max(1, s.h * rect.h)
      ctx.drawImage(ctx.canvas as CanvasImageSource, rect.x * scale, sy * scale, rect.w * scale, sh * scale, rect.x + s.dx * rect.w, sy, rect.w, sh)
    }
  })
}

/** Text with a chromatic fringe: a cyan and a magenta copy `d` px either side of the main text. */
export function drawChromaText(env: DrawEnv, text: string, x: number, y: number, style: TextStyle, d: number, opts: { maxWidth?: number } = {}): void {
  const { ctx } = env
  if (d > 0.01) {
    withState(ctx, () => {
      ctx.globalCompositeOperation = 'screen'
      drawText(env, text, x - d, y, { ...style, color: flashback.cyan, alpha: (style.alpha ?? 1) * 0.7 }, opts)
      drawText(env, text, x + d, y, { ...style, color: flashback.magenta, alpha: (style.alpha ?? 1) * 0.7 }, opts)
    })
  }
  drawText(env, text, x, y, style, opts)
}

export interface StampOptions {
  size: number
  color?: string
  align?: 'left' | 'center' | 'right'
  alpha?: number
}

/** `00:01:23:04` in the brand mono. `x, y` is the text baseline anchor. */
export function drawTimecode(env: DrawEnv, seconds: number, x: number, y: number, opts: StampOptions & { fps?: number }): void {
  drawText(env, formatTimecode(seconds, opts.fps), x, y, { size: opts.size, weight: 600, family: 'mono', color: opts.color ?? '#FFFFFF', align: opts.align, alpha: opts.alpha })
}

/** `'26 12 31` in sunset orange, like a camcorder date burned into the picture. */
export function drawDateStamp(env: DrawEnv, date: Date, x: number, y: number, opts: StampOptions): void {
  drawText(env, formatDateStamp(date), x, y, { size: opts.size, weight: 600, family: 'mono', color: opts.color ?? flashback.orange, align: opts.align, alpha: opts.alpha })
}

export type OsdKind = 'play' | 'rew' | 'rec' | 'end'

const OSD_LABEL: Record<OsdKind, string> = { play: 'PLAY', rew: 'REW', rec: 'REC', end: 'END' }

const osdGlyphWidth = (kind: OsdKind, size: number): number => (kind === 'rew' ? size * 1.25 : size * 0.8)

/** Width of an OSD label (glyph, gap, and word) at `size`, so callers can right-align or chain them. */
export function measureOsd(env: DrawEnv, kind: OsdKind, size: number, label: string = OSD_LABEL[kind]): number {
  const { ctx } = env
  return withState(ctx, () => {
    ctx.font = font(700, size, MONO)
    return osdGlyphWidth(kind, size) + size * 0.45 + ctx.measureText(label).width
  })
}

/**
 * On-screen display label like a VCR: a drawn glyph (play triangle, rewind chevrons, record dot, stop square) plus
 * the word. Static by design (the record dot never blinks). Returns the bounding rect.
 */
export function drawOsd(
  env: DrawEnv,
  kind: OsdKind,
  x: number,
  y: number,
  opts: { size: number; color?: string; glyphColor?: string; label?: string; alpha?: number } = { size: 24 },
): Rect {
  const { ctx } = env
  const s = opts.size
  const color = opts.color ?? '#FFFFFF'
  const label = opts.label ?? OSD_LABEL[kind]
  const glyphW = osdGlyphWidth(kind, s)
  const width = measureOsd(env, kind, s, label)
  withState(ctx, () => {
    ctx.globalAlpha *= opts.alpha ?? 1
    ctx.lineJoin = 'round'
    ctx.fillStyle = opts.glyphColor ?? color
    ctx.beginPath()
    const top = y - s * 0.78
    const mid = y - s * 0.39
    const bottom = y
    if (kind === 'play') {
      ctx.moveTo(x, top)
      ctx.lineTo(x + glyphW, mid)
      ctx.lineTo(x, bottom)
    } else if (kind === 'rew') {
      const half = glyphW / 2
      ctx.moveTo(x + half, top)
      ctx.lineTo(x, mid)
      ctx.lineTo(x + half, bottom)
      ctx.moveTo(x + glyphW, top)
      ctx.lineTo(x + half, mid)
      ctx.lineTo(x + glyphW, bottom)
    } else if (kind === 'rec') {
      ctx.arc(x + glyphW / 2, mid, s * 0.36, 0, Math.PI * 2)
    } else {
      ctx.rect(x, top + s * 0.05, glyphW * 0.85, s * 0.68)
    }
    ctx.closePath()
    ctx.fill()
    ctx.font = font(700, s, MONO)
    ctx.textBaseline = 'alphabetic'
    ctx.textAlign = 'left'
    const tx = x + glyphW + s * 0.45
    ctx.lineWidth = s * 0.16
    ctx.strokeStyle = withAlpha(flashback.night, 0.55)
    ctx.strokeText(label, tx, y)
    ctx.fillStyle = color
    ctx.fillText(label, tx, y)
  })
  return { x, y: y - s * 0.78, w: width, h: s * 0.78 }
}

export interface PolaroidGeometry {
  paper: Rect
  /** Where the picture goes. */
  photo: Rect
  /** The wide strip under the picture, for a caption or date stamp. */
  caption: Rect
}

/** Geometry of a Polaroid frame inside `rect`: even margins with a deeper bottom strip. */
export function polaroidGeometry(rect: Rect, opts: { side?: number; bottom?: number } = {}): PolaroidGeometry {
  const side = opts.side ?? Math.min(rect.w, rect.h) * 0.055
  const bottom = opts.bottom ?? Math.min(rect.w, rect.h) * 0.17
  const photo: Rect = { x: rect.x + side, y: rect.y + side, w: rect.w - side * 2, h: rect.h - side - bottom }
  return { paper: rect, photo, caption: { x: photo.x, y: photo.y + photo.h, w: photo.w, h: bottom } }
}

/** Cream Polaroid paper with a hairline edge. The caller paints the picture into `photo`. */
export function drawPolaroidFrame(env: DrawEnv, rect: Rect, opts: { paper?: string | CanvasGradient; edge?: string; side?: number; bottom?: number } = {}): PolaroidGeometry {
  const g = polaroidGeometry(rect, opts)
  const { ctx } = env
  withState(ctx, () => {
    ctx.fillStyle = opts.paper ?? flashback.cream
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h)
    ctx.strokeStyle = opts.edge ?? withAlpha(flashback.ink, 0.18)
    ctx.lineWidth = Math.max(1, rect.w * 0.002)
    ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1)
    ctx.strokeStyle = withAlpha(flashback.ink, 0.12)
    ctx.strokeRect(g.photo.x, g.photo.y, g.photo.w, g.photo.h)
  })
  return g
}

export type LightLeakCorner = 'tl' | 'tr' | 'bl' | 'br'

/**
 * A warm film light-leak washing in from the left or right edge of `rect` (or from a `corner`); it sways gently with
 * `t`. Painted with `screen`, so it only ever lightens the picture.
 */
export function drawLightLeak(
  env: DrawEnv,
  rect: Rect,
  opts: { t?: number; seed?: number; side?: 'left' | 'right'; corner?: LightLeakCorner; color?: string; alpha?: number } = {},
): void {
  const { ctx } = env
  const t = opts.t ?? 0
  const seed = opts.seed ?? 1
  const fromRight = opts.corner ? opts.corner.endsWith('r') : opts.side === 'right'
  const sway = Math.sin(t * 0.35 + seed) * 0.04
  const swayY = Math.cos(t * 0.27 + seed * 2) * 0.05
  const cx = rect.x + rect.w * ((fromRight ? 1 : 0) + (fromRight ? -sway : sway))
  let cyFrac = 0.3 + swayY
  if (opts.corner) cyFrac = opts.corner.startsWith('b') ? 1 - Math.abs(swayY) : Math.abs(swayY)
  const cy = rect.y + rect.h * cyFrac
  const r = Math.max(rect.w, rect.h) * (opts.corner ? 0.5 : 0.6)
  const color = opts.color ?? flashback.orange
  withState(ctx, () => {
    ctx.beginPath()
    ctx.rect(rect.x, rect.y, rect.w, rect.h)
    ctx.clip()
    ctx.globalCompositeOperation = 'screen'
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r)
    g.addColorStop(0, withAlpha(color, clamp(opts.alpha ?? 0.3)))
    g.addColorStop(0.5, withAlpha(flashback.magenta, clamp(opts.alpha ?? 0.3) * 0.35))
    g.addColorStop(1, withAlpha(color, 0))
    ctx.fillStyle = g
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h)
  })
}

/** Frame label printed on film stock, e.g. `12A`. */
export function frameLabel(index: number): string {
  const n = Math.max(0, Math.floor(index))
  return `${n + 1}${n % 2 === 0 ? 'A' : ''}`
}

/** Film-strip sprocket holes along the top and bottom of `rect`, scrolling with `t` (0 = still), with frame numbers. */
export function drawFilmEdge(env: DrawEnv, rect: Rect, opts: { t?: number; color?: string; alpha?: number } = {}): void {
  const { ctx } = env
  const edge = Math.min(rect.w, rect.h) * 0.045
  const hole = edge * 0.5
  const pitch = edge * 1.25
  const color = opts.color ?? flashback.yellow
  const offset = fract((opts.t ?? 0) * 0.04) * pitch
  withState(ctx, () => {
    ctx.globalAlpha *= opts.alpha ?? 0.8
    ctx.beginPath()
    ctx.rect(rect.x, rect.y, rect.w, rect.h)
    ctx.clip()
    ctx.fillStyle = withAlpha(flashback.night, 0.7)
    ctx.fillRect(rect.x, rect.y, rect.w, edge)
    ctx.fillRect(rect.x, rect.y + rect.h - edge, rect.w, edge)
    ctx.fillStyle = color
    let i = 0
    for (let x = rect.x - pitch + offset; x < rect.x + rect.w; x += pitch, i++) {
      ctx.fillRect(x, rect.y + (edge - hole) / 2, hole, hole)
      ctx.fillRect(x, rect.y + rect.h - edge + (edge - hole) / 2, hole, hole)
    }
    ctx.font = font(600, edge * 0.42, MONO)
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    for (let n = 0; n * pitch * 6 < rect.w; n++) {
      ctx.fillText(frameLabel(n), rect.x + n * pitch * 6 + pitch * 0.2, rect.y + rect.h - edge * 1.55)
    }
  })
}

/** Thin seek bar: a track, the played part, and a thumb, with optional chapter ticks. */
export function drawSeekBar(env: DrawEnv, rect: Rect, p: number, opts: { color?: string; track?: string; ticks?: number } = {}): void {
  const { ctx, theme } = env
  const k = clamp(p)
  const midY = rect.y + rect.h / 2
  const lineH = Math.max(2, rect.h * 0.28)
  withState(ctx, () => {
    ctx.fillStyle = opts.track ?? withAlpha(theme.text, 0.22)
    ctx.fillRect(rect.x, midY - lineH / 2, rect.w, lineH)
    ctx.fillStyle = opts.color ?? theme.accent
    ctx.fillRect(rect.x, midY - lineH / 2, rect.w * k, lineH)
    const ticks = Math.max(0, Math.floor(opts.ticks ?? 0))
    ctx.fillStyle = theme.bg
    for (let i = 1; i < ticks; i++) ctx.fillRect(rect.x + (rect.w * i) / ticks - lineH * 0.2, midY - lineH / 2, lineH * 0.4, lineH)
    ctx.fillStyle = opts.color ?? theme.accent
    ctx.beginPath()
    ctx.arc(rect.x + rect.w * k, midY, rect.h * 0.42, 0, Math.PI * 2)
    ctx.fill()
  })
}

/** Seeded film/paper grain: sparse 1-2 px specks, light then dark, so it stays cheap to draw and to encode. */
export function drawGrain(
  env: DrawEnv,
  rect: Rect,
  opts: { seed?: number; alpha?: number; perMegapixel?: number; light?: string; dark?: string } = {},
): void {
  const { ctx } = env
  const alpha = clamp(opts.alpha ?? 0.06)
  const count = Math.min(9000, Math.round(((rect.w * rect.h) / 1_000_000) * (opts.perMegapixel ?? 9000)))
  if (count <= 0 || alpha <= 0) return
  const rng = mulberry32(((Math.floor(opts.seed ?? 1) ^ 0x9e3779b9) >>> 0) + 7)
  const specks: { x: number; y: number; s: number }[] = []
  for (let i = 0; i < count; i++) specks.push({ x: rect.x + rng() * rect.w, y: rect.y + rng() * rect.h, s: rng() < 0.7 ? 1 : 2 })
  withState(ctx, () => {
    ctx.beginPath()
    ctx.rect(rect.x, rect.y, rect.w, rect.h)
    ctx.clip()
    ctx.fillStyle = withAlpha(opts.light ?? '#FFFFFF', alpha)
    for (let i = 0; i < specks.length; i += 2) ctx.fillRect(specks[i].x, specks[i].y, specks[i].s, specks[i].s)
    ctx.fillStyle = withAlpha(opts.dark ?? flashback.night, alpha)
    for (let i = 1; i < specks.length; i += 2) ctx.fillRect(specks[i].x, specks[i].y, specks[i].s, specks[i].s)
  })
}

/** Soft darkening toward the corners; `inner` (0..1) is how far from the centre it starts. */
export function drawVignette(env: DrawEnv, rect: Rect, opts: { color?: string; alpha?: number; inner?: number } = {}): void {
  const { ctx } = env
  const cx = rect.x + rect.w / 2
  const cy = rect.y + rect.h / 2
  const r = Math.hypot(rect.w, rect.h) / 2
  const color = opts.color ?? flashback.night
  withState(ctx, () => {
    const g = ctx.createRadialGradient(cx, cy, r * clamp(opts.inner ?? 0.55), cx, cy, r)
    g.addColorStop(0, withAlpha(color, 0))
    g.addColorStop(1, withAlpha(color, clamp(opts.alpha ?? 0.12)))
    ctx.fillStyle = g
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h)
  })
}

/** Which OSD word a VCR would show at `t` of a `duration`-second tape: PLAY at the start, END at the end. */
export function osdModeAt(t: number, duration: number, windowSec = 1.5): 'play' | 'end' | null {
  if (t < windowSec) return 'play'
  if (duration > 0 && t >= duration - windowSec) return 'end'
  return null
}

/** Options for `drawTapeHud`. */
export interface TapeHudOptions {
  /** Right edge the whole row is aligned to. */
  right: number
  /** Text baseline. */
  baseline: number
  size: number
  /** Tape counter value in seconds. */
  seconds: number
  fps?: number
  /** Extra word shown left of the REC counter (PLAY or END); omit for none. */
  mode?: 'play' | 'end' | null
  color?: string
  alpha?: number
}

/**
 * The camcorder read-out `[PLAY]  ● REC 00:00:12:07`, right-aligned. The REC dot is static (nothing blinks), so it
 * is safe for people sensitive to flashing. Returns the bounding rect.
 */
export function drawTapeHud(env: DrawEnv, opts: TapeHudOptions): Rect {
  const { size } = opts
  const color = opts.color ?? '#FFFFFF'
  const alpha = opts.alpha ?? 1
  const tc = formatTimecode(opts.seconds, opts.fps)
  const tcWidth = measureText(env, tc, { size, weight: 600, family: 'mono' })
  const gap = size * 0.9
  const recWidth = measureOsd(env, 'rec', size)
  let x = opts.right - tcWidth
  drawText(env, tc, x, opts.baseline, { size, weight: 600, family: 'mono', color, alpha })
  x -= gap + recWidth
  drawOsd(env, 'rec', x, opts.baseline, { size, color, glyphColor: flashback.magenta, alpha })
  if (opts.mode) {
    x -= gap * 1.4 + measureOsd(env, opts.mode, size)
    drawOsd(env, opts.mode, x, opts.baseline, { size, color, alpha })
  }
  return { x, y: opts.baseline - size * 0.78, w: opts.right - x, h: size * 0.78 }
}

/** A fixed tape-counter value for a still image, derived from its seed (hours 0..2, frame-exact). */
export function stillTimecodeSeconds(seed: number): number {
  const rng = mulberry32(((Math.floor(seed) ^ 0x51f15e) >>> 0) + 3)
  return Math.floor(rng() * 2 * 3600 * 30) / 30
}

/** A fixed camcorder date for a still image, derived from its seed (used when the caller has no real date). */
export function stillDate(seed: number): Date {
  const rng = mulberry32(((Math.floor(seed) ^ 0x7a11d47e) >>> 0) + 11)
  return new Date(2019 + Math.floor(rng() * 7), Math.floor(rng() * 12), 1 + Math.floor(rng() * 28))
}

/** The camcorder date for a report: its last day, or the day it was generated while the year is still running. */
export function stampDateFor(year: number, generatedAt?: string): Date {
  const yearEnd = new Date(year, 11, 31)
  const generated = generatedAt ? new Date(generatedAt) : null
  return generated && !Number.isNaN(generated.getTime()) && generated < yearEnd && generated.getFullYear() === year ? generated : yearEnd
}

/** Prefixes a `drawThemeFx` seed with the card identity so every card in a set gets its own fixed timecode. */
export function fxSeedFor(...parts: (string | number)[]): number {
  return hashSeed(parts.join(':'))
}

export interface ThemeFxOptions {
  /** Physical cards place the counter and caption on their stock, before the texture pass. */
  stamps?: boolean
  /** Date burned into the stamp. Defaults to a seed-derived date. */
  date?: Date
}

/** `drawThemeFx` over a whole canvas of `size` at t = 0: the one-liner the still-card render paths call. */
export function drawThemeFxFrame(env: DrawEnv & { size: { width: number; height: number } }, seed: number, opts: ThemeFxOptions = {}): void {
  drawThemeFx(env, { x: 0, y: 0, w: env.size.width, h: env.size.height }, 0, seed, opts)
}

const FX_LEAK_CORNERS: readonly LightLeakCorner[] = ['tr', 'bl', 'tl', 'br']

/**
 * Paints the theme's Flashback look OVER finished content: VHS scanlines + REC/timecode/date, Polaroid paper grain +
 * warm vignette + date, or a sunset light leak + film grain. It is a no-op for themes without `fx`.
 *
 * The OSD text lives in the outer page margin (6.5% of the short side, outside every layout's `safe` rect), so it
 * never touches headline numbers; the full-frame washes stay below alpha 0.12. Still cards pass `t = 0`: the timecode
 * is then fixed by `seed`, and nothing blinks or moves.
 */
export function drawThemeFx(env: DrawEnv, rect: Rect, t: number, seed: number, opts: ThemeFxOptions = {}): void {
  const fx = env.theme.fx
  if (!fx) return
  const { ctx } = env
  const short = Math.min(rect.w, rect.h)
  const edge = short * 0.065
  const size = clamp(short * 0.022, 13, 24)
  const left = rect.x + edge
  const right = rect.x + rect.w - edge
  const topBaseline = rect.y + edge / 2 + size * 0.39
  const bottomBaseline = rect.y + rect.h - edge / 2 + size * 0.39
  const date = opts.date ?? stillDate(seed)
  withState(ctx, () => {
    if (fx === 'vhs') {
      drawScanlines(env, rect, { pitch: Math.max(3, Math.round(short / 270)), alpha: 0.035, t })
      drawTrackingBand(env, rect, t, { seed, alpha: 0.025 })
      if (opts.stamps !== false) {
        drawTapeHud(env, { right, baseline: topBaseline, size, seconds: stillTimecodeSeconds(seed) + t, alpha: 0.85 })
        drawDateStamp(env, date, left, bottomBaseline, { size, alpha: 0.9 })
      }
    } else if (fx === 'polaroid') {
      drawVignette(env, rect, { color: flashback.sepia, alpha: 0.14, inner: 0.5 })
      drawGrain(env, rect, { seed, alpha: 0.05, light: '#FFFFFF', dark: flashback.sepia })
      if (opts.stamps !== false) drawDateStamp(env, date, rect.x + rect.w / 2, bottomBaseline, { size, align: 'center', color: flashback.deepOrange, alpha: 0.9 })
    } else {
      const corner = FX_LEAK_CORNERS[(Math.floor(seed) >>> 0) % FX_LEAK_CORNERS.length]
      drawLightLeak(env, rect, { t, seed, corner, alpha: 0.3 })
      drawGrain(env, rect, { seed, alpha: 0.05 })
    }
  })
}
