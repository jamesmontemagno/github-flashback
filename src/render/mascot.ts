/**
 * Mascot slots. The 'pearl' slot is the approved Copilot 3D head (`brandConfig.assets.monaPearl`, drawn with an animated
 * face by copilotHead.ts); if it fails to load the abstract pearl orb is drawn instead. `monaDefault` is still null, so
 * that slot draws the Invertocat in a soft glow. The pearl slot is reserved for the Copilot / AI chapter.
 */
import { brandConfig } from '../brand/brand.config.ts'
import { green, pearl } from '../brand/colors.ts'
import { withAlpha } from './color.ts'
import { type DrawEnv, withState } from './env.ts'
import { drawImageContain, loadImage, type ImageSource } from './images.ts'
import { drawCopilotHead } from './copilotHead.ts'
import { drawLogo } from './logo.ts'
import { drawGlow } from './shapes.ts'

export type MascotSlot = 'pearl' | 'default'

/** True when Brand & Marketing has supplied art for the slot (otherwise the fallback graphic is drawn). */
export function mascotSlotFilled(slot: MascotSlot): boolean {
  return Boolean(slot === 'pearl' ? brandConfig.assets.monaPearl : brandConfig.assets.monaDefault)
}

/** Loads the slot's image, or resolves null when the slot is empty or the load fails. */
export async function loadMascot(slot: MascotSlot): Promise<ImageSource | null> {
  const url = slot === 'pearl' ? brandConfig.assets.monaPearl : brandConfig.assets.monaDefault
  if (!url) return null
  try {
    return await loadImage(url)
  } catch {
    return null
  }
}

export interface PearlOrbOptions {
  /** Seconds; swirls drift slowly (default 0). */
  t?: number
  /** Soft outer glow strength 0..1 (default 1). */
  glow?: number
  alpha?: number
}

/**
 * Abstract "pearl" orb: iridescent sphere in the Copilot pearl palette with a slow multi-colour swirl, specular
 * highlight and soft halo. `radius` is the sphere radius (halo extends to ~2x). Pure function of `t`.
 */
export function drawPearlOrb(env: DrawEnv, cx: number, cy: number, radius: number, opts: PearlOrbOptions = {}): void {
  const { ctx } = env
  const t = opts.t ?? 0
  if (radius <= 0) return
  const glow = opts.glow ?? 1
  withState(ctx, () => {
    ctx.globalAlpha *= opts.alpha ?? 1
    if (glow > 0) {
      drawGlow(env, cx, cy, radius * 2, pearl.glowC, 0.32 * glow, 'cosine')
      drawGlow(env, cx - radius * 0.2, cy + radius * 0.1, radius * 1.7, pearl.glowB, 0.4 * glow, 'cosine')
    }
    const body = ctx.createRadialGradient(cx - radius * 0.35, cy - radius * 0.4, radius * 0.05, cx, cy, radius)
    body.addColorStop(0, '#FFFFFF')
    body.addColorStop(0.3, pearl.glowD)
    body.addColorStop(0.62, pearl.glowB)
    body.addColorStop(0.86, pearl.glowA)
    body.addColorStop(1, '#6B7BEF')
    ctx.beginPath()
    ctx.arc(cx, cy, radius, 0, Math.PI * 2)
    ctx.fillStyle = body
    ctx.fill()

    ctx.save()
    ctx.beginPath()
    ctx.arc(cx, cy, radius, 0, Math.PI * 2)
    ctx.clip()
    const blobs: [string, number, number, number][] = [
      [pearl.glowC, 0.0, 0.52, 0.9],
      [pearl.glowD, 2.1, 0.46, 0.8],
      [pearl.glowB, 4.2, 0.58, 0.85],
    ]
    for (const [color, phase, orbit, size] of blobs) {
      const a = t * 0.35 + phase
      const bx = cx + Math.cos(a) * radius * orbit
      const by = cy + Math.sin(a * 1.3) * radius * orbit * 0.8
      const g = ctx.createRadialGradient(bx, by, 0, bx, by, radius * size)
      g.addColorStop(0, withAlpha(color, 0.75))
      g.addColorStop(1, withAlpha(color, 0))
      ctx.fillStyle = g
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2)
    }
    const shade = ctx.createRadialGradient(cx - radius * 0.3, cy - radius * 0.35, radius * 0.4, cx, cy, radius * 1.05)
    shade.addColorStop(0, 'rgba(11,16,32,0)')
    shade.addColorStop(1, 'rgba(11,16,32,0.32)')
    ctx.fillStyle = shade
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2)
    ctx.restore()

    ctx.beginPath()
    ctx.arc(cx, cy, radius - radius * 0.012, 0, Math.PI * 2)
    ctx.lineWidth = Math.max(1.5, radius * 0.025)
    const rim = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius)
    rim.addColorStop(0, 'rgba(255,255,255,0.85)')
    rim.addColorStop(0.5, 'rgba(255,255,255,0.12)')
    rim.addColorStop(1, 'rgba(255,255,255,0.4)')
    ctx.strokeStyle = rim
    ctx.stroke()

    ctx.save()
    ctx.translate(cx - radius * 0.34, cy - radius * 0.42)
    ctx.rotate(-0.6)
    ctx.scale(1, 0.55)
    const spec = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * 0.38)
    spec.addColorStop(0, 'rgba(255,255,255,0.95)')
    spec.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = spec
    ctx.beginPath()
    ctx.arc(0, 0, radius * 0.38, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  })
}

export interface MascotOptions extends PearlOrbOptions {
  /** Loaded art for the slot (from `loadMascot`). Null/undefined draws the fallback graphic. */
  image?: ImageSource | null
}

/**
 * Draws a mascot centred at `(cx, cy)` fitting a `size x size` box. With approved art it is drawn undistorted; with
 * no art: 'pearl' -> abstract pearl orb, 'default' -> Invertocat on a soft GitHub Green glow disc.
 */
export function drawMascot(env: DrawEnv, slot: MascotSlot, cx: number, cy: number, size: number, opts: MascotOptions = {}): void {
  const { ctx, theme } = env
  if (opts.image && slot === 'pearl') {
    drawCopilotHead(env, cx, cy, size, { image: opts.image, t: opts.t, glow: opts.glow, alpha: opts.alpha })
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
  if (slot === 'pearl') {
    drawPearlOrb(env, cx, cy, size / 2, opts)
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
