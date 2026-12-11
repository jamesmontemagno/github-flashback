/**
 * Mascot slots. The 'pearl' slot is GitHub Copilot, drawn as the official Copilot octicon, and is reserved for the
 * Copilot / AI chapter. `monaDefault` is still null, so the 'default' slot draws the Flashback mark in a soft glow.
 */
import { brandConfig } from '../brand/brand.config.ts'
import { green, pearl } from '../brand/colors.ts'
import { COPILOT_MARK_PATHS, COPILOT_MARK_SIZE } from '../brand/copilotMark.ts'
import { withAlpha } from './color.ts'
import { type DrawEnv, withState } from './env.ts'
import { drawImageContain, loadImage, type ImageSource } from './images.ts'
import { drawLogo } from './logo.ts'
import { drawGlow } from './shapes.ts'

export type MascotSlot = 'pearl' | 'default'

/** Share of the mascot box the Copilot mark spans. */
const MARK_SHARE = 0.8

/** Loads the 'default' slot's art, or resolves null when the slot is empty or the load fails. */
export async function loadMascot(): Promise<ImageSource | null> {
  const url = brandConfig.assets.monaDefault
  if (!url) return null
  try {
    return await loadImage(url)
  } catch {
    return null
  }
}

export interface CopilotMarkOptions {
  /** Seconds; the mark bobs gently (default 0: still). */
  t?: number
  /** Soft pearl halo strength 0..1 (default 1). */
  glow?: number
  alpha?: number
}

let markPaths: Path2D[] | undefined

/**
 * The GitHub Copilot octicon centred at `(cx, cy)` inside a `size x size` box, in the theme's text colour with an
 * optional pearl halo. Pure function of `t`, so stills and video frames agree.
 */
export function drawCopilotMark(env: DrawEnv, cx: number, cy: number, size: number, opts: CopilotMarkOptions = {}): void {
  const { ctx, theme } = env
  if (size <= 0 || typeof Path2D === 'undefined') return
  markPaths ??= COPILOT_MARK_PATHS.map((d) => new Path2D(d))
  const paths = markPaths
  const t = opts.t ?? 0
  const glow = opts.glow ?? 1
  const w = size * MARK_SHARE
  withState(ctx, () => {
    ctx.globalAlpha *= opts.alpha ?? 1
    if (glow > 0) {
      drawGlow(env, cx, cy, size * 0.95, pearl.glowC, 0.3 * glow, 'cosine')
      drawGlow(env, cx - size * 0.1, cy + size * 0.1, size * 0.8, pearl.glowB, 0.38 * glow, 'cosine')
    }
    ctx.translate(cx - w / 2, cy - w / 2 + Math.sin(t * 1.1) * size * 0.012)
    ctx.scale(w / COPILOT_MARK_SIZE, w / COPILOT_MARK_SIZE)
    ctx.fillStyle = theme.text
    for (const p of paths) ctx.fill(p)
  })
}

export interface MascotOptions extends CopilotMarkOptions {
  /** Loaded art for the slot (from `loadMascot`). Null/undefined draws the fallback graphic. */
  image?: ImageSource | null
}

/**
 * Draws a mascot centred at `(cx, cy)` fitting a `size x size` box. 'pearl' is always the Copilot octicon. 'default'
 * draws approved art undistorted, or the Flashback mark on a soft emerald glow disc when there is none.
 */
export function drawMascot(env: DrawEnv, slot: MascotSlot, cx: number, cy: number, size: number, opts: MascotOptions = {}): void {
  const { ctx, theme } = env
  if (slot === 'pearl') {
    drawCopilotMark(env, cx, cy, size, opts)
    return
  }
  if (opts.image) {
    const image = opts.image
    withState(ctx, () => {
      ctx.globalAlpha *= opts.alpha ?? 1
      drawImageContain(ctx, image, cx - size / 2, cy - size / 2, size, size)
    })
    return
  }
  withState(ctx, () => {
    ctx.globalAlpha *= opts.alpha ?? 1
    drawGlow(env, cx, cy, size * 0.95, green[4], 0.35 * (opts.glow ?? 1), 'cosine')
    const r = size * 0.36
    const disc = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.4, r * 0.1, cx, cy, r)
    disc.addColorStop(0, theme.dark ? '#232925' : '#FFFFFF')
    disc.addColorStop(1, theme.dark ? '#101411' : '#E4EBE6')
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.fillStyle = disc
    ctx.fill()
    ctx.lineWidth = Math.max(2, size * 0.012)
    ctx.strokeStyle = withAlpha(green[4], 0.8)
    ctx.stroke()
    drawLogo(env, cx, cy, r * 1.05, { anchor: { x: 0.5, y: 0.5 } })
  })
}
