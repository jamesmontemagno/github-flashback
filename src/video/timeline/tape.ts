/**
 * The Flashback tape look for the video: a scrub transition at every scene boundary and a quiet REC read-out.
 * Everything is a pure function of the frame time, so the preview and the export draw identical frames.
 *
 * Flash safety (WCAG 2.3.1): the scrub only moves slices of the picture sideways (no brightness pulses), lasts
 * `TRANSITION` seconds, and a window opens at most once per scene (3.4 s or more apart). The tracking band stays
 * under alpha 0.1 and the REC dot never blinks.
 */
import { drawTapeHud, drawTrackingBand, osdModeAt, scrubIntensity, tearCanvas, tearSlices } from '../../render/flashback.ts'
import type { Layout } from '../../render/layout.ts'
import { type Surface, createSurface } from '../../render/surface.ts'
import type { Theme } from '../../render/themes.ts'
import type { Ctx2D, Size } from '../../render/types.ts'
import { TRANSITION } from './cues.ts'

/** Where a scrub transition is at one instant. */
export interface ScrubState {
  /** Index of the scene the tape is scrubbing INTO (1 = the boundary between scene 0 and scene 1). */
  index: number
  /** Time of the scene boundary, in seconds. */
  boundary: number
  /** 0..1 through the window; the boundary itself is 0.5. */
  p: number
  /** 0..1..0 bell of `p`: zero at both ends of the window. */
  intensity: number
}

/** The scrub that is running at `t`, if any. `boundaries` are scene start times from the second scene on. */
export function scrubAt(t: number, boundaries: readonly number[], window = TRANSITION): ScrubState | null {
  for (let i = 0; i < boundaries.length; i++) {
    const boundary = boundaries[i] as number
    const p = (t - (boundary - window / 2)) / window
    if (p > 0 && p < 1) return { index: i + 1, boundary, p, intensity: scrubIntensity(p) }
  }
  return null
}

/** Horizontal red/blue-green split in px: it peaks early in the window (on the outgoing frame) and is zero at both ends. */
export function chromaOffset(p: number, maxPx: number): number {
  const q = Math.min(1, Math.max(0, p))
  return maxPx * scrubIntensity(q) * (1 - q)
}

/** Where the REC read-out sits: right-aligned in the empty row under the header, clear of the lockup, the label, and every scene. */
export interface TapeHudPlacement {
  right: number
  baseline: number
  size: number
}

export function tapeHudPlacement(L: Layout): TapeHudPlacement {
  return { right: L.safe.x + L.safe.w, baseline: L.safe.y + L.s(72), size: L.s(20) }
}

/** Draws `[PLAY|END]  ● REC 00:00:12:07` for the frame at `t`: PLAY for the first 1.5 s and END for the last 1.5 s. */
export function drawVideoHud(ctx: Ctx2D, theme: Theme, L: Layout, t: number, duration: number, fps: number): void {
  const place = tapeHudPlacement(L)
  drawTapeHud({ ctx, theme }, { ...place, seconds: t, fps, mode: osdModeAt(t, duration), color: theme.textMuted, alpha: 0.9 })
}

// Channel masks for the colour split. They isolate channels and are never seen as a colour of their own.
const RED_MASK = 'rgb(255,0,0)'
const CYAN_MASK = 'rgb(0,255,255)'

interface Scratch {
  a: Surface
  b: Surface
}

/**
 * Applies the tape-scrub look to what is already on the canvas: a red/cyan split, head-switching tears, and a faint
 * tracking band, all scaled by the scrub intensity. Scratch surfaces are made on first use and reused after that.
 */
export function createScrubber(size: Size, seed: number, unit: (units: number) => number): (ctx: Ctx2D, theme: Theme, state: ScrubState, t: number) => void {
  let scratch: Scratch | null = null

  function split(ctx: Ctx2D, px: number): void {
    const source = ctx.canvas as CanvasImageSource & { width: number; height: number }
    const pw = source.width
    const ph = source.height
    if (!scratch || scratch.a.width !== pw || scratch.a.height !== ph) {
      scratch = { a: createSurface(pw, ph, { opaque: true }), b: createSurface(pw, ph, { opaque: true }) }
    }
    const { a, b } = scratch
    a.ctx.globalCompositeOperation = 'copy'
    a.ctx.drawImage(source, 0, 0)
    ctx.save()
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, size.width, size.height)
    ctx.globalCompositeOperation = 'lighter'
    for (const [mask, dx] of [[RED_MASK, -px], [CYAN_MASK, px]] as const) {
      b.ctx.globalCompositeOperation = 'copy'
      b.ctx.drawImage(a.canvas as CanvasImageSource, 0, 0)
      b.ctx.globalCompositeOperation = 'multiply'
      b.ctx.fillStyle = mask
      b.ctx.fillRect(0, 0, pw, ph)
      ctx.drawImage(b.canvas as CanvasImageSource, 0, 0, pw, ph, dx, 0, size.width, size.height)
    }
    ctx.restore()
  }

  return (ctx, theme, state, t) => {
    const env = { ctx, theme }
    const full = { x: 0, y: 0, w: size.width, h: size.height }
    const px = chromaOffset(state.p, unit(8))
    if (px >= 0.5) split(ctx, px)
    tearCanvas(env, full, tearSlices(t, seed + state.index, state.intensity * 0.7))
    drawTrackingBand(env, full, t, { seed: seed + state.index, alpha: 0.06 * state.intensity })
  }
}
