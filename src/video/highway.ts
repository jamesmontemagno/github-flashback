/** An original rear chase camera. Depth is measured from the vanishing point (0) to the camera (1). */
import { drive, flashback as ink } from '../brand/colors.ts'
import { withAlpha } from '../render/color.ts'
import { withState } from '../render/env.ts'
import { easeInOutCubic, fract, lerp, progress } from '../render/motion.ts'
import { fillRoundRect } from '../render/shapes.ts'
import { drawPalm, drawSky, type Vista } from '../render/sunset.ts'
import { drawText } from '../render/text.ts'
import type { RenderEnv } from '../render/types.ts'

type Point = [number, number]

/** Local coordinates are centred on the rear axle, 400 units across. */
function coupe(env: RenderEnv, x: number, y: number, width: number, year: number, t: number, urban: boolean) {
  const { ctx } = env
  const body = urban ? ink.cyan : ink.pink
  const dark = urban ? drive.teal : drive.rear
  const rim = urban ? ink.sky : ink.magenta
  const shape = (color: string | CanvasGradient, points: Point[]) => {
    ctx.fillStyle = color
    ctx.beginPath()
    for (const [px, py] of points) ctx.lineTo(px, py)
    ctx.closePath()
    ctx.fill()
  }
  withState(ctx, () => {
    ctx.translate(x, y)
    ctx.scale(width / 400, width / 400)
    // Reflected lights extend toward the viewer as the asphalt moves under the car.
    const reflection = ctx.createLinearGradient(0, -25, 0, 94)
    reflection.addColorStop(0, withAlpha(ink.magenta, 0.74))
    reflection.addColorStop(1, withAlpha(ink.magenta, 0))
    shape(reflection, [
      [-147, -25],
      [147, -25],
      [258, 94],
      [-258, 94],
    ])
    ctx.fillStyle = drive.shadow
    ctx.beginPath()
    ctx.ellipse(0, 0, 208, 17, 0, 0, Math.PI * 2)
    ctx.fill()
    for (const side of [-1, 1]) {
      fillRoundRect(ctx, { x: side * 142 - 29, y: -58, w: 58, h: 64 }, 8, drive.shadow)
    }
    ctx.translate(0, Math.sin(t * 6) * 1.2 - 2)
    // The roof and rear window catch the last light from the horizon.
    shape(body, [
      [-181, -71],
      [-147, -86],
      [-105, -143],
      [-86, -149],
      [86, -149],
      [105, -143],
      [147, -86],
      [181, -71],
    ])
    shape(ink.cream, [
      [-106, -140],
      [-90, -149],
      [90, -149],
      [107, -140],
      [80, -144],
      [-80, -144],
    ])
    const glass = ctx.createLinearGradient(0, -143, 0, -77)
    glass.addColorStop(0, drive.peach)
    glass.addColorStop(0.3, drive.sunset)
    glass.addColorStop(1, drive.grape)
    shape(glass, [
      [-137, -83],
      [-99, -139],
      [99, -139],
      [137, -83],
    ])
    for (let i = 0; i < 5; i++) {
      const w = 102 + i * 7,
        top = -134 + i * 11
      shape(drive.midnight, [
        [-w, top],
        [w, top],
        [w + 5, top + 7],
        [-w - 5, top + 7],
      ])
    }
    for (const side of [-1, 1])
      withState(ctx, () => {
        ctx.scale(side, 1)
        shape(dark, [
          [136, -87],
          [150, -107],
          [195, -109],
          [190, -93],
          [162, -91],
          [152, -79],
        ])
        shape(body, [
          [150, -107],
          [195, -109],
          [192, -102],
          [154, -103],
        ])
      })
    shape(dark, [
      [-189, -68],
      [-176, -22],
      [-78, -13],
      [78, -13],
      [176, -22],
      [189, -68],
      [145, -88],
      [-145, -88],
    ])
    shape(body, [
      [-189, -68],
      [-154, -89],
      [154, -89],
      [189, -68],
    ])
    shape(ink.cream, [
      [-182, -69],
      [-170, -74],
      [170, -74],
      [182, -69],
    ])
    shape(drive.ink, [
      [-181, -63],
      [181, -63],
      [173, -32],
      [-173, -32],
    ])
    shape(drive.shadow, [
      [-172, -25],
      [172, -25],
      [153, -11],
      [-153, -11],
    ])
    for (const side of [-1, 1])
      withState(ctx, () => {
        ctx.scale(side, 1)
        ctx.fillStyle = drive.midnight
        ctx.fillRect(119, -97, 10, 19)
        ctx.fillStyle = drive.tail
        ctx.fillRect(52, -57, 117, 17)
        for (let i = 0; i < 5; i++) {
          ctx.fillStyle = drive.peach
          ctx.fillRect(55 + i * 23, -54, 19, 10)
          ctx.fillStyle = ink.paper
          ctx.fillRect(55 + i * 23, -54, 19, 3)
        }
        ctx.fillStyle = rim
        ctx.fillRect(80, -29, 87, 3)
        ctx.fillStyle = drive.chrome
        ctx.fillRect(102, -16, 26, 6)
      })
    shape(drive.shadow, [
      [-183, -103],
      [183, -103],
      [179, -93],
      [-179, -93],
    ])
    ctx.fillStyle = body
    ctx.fillRect(-183, -105, 366, 4)
    fillRoundRect(ctx, { x: -34, y: -59, w: 68, h: 34 }, 4, ink.cream)
    drawText(env, String(year), 0, -41, { size: 22, weight: 850, family: 'mono', color: drive.ink, align: 'center', baseline: 'middle' })
  })
}

function road(env: RenderEnv, view: Vista, year: number, exit: number) {
  const {
    ctx,
    size: { width: w, height: h },
  } = env
  const { x, horizon: y, radius: r, t } = view
  const depth = h - y
  const half = Math.min(w * 0.67, depth * 2.55)
  const bend = Math.sin(t * 0.62) * Math.min(r * 0.38, w * 0.08)
  const point = (z: number, side = 0): Point => [x + bend * Math.sin(z * Math.PI) + side * (w * 0.011 + z * half), y + depth * z]
  const strip = (left: number, right: number, from: number, to: number, color: string | CanvasGradient) => {
    const steps = Math.ceil((to - from) * 22)
    if (steps < 1) return
    ctx.fillStyle = color
    ctx.beginPath()
    for (let i = 0; i <= steps; i++) ctx.lineTo(...point(lerp(from, to, i / steps), left))
    for (let i = steps; i >= 0; i--) ctx.lineTo(...point(lerp(from, to, i / steps), right))
    ctx.fill()
  }
  ctx.fillStyle = drive.midnight
  ctx.fillRect(0, y, w, depth)
  ctx.strokeStyle = drive.grid
  ctx.lineWidth = Math.max(1, h / 600)
  ctx.beginPath()
  for (let i = -16; i <= 16; i++) {
    ctx.moveTo(x + i * w * 0.055, y)
    ctx.lineTo(x + i * w * 0.17, h)
  }
  for (let i = 0; i < 10; i++) {
    const py = y + depth * fract(i / 10 + t * 0.15) ** 2.7
    ctx.moveTo(0, py)
    ctx.lineTo(w, py)
  }
  ctx.stroke()
  const surface = ctx.createLinearGradient(0, y, 0, h)
  surface.addColorStop(0, drive.sunset)
  surface.addColorStop(0.09, drive.grape)
  surface.addColorStop(0.42, drive.asphalt)
  surface.addColorStop(1, drive.ink)
  strip(-1, 1, 0, 1, surface)
  for (const side of [-1, 1]) {
    strip(side, side * 1.065, 0, 1, ink.magenta)
    strip(side * 0.94, side * 0.956, 0, 1, ink.pink)
    strip(side * 0.84, side * 0.857, 0, 1, ink.cyan)
    // Include the dash already passing the camera so its tail clears the bottom before wrapping.
    for (let i = 0; i <= 8; i++) {
      const phase = (i + fract(t * 2)) / 8
      const near = Math.min(phase, 1) ** 2.7,
        far = Math.max(0, phase - 0.058) ** 2.7
      strip(side * 0.315, side * 0.35, far, near, ink.cream)
      strip(side, side * 1.065, far, near, drive.ink)
    }
    for (let i = 0; i < 5; i++) {
      const phase = fract(i / 5 + t * 0.12 + side * 0.06)
      const z = phase ** 3
      const [px, py] = point(z, side * 1.65)
      const height = r * (0.09 + z * 3.1)
      if (px < -height || px > w + height) continue
      withState(ctx, () => {
        ctx.globalAlpha *= progress(phase, 0.04, 0.24) * (1 - progress(phase, 0.86, 1))
        if (view.urban) {
          ctx.fillStyle = drive.shadow
          ctx.fillRect(px, py - height, height * 0.032, height)
          ctx.fillRect(px - (side > 0 ? height * 0.28 : 0), py - height, height * 0.31, height * 0.05)
          ctx.fillStyle = ink.gold
          ctx.fillRect(px - (side > 0 ? height * 0.26 : -height * 0.12), py - height * 0.96, height * 0.16, height * 0.025)
        } else drawPalm(ctx, px, py, height, side > 0)
      })
    }
  }
  const z = 0.78 - 0.72 * exit
  const [cx, cy] = point(z, Math.sin(t * 0.55) * 0.05)
  const carW = Math.min(half * 0.64, w * 0.44) * (1 - exit * 0.89)
  coupe(env, cx, cy, carW, year, t, !!view.urban)
}

/** Shots switch between a low panorama under the data and a full-height chase shot beside it. */
export function drawHighway(env: RenderEnv, view: Vista, year: number, side: number, exit: number) {
  const {
    ctx,
    size: { width, height },
  } = env
  withState(ctx, () => {
    drawSky(ctx, width, view)
    road(env, view, year, exit)
    // Darken the text side of the windscreen, never the sun or the road itself.
    if (side > 0) {
      const shade = ctx.createLinearGradient(0, 0, width, 0)
      shade.addColorStop(0, withAlpha(drive.ink, 0.97 * side))
      shade.addColorStop(0.44, withAlpha(drive.ink, 0.87 * side))
      shade.addColorStop(0.54, withAlpha(drive.ink, 0.68 * side))
      shade.addColorStop(0.6, withAlpha(drive.ink, 0.09 * side))
      shade.addColorStop(0.64, withAlpha(drive.ink, 0))
      ctx.fillStyle = shade
      ctx.fillRect(0, 0, width, height)
    }
    const ceiling = ctx.createLinearGradient(0, view.horizon - view.radius * 2.9, 0, view.horizon - view.radius * 1.45)
    ceiling.addColorStop(0, withAlpha(drive.ink, 0.6))
    ceiling.addColorStop(1, withAlpha(drive.ink, 0))
    ctx.fillStyle = ceiling
    ctx.fillRect(0, 0, width, view.horizon)
  })
}

export function driveView(env: RenderEnv, t: number, seed: number, urban: boolean, side: number, open: number): Vista {
  const { width: w, height: h } = env.size
  const tall = h > w
  const sweep = Math.sin(t * 0.31 + (seed % 13))
  const horizon = lerp(h * (tall ? 0.77 : 0.815), h * (tall ? 0.65 : 0.636), open)
  const radius = lerp(h * (tall ? 0.11 : 0.126), Math.min(h * 0.254, w * 0.26), open)
  const x = w * (0.5 + side * 0.244 + sweep * 0.028)
  return { x, horizon, radius, seed, t, urban }
}

/** Camera changes ease on either side of a cut; seeking never depends on the previous frame. */
export function cameraAt(t: number, start: number, end: number, shots: readonly number[], i: number) {
  const shot = shots[i]
  return t < (start + end) / 2
    ? lerp(shots[i - 1] ?? shot, shot, easeInOutCubic(progress(t, start - 0.44, start + 0.44)))
    : lerp(shot, shots[i + 1] ?? shot, easeInOutCubic(progress(t, end - 0.44, end + 0.44)))
}
