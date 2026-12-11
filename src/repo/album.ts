import { brandConfig } from '../brand/brand.config.ts'
import { drive, flashback as ink, gray, green } from '../brand/colors.ts'
import { drawGrain, drawPolaroidFrame } from '../render/flashback.ts'
import { drawMountainPhoto, forest, signPrint } from '../render/instant.ts'
import {
  band, createSurface, drawGlow, drawLogo, drawText, easeInOutCubic, easeOutBack, easeOutCubic,
  fillRoundRect, insetRect, makeLayout, progress, strokeRoundRect, themes, withAlpha, withState,
  type AnyCanvas, type Ctx2D, type Rect, type RenderEnv, type Size, type VideoAspectId,
} from '../render/index.ts'
import { drawTapeStripe } from '../render/sunset.ts'
import { LATCH_AT, type VideoScene } from '../video/types.ts'

const strip = [ink.coral, ink.gold, ink.mint, ink.cyan, ink.lilac]
const tau = Math.PI * 2

export interface AlbumFrame {
  env: RenderEnv
  body: Rect
  aspect: VideoAspectId
  index: number
  lt: number
  /** Cover or inset shot, with its ink caption outside the exposure. */
  print: (paper: Rect, angle: number, caption: string, paint: (photo: Rect, p: number) => void, delay?: number) => void
}

export function line(env: RenderEnv, text: string, area: Rect, size: number, color: string = ink.paper, weight = 720) {
  drawText(env, text, area.x + area.w / 2, area.y + area.h / 2, {
    size: Math.min(size, area.h), align: 'center', baseline: 'middle', color, weight,
  }, { maxWidth: area.w, minSize: 16 })
}

export function tilt(ctx: Ctx2D, b: Rect, angle: number, scale = 1) {
  const x = b.x + b.w / 2, y = b.y + b.h / 2
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.scale(scale, scale)
  ctx.translate(-x, -y)
}

/** A short torn edge on a piece of translucent mounting tape. */
function mount(ctx: Ctx2D, x: number, y: number, w: number, angle: number, color: string) {
  withState(ctx, () => {
    ctx.translate(x, y)
    ctx.rotate(angle)
    ctx.fillStyle = withAlpha(color, 0.79)
    ctx.beginPath()
    for (const side of [-1, 1]) {
      for (let i = -6; i <= 6; i++) ctx.lineTo(side * w * (i % 2 ? 0.48 : 0.5), (side * i * w) / 49)
    }
    ctx.fill()
    ctx.fillStyle = withAlpha(ink.paper, 0.21)
    for (let i = -3; i <= 3; i++) ctx.fillRect(-w * 0.47, i * w * 0.029, w * 0.94, 1.5)
  })
}

/** The shutter closes on the opening click. The print comes out of the front slot as the camera lifts away. */
function camera(env: RenderEnv, body: Rect, t: number, year: number) {
  const { ctx } = env
  const leave = easeInOutCubic(progress(t, LATCH_AT + 0.13, LATCH_AT + 0.75))
  const focus = easeOutBack(progress(t, 0, 0.78), 1.2)
  const k = Math.min(body.w / 940, body.h / 680) * (0.88 + 0.12 * focus)
  const snap = Math.sin(Math.PI * progress(t, LATCH_AT - 0.06, LATCH_AT + 0.14))
  withState(ctx, () => {
    ctx.translate(body.x + body.w / 2, body.y + body.h * (0.48 - 1.5 * leave) + snap * 10)
    ctx.rotate(-0.1 + focus * 0.1)
    ctx.scale(k, k)
    const housing = { x: -362, y: -231, w: 724, h: 475 }
    fillRoundRect(ctx, { ...housing, y: -209 }, 42, ink.ink)
    fillRoundRect(ctx, housing, 42, ink.cream)
    fillRoundRect(ctx, { x: -351, y: -223, w: 702, h: 339 }, 36, ink.paper)
    fillRoundRect(ctx, { x: -347, y: 90, w: 694, h: 143 }, 24, ink.base)
    fillRoundRect(ctx, { x: -289, y: 145, w: 578, h: 43 }, 10, ink.inkMuted)
    fillRoundRect(ctx, { x: -288, y: 152, w: 576, h: 37 }, 9, drive.shadow)
    const feed = easeOutCubic(progress(t, LATCH_AT + 0.06, LATCH_AT + 0.48))
    if (feed > 0) {
      ctx.fillStyle = ink.paper
      ctx.fillRect(-252, 170, 504, 256 * feed)
      ctx.fillStyle = ink.cream
      ctx.fillRect(-240, 170, 480, 212 * feed)
    }
    strip.forEach((color, i) => {
      ctx.fillStyle = color
      ctx.fillRect(-68 + i * 27, -231, 27, 321)
    })
    fillRoundRect(ctx, { x: -317, y: -185, w: 133, h: 87 }, 12, ink.ink)
    fillRoundRect(ctx, { x: -308, y: -177, w: 115, h: 71 }, 6, gray[3])
    ctx.fillStyle = ink.paper
    for (let i = 0; i < 12; i++) ctx.fillRect(-304 + i * 9, -175, 5, 67)
    ctx.fillStyle = withAlpha(ink.gold, 0.76 * snap)
    ctx.fillRect(-307, -176, 112, 69)
    fillRoundRect(ctx, { x: 186, y: -187, w: 131, h: 91 }, 17, ink.ink)
    fillRoundRect(ctx, { x: 200, y: -173, w: 103, h: 63 }, 9, ink.deepCyan)
    strokeRoundRect(ctx, { x: 213, y: -165, w: 77, h: 47 }, 6, ink.mint, 2)
    drawLogo(env, 202, -47, 46, { color: 'black' })
    drawText(env, String(year), 201, 48, { family: 'mono', size: 32, weight: 760, color: ink.ink })
    function disc(x: number, y: number, r: number, color: string) {
      ctx.beginPath()
      ctx.arc(x, y, r, 0, tau)
      ctx.fillStyle = color
      ctx.fill()
    }
    disc(-243, 0, 49, ink.inkMuted)
    disc(-243, -6 + snap * 6, 44, ink.deepOrange)
    disc(-243, -12 + snap * 6, 39, ink.orange)
    disc(0, -54, 163, ink.ink)
    disc(0, -54, 154, gray[5])
    ctx.translate(0, -54)
    ctx.rotate(0.86 * focus)
    for (let j = 0; j < 72; j++) {
      ctx.fillStyle = j % 6 ? gray[4] : ink.cream
      ctx.fillRect(-1.35, 134, 2.7, j % 6 ? 8 : 16)
      ctx.rotate(tau / 72)
    }
    disc(0, 0, 124, ink.ink)
    disc(0, 0, 109, ink.deepCyan)
    disc(0, 0, 103, green[6])
    disc(0, 0, 83, forest)
    disc(0, 0, 68 - snap * 54, drive.shadow)
    disc(-51, -25, 22, withAlpha(ink.paper, 0.62))
    disc(-16, -16, 9, withAlpha(ink.paper, 0.54))
    disc(48, 64, 14, withAlpha(ink.mint, 0.32))
  })
}

export function createAlbum(size: Size, aspect: VideoAspectId, year: number, imprint: string, scenes: VideoScene[], activity: number[]) {
  const { safe, full } = makeLayout(size)
  const body = insetRect(safe, { top: 84, bottom: 10, left: 10, right: 10 })
  const duration = scenes[scenes.length - 1].end
  let exposure: AnyCanvas | undefined

  // Keep the fine branches and grain off the per-frame path. The same exposure is cropped into every print.
  function preload() {
    const image = createSurface(1920, 1540, { opaque: true, willReadFrequently: true })
    const bounds = { x: 0, y: 0, w: image.width, h: image.height }
    drawMountainPhoto(image.ctx, bounds, activity)
    drawGrain({ ctx: image.ctx, theme: themes.polaroid }, bounds, { seed: year, alpha: 0.11 })
    exposure = image.canvas
  }

  function render(ctx: Ctx2D, time: number, paint: (frame: AlbumFrame) => void) {
    const env = { ctx, size, dpr: 1, theme: themes.polaroid }
    const t = Math.max(0, Math.min(duration, time))
    const found = scenes.findIndex((scene) => t < scene.end)
    const current = found < 0 ? scenes.length - 1 : found
    function expose(photo: Rect, zoom: number, pan: number) {
      if (!exposure) return drawMountainPhoto(ctx, photo, activity)
      const w = exposure.width, h = exposure.height
      const k = Math.max(photo.w / w, photo.h / h) * zoom
      const dx = (photo.w - w * k) * (0.5 + pan)
      const dy = (photo.h - h * k) * 0.68
      ctx.drawImage(exposure, photo.x + dx, photo.y + dy, w * k, h * k)
    }
    function page(index: number) {
      const { start, end } = scenes[index]
      const lt = t - start
      const out = index === scenes.length - 1 ? 0 : easeInOutCubic(progress(t, end - 0.16, end + 0.38))
      const arrive = index ? easeOutCubic(progress(lt, 0, 0.55)) : easeOutCubic(progress(lt, LATCH_AT + 0.29, 2.08))
      if (!arrive) return
      withState(ctx, () => {
        ctx.translate(-full.w * out, full.h * out * 0.18)
        if (index) ctx.translate(full.w * (1 - arrive), full.h * (1 - arrive) * 0.14)
        else ctx.translate(0, (1 - arrive) * body.h * 0.245)
        tilt(ctx, body, 0.11 * (1 - arrive - out), index ? 1 : 0.39 + 0.61 * arrive)
        const print: AlbumFrame['print'] = (paper, angle, caption, content, delay = 0) => {
          const local = lt - (index ? 0 : LATCH_AT) - delay
          const land = easeOutBack(progress(local, 0, 0.72), 1.28)
          if (local <= 0) return
          const develop = easeOutCubic(progress(local, 0.12, 1.08))
          withState(ctx, () => {
            if (delay) ctx.translate(0, (1 - land) * size.height)
            tilt(ctx, paper, angle * (2 - land) + Math.sin(lt * 0.81 + index) * 0.004, 0.96 + land * 0.04)
            ctx.fillStyle = withAlpha(ink.night, 0.45)
            ctx.fillRect(paper.x + 7, paper.y + 12, paper.w, paper.h)
            const { photo, caption: strip } = drawPolaroidFrame(env, paper, { paper: ink.paper, side: Math.min(paper.h, paper.w) * 0.043 })
            withState(ctx, () => {
              ctx.beginPath()
              ctx.rect(photo.x, photo.y, photo.w, photo.h)
              ctx.clip()
              const zoom = 1.01 + Math.min(lt, 6) * 0.02 + (index % 3) * 0.045
              expose(photo, zoom, 0.21 * Math.sin(index + lt * 0.54))
              const tint = [forest, ink.plum, ink.deepCyan, ink.deepOrange, green[6], drive.grape][index] ?? forest
              ctx.fillStyle = withAlpha(tint, delay ? 0.32 : index === 0 ? 0.08 : 0.21)
              ctx.fillRect(photo.x, photo.y, photo.w, photo.h)
              if (delay) {
                ctx.fillStyle = withAlpha(forest, 0.76)
                ctx.fillRect(photo.x, photo.y, photo.w, photo.h)
              }
              content(photo, develop)
              ctx.fillStyle = withAlpha(ink.cream, 1 - develop)
              ctx.fillRect(photo.x, photo.y, photo.w, photo.h)
            })
            const signed = !delay && strip.w > 580
            if (signed) printStripes(ctx, strip)
            if (caption) {
              ctx.beginPath()
              ctx.rect(strip.x, strip.y, strip.w * easeOutCubic(progress(local, 0.26, 1.11)), strip.h)
              ctx.clip()
              signPrint(env, caption, { ...strip, w: strip.w - (signed ? Math.min(178, strip.h * 1.7) : 0) }, Math.min(63, strip.h * 0.54))
            }
          })
        }
        paint({ env, body, aspect, index, lt, print })
      })
    }

    withState(ctx, () => {
      ctx.globalAlpha = 1
      const shade = ctx.createLinearGradient(0, 0, full.w, full.h)
      shade.addColorStop(0, green[6])
      shade.addColorStop(1, forest)
      ctx.fillStyle = shade
      ctx.fillRect(0, 0, full.w, full.h)
      ctx.fillStyle = withAlpha(ink.cream, 0.11)
      for (let y = 18; y < size.height; y += 36) for (let x = 18; x < size.width; x += 36) ctx.fillRect(x, y, 2, 2)
      drawGlow(env, 0, size.height * (0.44 + 0.4 * Math.cos(t * 0.28)), 570, ink.orange, 0.26)
      drawGlow(env, size.width, size.height * (0.5 + 0.36 * Math.sin(t * 0.3)), 710, ink.deepCyan, 0.49)
      if (t < LATCH_AT + 0.75) camera(env, body, t, year)
      if (current > 0 && t < scenes[current].start + 0.38) page(current - 1)
      page(current)
      const { clear } = drawLogo(env, safe.x, safe.y + 4, 35)
      const x = clear.x + clear.w + 4
      drawText(env, brandConfig.siteLabel, x, safe.y + 31, { size: 32, weight: 730 })
      const frameNo = `FRAME ${String(current + 1).padStart(2, '0')} / ${String(scenes.length).padStart(2, '0')}`
      const right = safe.x + safe.w
      drawText(env, frameNo, right, safe.y + 30, { size: 25, weight: 710, family: 'mono', color: ink.gold, align: 'right' })
      drawText(env, imprint, safe.x, safe.y + 64, { size: 22, weight: 580, family: 'mono', color: ink.cream }, { maxWidth: safe.w - 272, minSize: 15 })
      const ticks = 224 / scenes.length
      for (let i = 0; i < scenes.length; i++) {
        ctx.fillStyle = i <= current ? strip[i % strip.length] : withAlpha(ink.cream, 0.24)
        ctx.fillRect(right - 224 + i * ticks, safe.y + 49, ticks - 6, 10)
      }
    })
  }
  return { render, preload }
}

/** A pair of prints lying on the table. The supporting print lands on the second beat. */
export function photoPair(frame: AlbumFrame, caption: string, detail: string, value: string, label: string, art: (rect: Rect, p: number) => void) {
  const { body: b, env, lt, index } = frame
  const wide = frame.aspect === 'landscape'
  const flip = index % 2 === 0
  const first = wide
    ? { x: b.x + (flip ? b.w * 0.47 - 18 : 18), y: b.y + 18, w: b.w * 0.53, h: b.h - 36 }
    : { x: b.x + 19, y: b.y + 12, w: b.w - 38, h: b.h * 0.52 }
  const second = wide
    ? { x: b.x + b.w * (flip ? 0.03 : 0.54), y: b.y + b.h * 0.087, w: b.w * 0.43, h: b.h * 0.84 }
    : { x: b.x + b.w * 0.07, y: b.y + b.h * 0.549, w: b.w * 0.86, h: b.h * 0.427 }
  const angle = flip ? -1 : 1
  frame.print(first, angle * -0.03, caption, (photo, p) => {
    const shade = env.ctx.createLinearGradient(0, photo.y, 0, photo.y + photo.h)
    shade.addColorStop(0, withAlpha(forest, 0.38))
    shade.addColorStop(0.5, withAlpha(forest, 0.72))
    shade.addColorStop(0.7, withAlpha(forest, 0))
    env.ctx.fillStyle = shade
    env.ctx.fillRect(photo.x, photo.y, photo.w, photo.h)
    const center = insetRect(photo, { left: 20, right: 20 })
    const number = band(center, 0.05 + (1 - p) * 0.06, 0.33)
    line(env, value, number, 213, ink.paper, 875)
    line(env, label, band(center, 0.383, 0.115), 49, ink.paper, 690)
  })
  frame.print(second, angle * 0.052, detail, (photo) => {
    art(insetRect(photo, Math.min(photo.w, photo.h) * 0.06), easeOutCubic(progress(lt, 0.4, 1.85)))
  }, 0.32)
  const tape = easeOutCubic(progress(lt, 0.92, 1.18))
  if (tape) mount(env.ctx, second.x + second.w * 0.53, second.y, Math.min(200, second.w * 0.22) * tape, 0.075 * angle, ink.gold)
}

export function printStripes(ctx: Ctx2D, caption: Rect) {
  const h = Math.min(44, caption.h * 0.42)
  drawTapeStripe(ctx, { x: caption.x + caption.w - h * 3.7, y: caption.y + (caption.h - h) / 2, w: h * 3.3, h }, strip)
}
