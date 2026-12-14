import { drive, flashback as ink, sunsetInks } from '../brand/colors.ts'
import { withAlpha } from '../render/color.ts'
import { withState } from '../render/env.ts'
import { easeInOutCubic, easeOutCubic, progress } from '../render/motion.ts'
import { fillRoundRect, strokeRoundRect } from '../render/shapes.ts'
import { drawTapeStripe } from '../render/sunset.ts'
import { drawText } from '../render/text.ts'
import type { Ctx2D, RenderEnv } from '../render/types.ts'
import { LATCH_AT } from './types.ts'

export function tapeReel(ctx: Ctx2D, x: number, y: number, t: number) {
  withState(ctx, () => {
    ctx.translate(x, y)
    ctx.rotate(-t * 4.2)
    ctx.fillStyle = ink.cream
    ctx.beginPath()
    ctx.arc(0, 0, 36, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = drive.shadow
    ctx.beginPath()
    ctx.arc(0, 0, 22, 0, Math.PI * 2)
    ctx.fill()
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = ink.cream
      ctx.fillRect(-4, -24, 8, 9)
      ctx.rotate(Math.PI / 3)
    }
    ctx.fillStyle = drive.ink
    ctx.fillRect(-3, -32, 6, 6)
  })
}

function cassette(env: RenderEnv, year: number, label: string, t: number) {
  const { ctx } = env
  const box = { x: -230, y: -146, w: 460, h: 292 }
  fillRoundRect(ctx, { ...box, y: -134 }, 18, drive.shadow)
  fillRoundRect(ctx, box, 18, drive.asphalt)
  strokeRoundRect(ctx, box, 18, drive.chrome, 3)
  const inset = { x: -203, y: -121, w: 406, h: 202 }
  fillRoundRect(ctx, inset, 10, ink.cream)
  ctx.fillStyle = ink.orange
  ctx.fillRect(-203, -54, 406, 84)
  ctx.fillStyle = ink.pink
  ctx.fillRect(-203, 9, 406, 21)
  drawTapeStripe(ctx, { x: -20, y: -121, w: 174, h: 67 }, sunsetInks.slice(0, 5))
  drawText(env, String(year), -188, -86, { size: 60, weight: 900, color: drive.ink, baseline: 'middle' })
  drawText(env, 'A', 182, -86, { size: 30, weight: 900, color: drive.ink, align: 'right', baseline: 'middle' })
  drawText(env, label, -184, 55, { size: 22, family: 'mono', color: drive.ink, weight: 850, baseline: 'middle' }, { maxWidth: 368 })
  fillRoundRect(ctx, { x: -150, y: -64, w: 300, h: 103 }, 52, drive.ink)
  fillRoundRect(ctx, { x: -48, y: -38, w: 96, h: 52 }, 4, drive.glass)
  for (let i = -4; i <= 4; i++) {
    ctx.fillStyle = i === 0 ? ink.yellow : ink.cream
    ctx.fillRect(i * 9 - 1, i === 0 ? -25 : -20, 3, i === 0 ? 24 : 13)
  }
  for (const side of [-1, 1]) {
    tapeReel(ctx, side * 98, -12, t)
    for (const y of [-128, 128]) {
      ctx.fillStyle = drive.chrome
      ctx.beginPath()
      ctx.arc(214 * side, y, 4, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.fillStyle = drive.shadow
  ctx.beginPath()
  ctx.moveTo(-145, 145)
  ctx.lineTo(-124, 94)
  ctx.lineTo(124, 94)
  ctx.lineTo(145, 145)
  ctx.fill()
  ctx.fillStyle = drive.chrome
  for (const x of [-97, -61, 61, 97]) {
    ctx.beginPath()
    ctx.arc(x, 121, 8, 0, Math.PI * 2)
    ctx.fill()
  }
}

/** The tape tilts into a dashboard slot, vanishes behind its lip, and the camera clears the dash. */
export function loadTape(env: RenderEnv, year: number, label: string, t: number) {
  if (t >= 1.68) return
  const {
    ctx,
    size: { width, height },
  } = env
  const u = Math.min(width, height) / 1080
  const push = easeInOutCubic(progress(t, 0.47, LATCH_AT))
  const pull = easeOutCubic(progress(t, LATCH_AT + 0.1, 1.68))
  const arrive = easeOutCubic(progress(t, 0, 0.47))
  withState(ctx, () => {
    ctx.fillStyle = withAlpha(drive.shadow, 0.46 * (1 - pull))
    ctx.fillRect(0, 0, width, height)
    ctx.translate(width / 2, height * (0.64 + pull * 0.57))
    ctx.scale(u, u)
    const deck = { x: -446, y: -39, w: 892, h: 204 }
    fillRoundRect(ctx, deck, 24, drive.asphalt)
    strokeRoundRect(ctx, deck, 24, drive.chrome, 4)
    fillRoundRect(ctx, { x: -390, y: -18, w: 780, h: 52 }, 9, drive.shadow)
    withState(ctx, () => {
      ctx.beginPath()
      ctx.rect(-620, -880, 1240, 905)
      ctx.clip()
      ctx.translate((1 - arrive) * -100, -242 - (1 - arrive) * 50 + push * 420)
      ctx.rotate(-0.15 * (1 - arrive))
      ctx.scale(1.54 - push * 0.15, 1.54 - push * 0.64)
      cassette(env, year, label, t)
    })
    const locked = t >= LATCH_AT
    fillRoundRect(ctx, { x: -390, y: 56, w: 780, h: 77 }, 7, drive.shadow)
    drawText(env, locked ? 'PLAY' : 'TAPE', 0, 96, {
      size: 38,
      family: 'mono',
      color: locked ? ink.cyan : ink.gold,
      align: 'center',
      baseline: 'middle',
      weight: 750,
    })
    for (let i = -11; i <= 11; i++) {
      if (Math.abs(i) < 4) continue
      const bar = 10 + (1 + Math.sin(t * 10 + i * 1.5)) * 18
      ctx.fillStyle = sunsetInks[Math.abs(i) % 6]
      ctx.fillRect(i * 31 - 10, 95 - bar / 2, 20, bar)
    }
  })
}
