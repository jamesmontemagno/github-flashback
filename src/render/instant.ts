import { drive, flashback as ink, green } from '../brand/colors.ts'
import { mulberry32 } from '../util/rng.ts'
import { mixColors, withAlpha } from './color.ts'
import { withState, type DrawEnv } from './env.ts'
import { SANS } from './fonts.ts'
import type { Rect } from './layout.ts'
import { drawText } from './text.ts'
import type { Ctx2D } from './types.ts'

export const forest = mixColors(ink.night, green[6], 0.54)
const teal = mixColors(ink.deepCyan, green[6], 0.42)
const marker = `"Segoe Print", "Bradley Hand", "Chalkboard SE", ${SANS}`

/** A pen caption, with the underline fitted to the actual name rather than the whole margin. */
export function signPrint(env: DrawEnv, label: string, area: Rect, size: number, color: string = ink.ink) {
  const { ctx } = env
  withState(ctx, () => {
    const x = area.x + size * 0.07
    const y = area.y + area.h * 0.64
    const slope = Math.min(0.032, area.h * 0.12 / area.w)
    ctx.transform(1, -slope, -0.065, 1, y * 0.065, x * slope)
    const result = drawText(env, label, x, y, { size, weight: 700, family: marker, color }, { maxWidth: area.w - size * 0.2, minSize: size * 0.4 })
    const w = result.width
    ctx.beginPath()
    ctx.moveTo(x + w * 0.1, y + result.size * 0.32)
    ctx.quadraticCurveTo(x + w * 0.46, y + result.size * 0.19, x + w * 0.98, y + result.size * 0.3)
    ctx.lineWidth = Math.max(1, result.size * 0.058)
    ctx.lineCap = 'round'
    ctx.strokeStyle = color
    ctx.stroke()
  })
}

type Point = [number, number]

/** A seeded alpine exposure. The middle ridgeline passes through one point per week of real activity. */
export function drawMountainPhoto(ctx: Ctx2D, rect: Rect, activity: readonly number[]) {
  const rng = mulberry32(207)
  const w = 982, h = 835
  const aspect = rect.w / rect.h
  const stretch = aspect * h / w
  const sky = (top: number, bottom: number, stops: [number, string][]) => {
    const g = ctx.createLinearGradient(0, top, 0, bottom)
    for (const [at, color] of stops) g.addColorStop(at, color)
    return g
  }
  const wash = (x: number, y: number, r: number, color: string, opacity: number) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, withAlpha(color, opacity))
    g.addColorStop(0.5, withAlpha(color, opacity * 0.35))
    g.addColorStop(1, withAlpha(color, 0))
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  function ridge(points: Point[], color: CanvasGradient, roughness: number): Point[] {
    const line = [points[0]]
    function segment([x, y]: Point, [endX, endY]: Point, depth: number) {
      if (endX - x < 2) {
        line.push([endX, endY])
        return
      }
      const mid: Point = [(x + endX) / 2, (y + endY) / 2 + (rng() - 0.5) * depth]
      segment([x, y], mid, depth * 0.59)
      segment(mid, [endX, endY], depth * 0.59)
    }
    for (let i = 1; i < points.length; i++) segment(points[i - 1], points[i], roughness)
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(0, h)
    for (const [x, y] of line) ctx.lineTo(x, y)
    ctx.lineTo(w, h)
    ctx.fill()
    return line
  }
  function pine(x: number, y: number, height: number) {
    const unit = height / 100
    ctx.beginPath()
    ctx.rect(x - unit * 0.5, y - height, unit, height)
    for (let j = 0; j < 13; j++) {
      const top = y - height + unit * (j * 6.6 + rng() * 3)
      const half = unit * (1.4 + j * 1.4) / stretch
      ctx.moveTo(x, top - 2 * unit)
      ctx.lineTo(x + half * (0.55 + rng() * 0.7), top + 12 * unit)
      ctx.lineTo(x, top + 8 * unit)
      ctx.lineTo(x - half * (0.55 + rng() * 0.7), top + 13 * unit)
      ctx.closePath()
    }
    ctx.fill()
  }

  withState(ctx, () => {
    ctx.translate(rect.x, rect.y)
    ctx.scale(rect.w / w, rect.h / h)
    ctx.beginPath()
    ctx.rect(0, 0, w, h)
    ctx.clip()
    ctx.fillStyle = sky(0, 576, [
      [0, mixColors(teal, green[6], 0.55)], [0.36, mixColors(teal, ink.deepCyan, 0.13)],
      [0.6, mixColors(teal, ink.deepCyan, 0.28)], [0.742, mixColors(ink.deepCyan, ink.paper, 0.59)],
      [0.828, mixColors(ink.cream, ink.coral, 0.45)], [1, ink.coral],
    ])
    ctx.fillRect(0, 0, w, h)
    wash(472, 497, 283, ink.gold, 0.36)
    wash(947, 390, 345, ink.orange, 0.25)
    for (let i = 0; i < 140; i++) {
      const x = rng() * w, y = 308 + rng() * 180, width = 25 + rng() * 220
      const g = ctx.createLinearGradient(x - width / 2, 0, x + width / 2, 0)
      g.addColorStop(0, withAlpha(ink.cream, 0))
      g.addColorStop(0.5, withAlpha(ink.cream, rng() * 0.15))
      g.addColorStop(1, withAlpha(ink.cream, 0))
      ctx.fillStyle = g
      ctx.fillRect(x - width / 2, y, width, 1 + rng() * 10)
    }
    ctx.fillStyle = withAlpha(ink.paper, 0.94)
    ctx.beginPath()
    ctx.ellipse(472, 497, 66 / stretch, 66, 0, 0, Math.PI * 2)
    ctx.fill()
    wash(472, 497, 181, ink.paper, 0.44)
    ridge([[0,411],[120,427],[200,391],[314,450],[440,525],[504,512],[700,457],[810,472],[910,401],[982,386]],
      sky(400, 596, [[0, mixColors(drive.mauve, ink.sepia, 0.6)], [1, mixColors(drive.peach, ink.cream, 0.38)]]), 38)
    ridge([[0,481],[100,454],[275,498],[385,512],[465,536],[596,506],[762,486],[865,454],[982,408]],
      sky(430, 620, [[0, mixColors(ink.deepCyan, ink.inkMuted, 0.5)], [1, drive.peach]]), 34)
    const peak = Math.max(0, ...activity)
    if (peak && activity.length > 1) {
      ridge(activity.map((value, i) => [i * w / (activity.length - 1), 592 - 208 * value / peak]),
        sky(385, 626, [[0, mixColors(teal, ink.inkMuted, 0.18)], [0.5, mixColors(ink.deepCyan, ink.inkMuted, 0.55)], [1, mixColors(ink.sepia, ink.cream, 0.42)]]), 14)
    }
    wash(472, 497, 303, drive.peach, 0.39)
    const near = ridge([[0,492],[80,508],[200,550],[330,576],[500,611],[680,552],[780,520],[900,554],[982,501]],
      sky(506, 644, [[0, teal], [0.5, mixColors(ink.deepCyan, ink.inkMuted, 0.57)], [1, mixColors(ink.inkMuted, ink.sepia, 0.8)]]), 28)
    ctx.fillStyle = mixColors(teal, ink.inkMuted, 0.28)
    for (let i = 0; i < near.length; i += 3) pine(near[i][0], near[i][1] + 2, rng() * 17 + 4)
    const front = ridge([[0,541],[70,570],[162,624],[326,644],[482,670],[684,631],[815,625],[946,571],[982,571]],
      sky(550, 715, [[0, green[6]], [1, forest]]), 21)
    ctx.fillStyle = forest
    for (let i = 0; i < front.length; i += 2) {
      const [x, y] = front[i]
      pine(x, y + 5, rng() ** 2 * (25 + 88 * Math.abs(2 * x / w - 1)) + 11)
    }
    for (const [x, y, height] of [[14,608,233],[59,600,154],[91,614,129],[916,625,166],[957,585,235],[976,604,136]]) pine(x, y, height)
    wash(-51, 580, 182, ink.orange, 0.48)
    wash(1041, 60, 204, ink.coral, 0.55)
    ctx.fillStyle = sky(140, 410, [[0, withAlpha(green[6], 0)], [0.55, withAlpha(green[6], 0.23)], [0.74, withAlpha(green[6], 0.24)], [1, withAlpha(green[6], 0)]])
    ctx.fillRect(0, 140, w, 270)
  })
}
