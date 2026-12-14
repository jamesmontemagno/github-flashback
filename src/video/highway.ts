/** An original rear chase camera. Depth is measured from the vanishing point (0) to the camera (1). */
import { drive, flashback as ink } from '../brand/colors.ts'
import { withAlpha } from '../render/color.ts'
import { withState } from '../render/env.ts'
import type { Layout } from '../render/layout.ts'
import { easeInOutCubic, fract, lerp, progress } from '../render/motion.ts'
import { fillRoundRect, strokeRoundRect } from '../render/shapes.ts'
import { drawPalm, drawSky, type Vista } from '../render/sunset.ts'
import { drawText } from '../render/text.ts'
import type { RenderEnv } from '../render/types.ts'
import { classicRide, type Ride } from './ride.ts'

type Point = [number, number]
type RoadView = Vista & Ride & { roadBottom?: number; drift: number }

export const SIDE_PANEL = 0.545

function plate(env: RenderEnv, year: number, x: number, y: number) {
  fillRoundRect(env.ctx, { x: x - 34, y: y - 18, w: 68, h: 34 }, 4, ink.cream)
  drawText(env, String(year), x, y, { size: 22, weight: 850, family: 'mono', color: drive.ink, align: 'center', baseline: 'middle' })
}

function camper(env: RenderEnv, { paint, shade, trim }: Ride, year: number) {
  const { ctx } = env
  // A pair of cases strapped to the roof rack.
  fillRoundRect(ctx, { x: -116, y: -290, w: 142, h: 55 }, 11, shade)
  fillRoundRect(ctx, { x: 34, y: -280, w: 85, h: 45 }, 10, trim)
  for (const x of [-93, -9, 53, 92]) {
    ctx.fillStyle = drive.ink
    ctx.fillRect(x, x < 0 ? -290 : -280, 9, 47)
  }
  strokeRoundRect(ctx, { x: -146, y: -265, w: 292, h: 31 }, 7, drive.chrome, 6)
  fillRoundRect(ctx, { x: -164, y: -246, w: 328, h: 221 }, [36, 36, 10, 10], shade)
  fillRoundRect(ctx, { x: -160, y: -247, w: 320, h: 137 }, [31, 31, 0, 0], ink.cream)
  ctx.fillStyle = paint
  ctx.fillRect(-160, -124, 320, 83)
  ctx.fillStyle = shade
  ctx.fillRect(-160, -110, 320, 13)
  ctx.fillStyle = trim
  ctx.fillRect(-160, -110, 320, 6)
  ctx.fillStyle = drive.plum
  ctx.fillRect(-2, -223, 4, 182)
  const glass = ctx.createLinearGradient(0, -221, 0, -136)
  glass.addColorStop(0, drive.midnight)
  glass.addColorStop(0.7, drive.plum)
  glass.addColorStop(1, drive.sunset)
  for (const side of [-1, 1]) {
    withState(ctx, () => {
      ctx.scale(side, 1)
      fillRoundRect(ctx, { x: 10, y: -225, w: 135, h: 94 }, [10, 21, 10, 10], drive.ink)
      fillRoundRect(ctx, { x: 16, y: -219, w: 123, h: 82 }, [6, 16, 6, 6], glass)
      ctx.fillStyle = withAlpha(ink.cream, 0.25)
      for (let i = 0; i < 3; i++) ctx.fillRect(99 + i * 12, -210, 7, 65)
      fillRoundRect(ctx, { x: 162, y: -195, w: 27, h: 38 }, 7, drive.ink)
      ctx.fillStyle = paint
      ctx.fillRect(169, -191, 16, 5)
      fillRoundRect(ctx, { x: 119, y: -91, w: 31, h: 55 }, 7, drive.ink)
      ctx.fillStyle = drive.tail
      ctx.fillRect(124, -86, 21, 31)
      ctx.fillStyle = ink.paper
      ctx.fillRect(124, -83, 21, 6)
      ctx.fillRect(124, -50, 21, 9)
      ctx.fillStyle = shade
      for (let i = 0; i < 4; i++) ctx.fillRect(63, -83 + i * 10, 44, 5)
    })
  }
  fillRoundRect(ctx, { x: -172, y: -35, w: 344, h: 22 }, 7, drive.ink)
  ctx.fillStyle = drive.chrome
  ctx.fillRect(-164, -32, 328, 6)
  fillRoundRect(ctx, { x: -42, y: -89, w: 84, h: 51 }, 6, shade)
  plate(env, year, 0, -63)
}

function rally(env: RenderEnv, { paint, shade, trim }: Ride, year: number) {
  const { ctx } = env
  fillRoundRect(ctx, { x: -130, y: -234, w: 260, h: 31 }, 9, drive.shadow)
  ctx.fillStyle = trim
  for (let i = 0; i < 6; i++) ctx.fillRect(-114 + i * 40, -228, 29, 8)
  fillRoundRect(ctx, { x: -150, y: -216, w: 300, h: 160 }, 16, paint)
  fillRoundRect(ctx, { x: -139, y: -204, w: 278, h: 89 }, 8, drive.ink)
  const glass = ctx.createLinearGradient(0, -198, 0, -120)
  glass.addColorStop(0, drive.sunset)
  glass.addColorStop(0.42, drive.mauve)
  glass.addColorStop(1, drive.midnight)
  fillRoundRect(ctx, { x: -133, y: -198, w: 266, h: 77 }, 4, glass)
  ctx.fillStyle = drive.ink
  for (const x of [-98, 82]) ctx.fillRect(x, -198, 16, 77)
  fillRoundRect(ctx, { x: -168, y: -123, w: 336, h: 86 }, 8, shade)
  ctx.fillStyle = paint
  ctx.fillRect(-161, -118, 322, 58)
  ctx.fillStyle = trim
  ctx.fillRect(-161, -117, 322, 9)
  for (const side of [-1, 1]) {
    withState(ctx, () => {
      ctx.scale(side, 1)
      fillRoundRect(ctx, { x: 150, y: -170, w: 34, h: 26 }, 4, drive.ink)
      fillRoundRect(ctx, { x: 161, y: -100, w: 38, h: 68 }, 9, drive.shadow)
      ctx.fillStyle = paint
      ctx.fillRect(164, -96, 30, 9)
      fillRoundRect(ctx, { x: 113, y: -113, w: 43, h: 59 }, 6, drive.ink)
      ctx.fillStyle = drive.tail
      ctx.fillRect(119, -108, 31, 47)
      ctx.fillStyle = ink.paper
      ctx.fillRect(119, -104, 31, 7)
      ctx.fillRect(119, -85, 31, 5)
    })
  }
  fillRoundRect(ctx, { x: -180, y: -52, w: 360, h: 24 }, 6, drive.ink)
  ctx.fillStyle = drive.chrome
  ctx.fillRect(-107, -40, 214, 18)
  ctx.fillStyle = drive.shadow
  for (let i = -3; i <= 3; i++) ctx.fillRect(i * 23 - 6, -36, 12, 10)
  plate(env, year, -64, -80)
  withState(ctx, () => {
    ctx.translate(38, -118)
    for (let i = 0; i < 24; i++) {
      ctx.rotate(Math.PI / 12)
      ctx.fillStyle = drive.shadow
      ctx.fillRect(-7, -69, 14, 12)
    }
    for (const [r, color] of [[64, drive.shadow], [51, drive.glass], [46, drive.ink], [37, drive.chrome], [32, drive.midnight], [12, paint]] as const) {
      ctx.beginPath()
      ctx.arc(0, 0, r, 0, Math.PI * 2)
      ctx.fillStyle = color
      ctx.fill()
    }
    ctx.fillStyle = drive.chrome
    for (let i = 0; i < 5; i++) {
      ctx.rotate((Math.PI * 2) / 5)
      ctx.fillRect(-4, 15, 8, 18)
    }
  })
}

/** Local coordinates are centred on the rear axle, 400 units across. */
function vehicle(env: RenderEnv, x: number, y: number, width: number, year: number, view: RoadView) {
  const { ctx } = env
  const { paint: body, shade: dark, trim: rim, t } = view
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
    reflection.addColorStop(0, withAlpha(rim, 0.74))
    reflection.addColorStop(1, withAlpha(rim, 0))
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
    const axle = view.vehicle === 'camper' ? 121 : 142
    const tire = view.vehicle === 'rally' ? 86 : 58
    for (const side of [-1, 1]) fillRoundRect(ctx, { x: side * axle - tire / 2, y: -58, w: tire, h: 64 }, 8, drive.shadow)
    ctx.translate(0, Math.sin(t * 6) * 1.2 - 2)
    if (view.vehicle === 'camper') return camper(env, view, year)
    if (view.vehicle === 'rally') return rally(env, view, year)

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
    plate(env, year, 0, -41)
  })
}

function road(env: RenderEnv, view: RoadView, year: number, exit: number) {
  const {
    ctx,
    size: { width: w, height: h },
  } = env
  const { x, horizon: y, radius: r, t } = view
  const depth = h - y
  const half = Math.min(w * 0.67, depth * 2.55)
  const bend = Math.sin(t * 0.62 + view.bendPhase) * Math.min(r * 0.38, w * 0.08) * view.drift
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
  // The road runs to the canvas edge, but the ride stays above social captions.
  const visibleDepth = (view.roadBottom ?? h) - y
  const distance = 0.78 - 0.72 * exit
  const z = distance * (visibleDepth / depth)
  const [cx, cy] = point(z, Math.sin(t * 0.55) * 0.05 * view.drift)
  // Scale with distance all the way to the horizon so even the roof rack clears it.
  const maxWidth = visibleDepth * (view.vehicle === 'camper' ? 1 : view.vehicle === 'rally' ? 1.24 : 2.55 * 0.64)
  const carW = view.roadBottom === undefined
    ? half * 0.64 * (1 - exit * 0.89)
    : Math.min(half * 0.64, maxWidth) * (distance / 0.78)
  vehicle(env, cx, cy, carW, year, view)
}

/** Shots switch between a low panorama under the data and a full-height chase shot beside it. */
export function drawHighway(env: RenderEnv, view: RoadView, year: number, side: number, exit: number) {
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

export function driveView({ size, safe, tall }: Layout, t: number, seed: number, ride: Ride | undefined, side: number, open: number): RoadView {
  const { width: w } = size
  const roadBottom = ride ? safe.y + safe.h : undefined
  const h = roadBottom ?? size.height
  // In the split shot, pan and corner within the space left by the data.
  const drift = ride ? 1 - side * SIDE_PANEL : 1
  const sweep = Math.sin(t * 0.31 + (seed % 13))
  const horizon = lerp(h * (tall ? 0.77 : 0.815), h * (tall ? 0.65 : 0.636), open)
  const radius = lerp(h * (tall ? 0.11 : 0.126), Math.min(h * 0.254, w * 0.26), open)
  const x = w * (0.5 + side * 0.244 + sweep * 0.028 * drift)
  return { ...(ride ?? classicRide), x, horizon, radius, seed, t, roadBottom, drift }
}

/** Camera changes ease on either side of a cut; seeking never depends on the previous frame. */
export function cameraAt(t: number, start: number, end: number, shots: readonly number[], i: number) {
  const shot = shots[i]
  return t < (start + end) / 2
    ? lerp(shots[i - 1] ?? shot, shot, easeInOutCubic(progress(t, start - 0.44, start + 0.44)))
    : lerp(shot, shots[i + 1] ?? shot, easeInOutCubic(progress(t, end - 0.44, end + 0.44)))
}
