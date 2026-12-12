/**
 * The GitHub Copilot 3D head. The artwork (`public/brand/copilot-head.png`) is a blank-faced sprite; the face is drawn
 * here so it can blink and glance around. Everything is a pure function of `t` (seconds), so stills and video frames
 * agree.
 */
import { copilotEyes, pearl } from '../brand/colors.ts'
import { withAlpha } from './color.ts'
import { type DrawEnv, withState } from './env.ts'
import { type ImageSource } from './images.ts'
import { drawGlow, roundRect } from './shapes.ts'

/** Pixel size of `public/brand/copilot-head.png`; the face geometry below is in these units. */
export const HEAD_SPRITE = { w: 330, h: 264 } as const

/** Where the two lit eyes sit on the sprite's screen. */
export const HEAD_EYES = { xs: [132, 196], cy: 173.5, w: 21, h: 38 } as const

export const BLINK_PERIOD = 4.6
const BLINK_LENGTH = 0.3

/** 1 = eyes open, ~0.08 = closed. A quick blink at the end of every `BLINK_PERIOD`. */
export function blinkOpenness(t: number): number {
  const p = ((t % BLINK_PERIOD) + BLINK_PERIOD) % BLINK_PERIOD
  const start = BLINK_PERIOD - BLINK_LENGTH
  if (p < start) return 1
  const k = (p - start) / BLINK_LENGTH
  return 1 - 0.92 * (1 - Math.abs(2 * k - 1))
}

/** Drawn size of the head for a caller `size` (the head is `size` wide). */
export function headSize(size: number): { w: number; h: number } {
  const w = Math.max(0, size)
  return { w, h: (w * HEAD_SPRITE.h) / HEAD_SPRITE.w }
}

export interface CopilotHeadOptions {
  image: ImageSource
  /** Seconds. Drives the float, tilt, glance, and blink (default 0: still, eyes open). */
  t?: number
  /** Soft pearl halo strength 0..1 (default 1). */
  glow?: number
  alpha?: number
}

function drawFace(env: DrawEnv, k: number, t: number): void {
  const { ctx } = env
  const open = blinkOpenness(t)
  const glance = Math.sin(t * 0.6) * 1.6
  const { w, h, cy } = HEAD_EYES
  const eh = Math.max(3, h * open)
  for (const cx of HEAD_EYES.xs) {
    const x = cx - w / 2 + glance
    const y = cy - eh / 2
    withState(ctx, () => {
      ctx.beginPath()
      roundRect(ctx, x, y, w, eh, [w / 2, w / 2, 3, 3])
      const fill = ctx.createLinearGradient(0, y, 0, y + eh)
      fill.addColorStop(0, copilotEyes.top)
      fill.addColorStop(1, copilotEyes.bottom)
      ctx.shadowColor = withAlpha(copilotEyes.glow, 0.9)
      ctx.shadowBlur = 9 * k
      ctx.fillStyle = fill
      ctx.fill()
    })
    withState(ctx, () => {
      ctx.beginPath()
      roundRect(ctx, x, y, w, eh, [w / 2, w / 2, 3, 3])
      ctx.clip()
      ctx.fillStyle = withAlpha(copilotEyes.scan, 0.26)
      for (let ly = y + 2; ly < y + eh; ly += 3.4) ctx.fillRect(x, ly, w, 1.1)
    })
  }
}

/** Draws the head centred at `(cx, cy)`; `size` is the width of the head. */
export function drawCopilotHead(env: DrawEnv, cx: number, cy: number, size: number, opts: CopilotHeadOptions): void {
  const { ctx } = env
  const { w, h } = headSize(size)
  if (w <= 0) return
  const t = opts.t ?? 0
  const glow = opts.glow ?? 1
  const k = w / HEAD_SPRITE.w
  withState(ctx, () => {
    ctx.globalAlpha *= opts.alpha ?? 1
    if (glow > 0) {
      drawGlow(env, cx, cy, w * 0.95, pearl.glowC, 0.3 * glow, 'cosine')
      drawGlow(env, cx - w * 0.1, cy + h * 0.12, w * 0.8, pearl.glowB, 0.38 * glow, 'cosine')
    }
    ctx.translate(cx, cy + Math.sin(t * 1.1) * size * 0.012)
    ctx.rotate(Math.sin(t * 0.7) * 0.012)
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(opts.image, -w / 2, -h / 2, w, h)
    ctx.translate(-w / 2, -h / 2)
    ctx.scale(k, k)
    drawFace(env, k, t)
  })
}
