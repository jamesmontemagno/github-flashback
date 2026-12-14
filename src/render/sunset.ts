import { drive, flashback as ink, sunsetInks } from '../brand/colors.ts'
import { mulberry32 } from '../util/rng.ts'
import { mixColors, withAlpha } from './color.ts'
import { easeOutCubic, progress } from './motion.ts'
import { fillRoundRect } from './shapes.ts'
import { drawText, fitText } from './text.ts'
import { withState } from './env.ts'
import type { Rect } from './layout.ts'
import { imageSizes, type Ctx2D, type RenderEnv } from './types.ts'

const tau = Math.PI * 2

const skies = {
  sunset: { high: drive.plum, low: drive.sunset, glow: ink.orange, rim: drive.peach, disc: ink.yellow },
  dawn: { high: drive.grape, low: drive.mauve, glow: drive.peach, rim: ink.cream, disc: ink.cream },
  gold: { high: drive.plum, low: ink.deepOrange, glow: ink.yellow, rim: ink.coral, disc: ink.cream },
  night: { high: drive.midnight, low: drive.glass, glow: ink.sky, rim: ink.pink, disc: ink.cyan },
}
export type SkyLight = keyof typeof skies

/** A disc of screen-printed ink with strips of sky showing through the lower half. */
function sun(ctx: Ctx2D, x: number, y: number, radius: number, light: SkyLight, violet: number) {
  const halo = ctx.createRadialGradient(x, y, 0, x, y, radius * 2.1)
  const tint = mixColors(skies[light].glow, ink.pink, violet)
  halo.addColorStop(0, withAlpha(tint, 0.72))
  halo.addColorStop(0.54, withAlpha(tint, 0.26))
  halo.addColorStop(1, withAlpha(tint, 0))
  ctx.fillStyle = halo
  ctx.fillRect(x - radius * 2.1, y - radius * 2.1, radius * 4.2, radius * 4.2)
  withState(ctx, () => {
    ctx.beginPath()
    ctx.arc(x, y, radius, 0, tau)
    ctx.clip()
    const fill = ctx.createLinearGradient(x, y - radius, x, y + radius * 0.7)
    fill.addColorStop(0, ink.paper)
    fill.addColorStop(0.25, mixColors(skies[light].disc, ink.lilac, violet))
    fill.addColorStop(0.63, tint)
    fill.addColorStop(1, ink.magenta)
    ctx.fillStyle = withAlpha(drive.plum, 0.65)
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
    ctx.fillStyle = fill
    ctx.fillRect(x - radius, y - radius, 2 * radius, radius * 0.71)
    for (let i = 0; i < 11; i++) {
      ctx.fillRect(x - radius, y + radius * (-0.276 + i * 0.124), radius * 2, radius * (0.106 - 0.007 * i))
    }
  })
}

/** A curved trunk and tapered, split fronds. The ground is the local origin. */
export function drawPalm(ctx: Ctx2D, x: number, ground: number, height: number, mirror: boolean) {
  withState(ctx, () => {
    ctx.translate(x, ground)
    ctx.scale(height * (mirror ? -1 : 1), height)
    ctx.fillStyle = drive.shadow
    ctx.beginPath()
    ctx.moveTo(-0.04, 0)
    ctx.quadraticCurveTo(-0.02, -0.52, 0.16, -0.82)
    ctx.lineTo(0.18, -0.82)
    ctx.quadraticCurveTo(0.045, -0.52, 0.035, 0)
    ctx.fill()
    ctx.translate(0.17, -0.81)
    for (let i = 0; i < 10; i++) {
      const side = i % 2 ? -1 : 1
      const angle = Math.floor(i / 2) * 0.51 - 1 + 0.09 * side
      withState(ctx, () => {
        ctx.scale(side, 1)
        ctx.rotate(angle)
        const scale = 0.66 + 0.32 * Math.cos(angle)
        ctx.scale(scale, scale)
        ctx.beginPath()
        ctx.moveTo(0, 0)
        ctx.quadraticCurveTo(0.21, -0.17, 0.36, 0.11)
        ctx.lineTo(0.24, 0.025)
        ctx.lineTo(0.22, -0.01)
        ctx.lineTo(0.22, 0.025)
        ctx.lineTo(0.15, -0.004)
        ctx.lineTo(0.13, -0.04)
        ctx.lineTo(0.135, -0.004)
        ctx.lineTo(0.07, -0.016)
        ctx.fill()
      })
    }
  })
}

function ridges(ctx: Ctx2D, width: number, horizon: number, x: number, r: number, t: number) {
  for (let layer = 0; layer < 3; layer++) {
    const pitch = r * (0.19 + layer * 0.04)
    const offset = Math.sin(t * 0.24) * r * (layer + 1) * 0.12
    ctx.fillStyle = [drive.mauve, drive.grape, drive.midnight][layer]
    ctx.beginPath()
    ctx.moveTo(-r, horizon + 1)
    for (let i = -5; i * pitch < width + r; i++) {
      const px = i * pitch + offset
      const valley = Math.min(1, Math.abs(px - x) / (r * 1.6))
      const h = (0.46 + 0.21 * Math.sin(i * 0.73 + layer) + 0.14 * Math.sin(i * 1.73 - 1.3 * layer)) * (1 - layer * 0.22)
      ctx.lineTo(px, horizon - r * h * valley)
    }
    ctx.lineTo(width + r, horizon + 1)
    ctx.fill()
  }
}

function city(ctx: Ctx2D, width: number, horizon: number, x: number, r: number, t: number, seed: number) {
  const rng = mulberry32(seed)
  const pitch = r / 6
  const offset = Math.sin(t * 0.22) * pitch * 0.55
  for (let i = -2; i * pitch < width + pitch; i++) {
    const left = i * pitch + offset
    const height = r * (0.17 + 0.85 * rng() ** 2) * Math.min(1, Math.abs(left - x) / r)
    const top = horizon - height
    const w = pitch * (0.7 + rng() * 0.55)
    ctx.fillStyle = i % 3 === 0 ? drive.midnight : drive.grape
    ctx.fillRect(left, top, w, height + 1)
    ctx.fillRect(left + w * 0.22, top - height * 0.08, w * 0.66, height * 0.1)
    if (i % 3 === 0) ctx.fillRect(left + w * 0.5, top - height * 0.31, w * 0.04, height * 0.31)
    ctx.fillStyle = i % 3 === 0 ? ink.cyan : ink.pink
    ctx.fillRect(left + w * 0.1, top + w * 0.1, w * 0.05, height * 0.76)
    for (let j = 1; j <= 7; j++) {
      if (rng() < 0.42 && height > r * 0.16) ctx.fillRect(left + w * 0.38, top + (j * height) / 9, w * 0.36, r * 0.012)
    }
  }
}

export interface Vista {
  /** Coordinates of the vanishing point and radius of the setting sun, in logical pixels. */
  x: number
  horizon: number
  radius: number
  seed: number
  t: number
  urban?: boolean
  light?: SkyLight
  /** The sky shifts from the warm sunset (0) to violet afterglow (1) for the AI tracks. */
  violet?: number
}

/** Paint the sky down to its vanishing point. The road or a dark foreground fills the remaining area. */
export function drawSky(ctx: Ctx2D, width: number, { x, horizon, radius: r, seed, t, urban, light = 'sunset', violet = 0 }: Vista) {
  const sky = skies[light]
  withState(ctx, () => {
    const g = ctx.createLinearGradient(0, horizon - r * 3.6, 0, horizon)
    g.addColorStop(0, drive.ink)
    g.addColorStop(0.34, drive.midnight)
    g.addColorStop(0.59, mixColors(sky.high, drive.glass, violet))
    g.addColorStop(0.78, mixColors(sky.low, ink.violet, violet))
    g.addColorStop(0.93, mixColors(sky.glow, ink.pink, violet))
    g.addColorStop(1, mixColors(sky.rim, ink.coral, violet))
    ctx.fillStyle = g
    ctx.fillRect(0, 0, width, Math.ceil(horizon) + 1)
    const rng = mulberry32(seed)
    const u = r / 200
    ctx.fillStyle = withAlpha(ink.cream, 0.55)
    for (let i = 0; i < 100; i++) {
      const px = rng() * width + Math.sin(t * 0.12) * 6 * u
      const py = rng() * (horizon - 0.55 * r)
      const a = (0.6 + rng() * 1.75) * u
      ctx.fillRect(px, py, a, a)
      if (i % 15 === 0) {
        ctx.fillRect(px - a * 1.8, py, a * 4.6, a)
        ctx.fillRect(px, py - a * 1.8, a, a * 4.6)
      }
    }
    // Consume the same four samples for every cloud, including those hidden behind the moving sun.
    ctx.fillStyle = withAlpha(drive.plum, 0.32)
    for (let i = 0; i < 23; i++) {
      const px = rng() * width + Math.sin(t * 0.2 + i) * 24 * u
      const py = horizon - (rng() * 0.96 + 0.12) * r
      const w = r * (0.2 + rng() * 0.95)
      ctx.fillRect(px, py, w, (1 + rng() * 4) * u)
    }
    sun(ctx, x, horizon - r * 0.59, r, light, violet)
    ridges(ctx, width, horizon, x, r, t)
    if (urban) city(ctx, width, horizon, x, r, t, seed)
  })
}

/** The low horizon of a printed sleeve. Keep the warm sky under the numbers and the dark hills under the footer. */
export function drawSunsetPrint(env: RenderEnv, openHorizon = false) {
  const {
    ctx,
    size: { width, height },
    theme,
  } = env
  const short = Math.min(width, height)
  const story = width === imageSizes.story.width && height === imageSizes.story.height
  const horizon = height - short * (story ? 0.09 : 0.115)
  const radius = short * (openHorizon ? 0.145 : story ? 0.139 : 0.115)
  const x = width * 0.79
  const violet = Number(theme.id === 'pearl')
  withState(ctx, () => {
    ctx.fillStyle = drive.midnight
    ctx.fillRect(0, 0, width, height)
    drawSky(ctx, width, { x, horizon, radius, seed: 194, t: 0, urban: true, violet })
    drawPalm(ctx, width * 0.91, horizon + 1, short * 0.275, true)
    drawPalm(ctx, width * 0.07, horizon + 1, short * (openHorizon ? 0.15 : 0.21), false)
    const center = horizon - radius * 0.59
    const shade = openHorizon
      ? ctx.createRadialGradient(x, center, radius, x, center, radius * 2.25)
      : ctx.createLinearGradient(0, 0, 0, horizon)
    if (openHorizon) {
      shade.addColorStop(0, withAlpha(drive.ink, 0))
      shade.addColorStop(1, withAlpha(drive.ink, 0.65))
    } else {
      shade.addColorStop(0, withAlpha(drive.ink, 0.3))
      shade.addColorStop(0.52, withAlpha(violet ? drive.glass : drive.plum, 0.41))
      shade.addColorStop(1 - (radius * 1.8) / horizon, withAlpha(drive.ink, 0.68))
      shade.addColorStop(1 - (radius * (story ? 1.19 : 0.73)) / horizon, withAlpha(drive.ink, story ? 0.76 : 0.68))
      shade.addColorStop(1, withAlpha(drive.ink, 0.08))
    }
    ctx.fillStyle = shade
    ctx.fillRect(0, 0, width, horizon)
    ctx.fillStyle = drive.shadow
    ctx.fillRect(0, horizon, width, height - horizon)
    ctx.strokeStyle = withAlpha(ink.violet, 0.34)
    ctx.lineWidth = short * 0.0014
    ctx.beginPath()
    for (let i = -16; i <= 16; i++) {
      ctx.moveTo(x + i * width * 0.055, horizon)
      ctx.lineTo(x + i * width * 0.105, height)
    }
    for (let i = 0; i <= 5; i++) {
      const py = horizon + (height - horizon) * (i / 5) ** 2
      ctx.moveTo(0, py)
      ctx.lineTo(width, py)
    }
    ctx.stroke()
  })
}

/** Offset spot inks and a slight forward slant, matching the sleeve headline. */
export function speedType(env: RenderEnv, text: string, rect: Rect, size: number, color: string = ink.gold, center = false) {
  const { ctx } = env
  withState(ctx, () => {
    const fit = fitText(env, text, { size, weight: 880 }, { maxWidth: rect.w - size * 0.15, minSize: 24 })
    const x = rect.x + (center ? (rect.w - fit.width) / 2 : fit.size * 0.064)
    const y = rect.y + rect.h / 2
    ctx.transform(1, 0, -0.14, 1, y * 0.14, 0)
    const style = { size: fit.size, baseline: 'middle' as const, weight: 880 }
    drawText(env, fit.text, x - fit.size * 0.02, y + fit.size * 0.062, { ...style, color: drive.rear })
    drawText(env, fit.text, x - fit.size * 0.01, y + fit.size * 0.033, { ...style, color: ink.orange })
    drawText(env, fit.text, x, y, { ...style, color })
  })
}

/** LED levels keep the real distribution; animation scales only their height. */
export function equalizer(env: RenderEnv, values: readonly number[], rect: Rect, p = 1, colors: readonly string[] = sunsetInks) {
  const max = Math.max(1, ...values)
  const pitch = rect.w / Math.max(values.length, 1)
  const { ctx } = env
  const base = rect.y + rect.h
  const led = Math.max(1, Math.min(env.size.width, env.size.height) / 90)
  withState(ctx, () => {
    values.forEach((value, i) => {
      const x = rect.x + i * pitch
      const start = (i / values.length) * 0.45
      const h = ((rect.h * value) / max) * easeOutCubic(progress(p, start, start + 0.55))
      if (h <= 0) return
      const color = colors[Math.floor((i / values.length) * colors.length)]
      fillRoundRect(ctx, { x, y: base - h, w: pitch * 0.78, h }, Math.min(4, pitch * 0.06), color)
      ctx.fillStyle = drive.midnight
      for (let step = led; step < h; step += led) ctx.fillRect(x, base - step, pitch * 0.78, led / 6)
    })
  })
}

export function drawTapeStripe(ctx: Ctx2D, rect: Rect, colors: readonly string[]) {
  withState(ctx, () => {
    const pitch = rect.w / colors.length
    ctx.translate(rect.x, rect.y)
    ctx.transform(1, 0, -0.5, 1, rect.h / 2, 0)
    colors.forEach((color, i) => {
      ctx.fillStyle = color
      ctx.fillRect(i * pitch, 0, pitch * 0.88, rect.h)
    })
  })
}
