import { drive, flashback as ink } from '../brand/colors.ts'
import {
  band,
  drawGlow,
  drawHeatmap,
  drawText,
  fillRoundRect,
  insetRect,
  progress,
  strokeRoundRect,
  withAlpha,
  withState,
  type Ctx2D,
  type Rect,
} from '../render/index.ts'
import { drawSky } from '../render/sunset.ts'
import type { CalendarStats } from '../stats/types.ts'
import { tapeReel } from './cassette.ts'
import type { DriveFrame } from './drive.ts'

/** The foreground building has one window per reported day, including the unlit ones. */
export function drawContributionCity({ env, body, lt, seed, ride }: DriveFrame, cal: CalendarStats, weeks: number) {
  const { ctx, size: { width, height }, theme } = env
  const windows = band(body, 0.57, 0.265)
  const roof = windows.y - 34
  const radius = Math.min(width * 0.16, body.h * 0.29)
  drawSky(ctx, width, { x: width * 0.81, horizon: roof, radius, seed, t: lt, urban: true, light: ride.light })
  const shade = ctx.createLinearGradient(0, 0, width, 0)
  shade.addColorStop(0, withAlpha(drive.ink, 0.92))
  shade.addColorStop(0.54, withAlpha(drive.ink, 0.72))
  shade.addColorStop(0.68, withAlpha(drive.ink, 0))
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, width, roof)

  // Rooftop aerials, neon cornice, and a recessed entrance below the marquee.
  for (const x of [width * 0.12, width * 0.6]) {
    ctx.fillStyle = drive.shadow
    ctx.fillRect(x - 63, roof - 28, 126, 29)
    ctx.fillRect(x - 41, roof - 43, 82, 17)
    ctx.fillRect(x - 3, roof - 94, 6, 56)
    ctx.fillStyle = ride.trim
    ctx.fillRect(x - 5, roof - 98, 10, 8)
    ctx.fillRect(x - 55, roof - 21, 110, 4)
  }
  ctx.fillStyle = drive.shadow
  ctx.fillRect(0, roof, width, height - roof)
  ctx.fillStyle = drive.grape
  ctx.fillRect(0, roof, width, 16)
  ctx.fillStyle = ride.paint
  ctx.fillRect(0, roof, width, 5)
  const lintel = body.y + body.h + 24
  ctx.fillStyle = drive.midnight
  ctx.fillRect(0, lintel, width, height - lintel)
  for (let x = (width / 2) % 126; x < width; x += 126) {
    ctx.fillStyle = drive.shadow
    ctx.fillRect(x - 11, lintel, 22, height - lintel)
    ctx.fillStyle = drive.glass
    ctx.fillRect(x - 11, lintel, 4, height - lintel)
  }
  ctx.fillStyle = ride.trim
  ctx.fillRect(0, lintel, width, 6)
  for (const x of [body.x / 2, width - body.x / 2]) {
    ctx.fillStyle = drive.grape
    ctx.fillRect(x - 12, roof, 24, height - roof)
    ctx.fillStyle = ride.paint
    ctx.fillRect(x - 3, roof, 6, height - roof)
  }

  // Stretch the panes, not the calendar: week columns and gaps still come from the dates.
  if (!cal.days.length) return
  const stretch = Math.max(1, (windows.h * weeks) / (7 * windows.w))
  const day = cal.busiestDay
  const highlight = day?.count ? { date: day.date, color: ink.cyan, progress: progress(lt, 1.6, 2) } : undefined
  const grid = withState(ctx, () => {
    ctx.translate(0, windows.y)
    ctx.scale(1, stretch)
    return drawHeatmap(env, cal.days, { ...windows, y: 0, h: windows.h / stretch }, {
      gap: 0.34,
      radius: 0, // Subpixel corner arcs on stretched windows can rasterize differently after a seek.
      progress: progress(lt, 0.3, 1.6),
      highlight,
    })
  })
  const target = highlight && grid.rectOfDate(highlight.date)
  if (target && highlight && highlight.progress > 0) {
    const x = target.x + target.w / 2
    ctx.fillStyle = withAlpha(highlight.color, highlight.progress)
    ctx.beginPath()
    ctx.moveTo(x - 12, windows.y - 18)
    ctx.lineTo(x + 12, windows.y - 18)
    ctx.lineTo(x, windows.y - 2)
    ctx.fill()
  }
  const cy = body.y + body.h * 0.885
  const mid = width / 2
  const label = { size: 27, color: ink.cream, weight: 600, baseline: 'middle' as const }
  drawText(env, 'Less', mid - 85, cy, { ...label, align: 'right' })
  theme.heat.forEach((color, i) => {
    ctx.fillStyle = color
    ctx.fillRect(mid + (i - 2) * 29 - 11, cy - 11, 22, 22)
  })
  drawText(env, 'More', mid + 85, cy, label)
}

function knob(ctx: Ctx2D, x: number, color: string) {
  withState(ctx, () => {
    ctx.translate(x, 0)
    withState(ctx, () => {
      ctx.rotate(-Math.PI * 0.75)
      ctx.fillStyle = drive.chrome
      for (let i = 0; i <= 12; i++) {
        ctx.fillRect(-2, -65, 4, i % 3 ? 4 : 8)
        ctx.rotate(Math.PI / 8)
      }
    })
    for (const [r, fill] of [[56, drive.shadow], [49, color], [44, drive.chrome], [39, drive.asphalt]] as const) {
      ctx.fillStyle = fill
      ctx.beginPath()
      ctx.arc(0, 0, r, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.rotate(Math.sign(x) * 0.75)
    ctx.fillStyle = ink.paper
    ctx.fillRect(-3, -38, 6, 23)
  })
}

/** Close-up of the loaded tape. Return the glass area for the actual LED levels and their axis. */
export function drawMixtapeDeck({ env, body, ride, lt }: DriveFrame, hourly: boolean): Rect {
  const { ctx, size: { width, height } } = env
  const box = { ...band(body, 0.39, 0.49), x: body.x - 34, w: body.w + 68 }
  const controls = Math.min(175, box.h * 0.37)
  const screen = insetRect(box, { left: 19, right: 19, top: 20, bottom: controls })
  for (const x of [0, width]) drawGlow(env, x, box.y + box.h / 2, box.h, ride.trim, 0.25)
  const dash = body.y + body.h + 22
  ctx.fillStyle = drive.shadow
  ctx.fillRect(0, dash, width, height - dash)
  ctx.fillStyle = withAlpha(ride.trim, 0.5)
  ctx.fillRect(0, dash, width, 4)
  ctx.fillStyle = drive.asphalt
  for (let y = dash + 26; y < height; y += 38) ctx.fillRect(0, y, width, 16)
  const bevel = ctx.createLinearGradient(0, box.y, 0, box.y + box.h)
  bevel.addColorStop(0, drive.glass)
  bevel.addColorStop(0.12, drive.asphalt)
  bevel.addColorStop(0.62, drive.midnight)
  bevel.addColorStop(1, drive.asphalt)
  fillRoundRect(ctx, { ...box, y: box.y + 15 }, 32, drive.shadow)
  fillRoundRect(ctx, box, 32, bevel)
  strokeRoundRect(ctx, box, 32, drive.chrome, 4)
  const glass = ctx.createLinearGradient(0, screen.y, 0, screen.y + screen.h)
  glass.addColorStop(0, drive.midnight)
  glass.addColorStop(0.65, drive.shadow)
  fillRoundRect(ctx, screen, 18, glass)
  strokeRoundRect(ctx, screen, 18, ride.trim, 4)

  withState(ctx, () => {
    const scale = controls / 150
    ctx.translate(width / 2, box.y + box.h - controls / 2)
    ctx.scale(scale, scale)
    const offset = box.w / scale / 2 - 90
    for (const side of [-1, 1]) {
      knob(ctx, side * offset, ride.trim)
      ctx.fillStyle = drive.shadow
      for (let y = -35; y <= 35; y += 14) ctx.fillRect(side * 250, y - 4, side * (offset - 320), 8)
    }
    fillRoundRect(ctx, { x: -230, y: -52, w: 460, h: 104 }, 11, ride.paint)
    ctx.fillStyle = ride.trim
    ctx.fillRect(-230, 14, 460, 13)
    fillRoundRect(ctx, { x: -192, y: -45, w: 384, h: 90 }, 45, drive.shadow)
    for (const side of [-1, 1]) tapeReel(ctx, side * 145, 0, lt * 0.34)
    drawText(env, hourly ? 'COMMITS' : 'CONTRIBUTIONS', 0, 0, {
      size: 24, weight: 750, family: 'mono', align: 'center', baseline: 'middle', color: ink.cream,
    }, { maxWidth: 198 })
  })
  return insetRect(screen, { top: 24, left: 22, right: 22, bottom: 12 })
}
