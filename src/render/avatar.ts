/** GitHub avatars: CORS-clean loading, circular crop + ring, and a branded fallback when the image is missing. */
import { type DrawEnv, withState } from './env.ts'
import { drawImageCover, loadImage, type ImageSource } from './images.ts'
import { contrastRatio } from './color.ts'
import { graphemes } from './text-layout.ts'
import { drawLogo } from './logo.ts'
import { font, SANS } from './fonts.ts'

/** Appends the `s` (size) query param GitHub avatar URLs understand so we don't download a huge original. */
export function sizedAvatarUrl(url: string, px: number): string {
  try {
    const u = new URL(url)
    if (u.hostname.endsWith('githubusercontent.com') || u.hostname === 'github.com') {
      u.searchParams.set('s', String(Math.max(40, Math.round(px))))
      return u.toString()
    }
  } catch {
    // not an absolute URL: use as is
  }
  return url
}

/**
 * Loads an avatar with `crossOrigin='anonymous'` (avatars.githubusercontent.com sends CORS headers) so drawing it
 * never taints the canvas. Resolves to `null` on ANY failure; pass that to `drawAvatar` for the fallback graphic.
 */
export async function loadAvatar(url: string | null | undefined, opts: { size?: number } = {}): Promise<ImageSource | null> {
  if (!url) return null
  try {
    return await loadImage(opts.size ? sizedAvatarUrl(url, opts.size) : url, { crossOrigin: 'anonymous' })
  } catch {
    return null
  }
}

export interface AvatarOptions {
  /** Accent ring around the avatar (default true). The ring is INSIDE `radius`. */
  ring?: boolean
  ringColor?: string
  /** Login/name whose first letter is shown when `img` is null. Without it the Invertocat is shown. */
  monogram?: string
  alpha?: number
}

/**
 * Draws a circular avatar centred at `(cx, cy)`. `radius` is the OUTER radius including the ring. When `img` is null
 * a theme-accent disc with the monogram (or the Invertocat) is drawn instead.
 */
export function drawAvatar(env: DrawEnv, img: ImageSource | null, cx: number, cy: number, radius: number, opts: AvatarOptions = {}): void {
  const { ctx, theme } = env
  if (radius <= 0) return
  const ring = opts.ring !== false
  const ringW = ring ? Math.max(2, radius * 0.055) : 0
  const inner = radius - ringW * 2
  withState(ctx, () => {
    ctx.globalAlpha *= opts.alpha ?? 1
    if (ring) {
      const g = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius)
      g.addColorStop(0, opts.ringColor ?? theme.accentSoft)
      g.addColorStop(1, opts.ringColor ?? theme.accent)
      ctx.beginPath()
      ctx.arc(cx, cy, radius - ringW / 2, 0, Math.PI * 2)
      ctx.lineWidth = ringW
      ctx.strokeStyle = g
      ctx.stroke()
    }
    ctx.beginPath()
    ctx.arc(cx, cy, inner, 0, Math.PI * 2)
    ctx.clip()
    if (img) {
      drawImageCover(ctx, img, cx - inner, cy - inner, inner * 2, inner * 2)
      return
    }
    const g = ctx.createLinearGradient(cx - inner, cy - inner, cx + inner, cy + inner)
    g.addColorStop(0, theme.accentSoft)
    g.addColorStop(1, theme.accent)
    ctx.fillStyle = g
    ctx.fillRect(cx - inner, cy - inner, inner * 2, inner * 2)
    const ink = contrastRatio(theme.accent, '#101411') >= contrastRatio(theme.accent, '#FFFFFF') ? '#101411' : '#FFFFFF'
    const letter = opts.monogram ? graphemes(opts.monogram.trim())[0]?.toUpperCase() : undefined
    if (letter) {
      ctx.fillStyle = ink
      ctx.font = font(700, inner * 1.05, SANS)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(letter, cx, cy + inner * 0.05)
    } else {
      const h = inner * 1.1
      drawLogo({ ctx, theme }, cx, cy, h, { anchor: { x: 0.5, y: 0.5 }, color: ink === '#FFFFFF' ? 'white' : 'black' })
    }
  })
}
