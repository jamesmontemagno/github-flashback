import { brandConfig } from '../brand/brand.config.ts'
import { drive, flashback as ink, sunsetInks } from '../brand/colors.ts'
import {
  band,
  drawAvatar,
  drawLogo,
  drawText,
  drawTextBlock,
  easeInOutCubic,
  easeOutCubic,
  fitText,
  makeLayout,
  progress,
  themes,
  withState,
  type Ctx2D,
  type ImageSource,
  type Layout,
  type Rect,
  type RenderEnv,
  type Size,
  type Theme,
} from '../render/index.ts'
import { drawTapeStripe, speedType } from '../render/sunset.ts'
import { loadTape } from './cassette.ts'
import { cameraAt, drawHighway, driveView, SIDE_PANEL } from './highway.ts'
import { classicRide, type Ride } from './ride.ts'
import { createScrubber, drawVideoHud, scrubAt } from './timeline/tape.ts'
import { LATCH_AT, VIDEO_FPS, type VideoScene } from './types.ts'

interface DriveOptions {
  size: Size
  seed: number
  year: number
  label: string
  cassette: string
  scenes: readonly VideoScene[]
  /** Only the full-year cut has a personalized ride and camera. */
  ride?: Ride
  theme?: Theme
}

export interface DriveFrame {
  env: RenderEnv
  L: Layout
  body: Rect
  /** A widescreen shot with the road on the right, rather than beneath the data. */
  side: boolean
  lt: number
  index: number
  seed: number
  ride: Ride
}

export function createDrive({ size, seed, year, label, cassette, scenes, ride, theme = themes.sunset }: DriveOptions) {
  const L = makeLayout(size)
  const { width } = size
  const { safe, s } = L
  const duration = scenes[scenes.length - 1].end
  const boundaries = scenes.slice(1).map((scene) => scene.start)
  const scrub = createScrubber(size, seed, s)
  const cutaways = scenes.map(({ id }) => id === 'busiest' || id === 'rhythm')
  const sides = scenes.map(({ id }, i) =>
    Number(L.orientation === 'landscape' && !cutaways[i] && !['totals', 'years', 'boost'].includes(id) && !id.startsWith('credits')),
  )
  const shots = scenes.map(({ id }, i) => {
    if (sides[i]) return 1
    if (i === 0) return L.tall ? (ride ? 0.45 : 0.8) : 0.31
    return ['streak', 'archetype', 'spotlight', 'outro'].includes(id) ? 0.18 : 0
  })
  const afterglow = scenes.map(({ id }) => Number(id.startsWith('copilot')))
  const left = safe.x
  const top = safe.y + s(100)
  const right = left + safe.w
  const pad = (n: number) => String(n).padStart(2, '0')

  return (ctx: Ctx2D, time: number, paint: (frame: DriveFrame) => void) =>
    withState(ctx, () => {
      const t = Math.min(duration, Math.max(0, time))
      const current = scenes.findIndex((scene) => scene.end > t)
      const index = current === -1 ? scenes.length - 1 : current
      const { start, end } = scenes[index]
      const lt = t - start
      const env = { ctx, size, dpr: 1, theme }
      const split = sides[index] === 1
      const body = { x: left, y: top, w: split ? safe.w * SIDE_PANEL : safe.w, h: safe.y + safe.h - s(12) - top }
      const frame = { env, L, lt, body, side: split, index, seed, ride: ride ?? classicRide }
      ctx.globalAlpha = 1
      if (cutaways[index]) {
        // These shots fill the frame, rather than sliding a title over the highway.
        ctx.fillStyle = drive.ink
        ctx.fillRect(0, 0, width, size.height)
        withState(ctx, () => paint(frame))
      } else {
        const side = cameraAt(t, start, end, sides, index)
        const open = cameraAt(t, start, end, shots, index)
        // Project time includes the cutaways. A seek never needs the preceding frames.
        const elapsed = Math.max(0, t - LATCH_AT)
        const travel = elapsed < 1 ? elapsed ** 2 / 2 : elapsed - 0.5
        const view = driveView(L, travel, seed, ride, side, open)
        view.violet = cameraAt(t, start, end, afterglow, index)
        const exit = easeInOutCubic(progress(t, duration - 2.9, duration - 0.08))
        drawHighway(env, view, year, side, exit)

        // Use the settled shot for layout so text never breathes with the camera.
        if (!split) {
          const settled = driveView(L, t, seed, ride, sides[index], shots[index])
          body.h = settled.horizon - settled.radius * 1.72 - top
        }
        const entry = easeOutCubic(progress(lt, index ? 0 : 1.16, index ? 0.4 : 1.8))
        const leave = index + 1 < scenes.length ? easeInOutCubic(progress(t, end - 0.23, end)) : 0
        if (entry > 0)
          withState(ctx, () => {
            ctx.globalAlpha = entry * (1 - leave)
            ctx.translate((1 - entry - leave) * s(56), 0)
            paint(frame)
          })
      }
      const cut = scrubAt(t, boundaries)
      if (cut) scrub(ctx, theme, cut, t)
      const mark = drawLogo(env, left, safe.y, s(36))
      const siteX = mark.clear.x + mark.clear.w + s(4)
      drawText(env, brandConfig.siteLabel, siteX, safe.y + s(29),
        { size: s(32), weight: 730, color: ink.paper }, { maxWidth: right - siteX - s(285), minSize: s(18) })
      drawText(
        env,
        index ? label : 'DRIVE BACK',
        left,
        safe.y + s(73),
        { size: s(23), weight: 620, family: 'mono', color: ink.cream },
        { maxWidth: safe.w - s(370), minSize: s(16) },
      )
      drawText(env, `TRACK ${pad(index + 1)} / ${pad(scenes.length)}`, right, safe.y + s(27), {
        size: s(25),
        weight: 700,
        family: 'mono',
        align: 'right',
        color: ink.gold,
      })
      drawVideoHud(ctx, theme, L, t, duration, VIDEO_FPS)
      const stripe = s(8)
      ctx.fillStyle = drive.grape
      ctx.fillRect(0, 0, width, stripe)
      const g = ctx.createLinearGradient(0, 0, width, 0)
      sunsetInks.slice(0, 5).forEach((color, i) => g.addColorStop(i / 4, color))
      ctx.fillStyle = g
      ctx.fillRect(0, 0, (width * t) / duration, stripe)
      loadTape(env, year, cassette, t)
    })
}

export function enter(frame: DriveFrame, at: number, paint: (p: number) => void, duration = 0.53) {
  const p = easeOutCubic(progress(frame.lt, at, at + duration))
  if (p <= 0) return
  const { ctx } = frame.env
  withState(ctx, () => {
    ctx.globalAlpha *= p
    ctx.translate(0, (1 - p) * 30)
    paint(p)
  })
}

export function trackTitle(frame: DriveFrame, title: string, color: string = ink.gold): Rect {
  const { env, body: b } = frame
  const height = Math.min(100, b.h * 0.165)
  const cy = b.y + height * 0.35
  drawTapeStripe(env.ctx, { x: b.x + 5, y: cy - 14, w: 67, h: 28 }, sunsetInks.slice(0, 4))
  drawText(env, title, b.x + 98, cy, { size: Math.min(56, height * 0.64), color, weight: 800, baseline: 'middle' }, { maxWidth: b.w - 98 })
  return { ...b, y: b.y + height, h: b.h - height }
}

export function titleShot(
  frame: DriveFrame,
  data: { year: number; title: string; avatar: ImageSource | null; name: string; sub: string; repo?: boolean },
) {
  const { body: b, env, side } = frame
  const radius = Math.min(b.h * 0.09, 54)
  const center = b.y + radius + (side ? b.h * 0.12 : 0)
  const name = fitText(env, data.name, { size: Math.min(radius * 1.2, 53), weight: 680 }, { maxWidth: b.w - radius * 2 - 24, minSize: 16 })
  const left = b.x + (side ? 0 : (b.w - name.width - radius * 2 - 22) / 2)
  drawAvatar(env, data.avatar, left + radius, center, radius, { ringColor: ink.cyan, monogram: data.name.replace(/^@/, '') })
  drawText(env, name.text, left + radius * 2 + 22, center, { size: name.size, weight: 680, color: ink.cream, baseline: 'middle' })
  const title = band(b, side ? 0.29 : 0.21, side ? 0.34 : 0.41)
  const align = side ? 'left' : 'center'
  if (data.repo) {
    drawTextBlock(
      env,
      data.title,
      title,
      { size: Math.min(148, title.h * 0.88), weight: 850, color: ink.paper, align },
      { minSize: 18, maxLines: 4, lineHeight: 1.1, valign: 'middle' },
    )
  } else {
    speedType(env, String(data.year), title, Math.min(title.h * 1.24, 323), ink.paper, !side)
  }
  const sub = band(b, 0.64, side ? 0.18 : 0.22)
  enter(frame, 1.37, () =>
    speedType(env, data.repo ? `${data.year} Flashback` : data.title, sub, Math.min(sub.h * 1.04, 152), ink.gold, !side),
  )
  if (data.sub)
    enter(frame, 1.56, () =>
      drawText(
        env,
        data.sub,
        b.x + (side ? 0 : b.w / 2),
        sub.y + sub.h + 28,
        { size: side ? 36 : 28, weight: 600, color: ink.cream, baseline: 'middle', align },
        { maxWidth: b.w },
      ),
    )
}

export { band }

export function line(
  { env }: DriveFrame,
  text: string,
  rect: Rect,
  size: number,
  color: string = ink.cream,
  weight = 620,
  align: 'left' | 'center' = 'left',
) {
  drawText(
    env,
    text,
    rect.x + (align === 'center' ? rect.w / 2 : 0),
    rect.y + rect.h * 0.5,
    { size: Math.min(size, rect.h), color, weight, baseline: 'middle', align },
    { maxWidth: rect.w, minSize: 19 },
  )
}

export interface Dial {
  value: string
  label: string
  detail?: string
}

/** Odometer-style readouts. Every gauge is labelled; no value depends on its colour. */
export function dials(frame: DriveFrame, items: Dial[], rect: Rect, cols: number, start: number, interval = 0.23) {
  if (!items.length) return
  const cells = frame.L.grid(cols, Math.ceil(items.length / cols), 14, rect)
  items.forEach(({ value, label, detail }, i) => {
    const cell = cells[i]
    const color = sunsetInks[(i + 1) % sunsetInks.length]
    const slot = { ...cell, x: cell.x + 17, w: cell.w - 22 }
    enter(frame, start + i * interval, (p) => {
      const { ctx } = frame.env
      ctx.fillStyle = color
      ctx.fillRect(cell.x, cell.y + 5, 5, (cell.h - 10) * p)
      line(frame, value, band(slot, 0, detail ? 0.42 : 0.54), Math.min(87, cell.h * (detail ? 0.36 : 0.51)), color, 820)
      line(frame, label, band(slot, detail ? 0.44 : 0.57, 0.3), Math.min(35, cell.h * 0.265), ink.paper, 650)
      if (detail) line(frame, detail, band(slot, 0.74, 0.24), 26, drive.haze, 500)
    })
  })
}
