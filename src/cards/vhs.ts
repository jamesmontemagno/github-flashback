import { brandConfig } from '../brand/brand.config.ts'
import { appd, flashback as ink, gray } from '../brand/colors.ts'
import { drawTapeHud, fxSeedFor, stillTimecodeSeconds } from '../render/flashback.ts'
import { drawLockup, drawText, fillRoundRect, mixColors, withAlpha, withState, type Ctx2D, type Layout, type Rect, type RenderEnv } from '../render/index.ts'
import { equalizer } from '../render/sunset.ts'
import { mulberry32 } from '../util/rng.ts'

const black = appd.ink
const graphite = mixColors(ink.base, gray[4], 0.16)
const bands = [ink.yellow, ink.orange, ink.magenta, ink.violet, ink.cyan, ink.mint]
const tau = Math.PI * 2

function gradient(ctx: Ctx2D, r: Rect, colors: string[]) {
  const g = ctx.createLinearGradient(r.x, r.y, r.x + r.w, r.y + r.h)
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color))
  return g
}

function vent(ctx: Ctx2D, x: number, y: number, w: number, h: number, vertical = false) {
  withState(ctx, () => {
    ctx.translate(x, y)
    if (vertical) ctx.transform(0, 1, 1, 0, 0, 0)
    for (let i = 0; i < h; i += 6) {
      ctx.fillStyle = withAlpha(black, 0.66)
      ctx.fillRect(0, i, w, 2)
      ctx.fillStyle = withAlpha(ink.cream, 0.16)
      ctx.fillRect(0, i + 2, w, 1)
    }
  })
}

function screw(ctx: Ctx2D, x: number, y: number) {
  withState(ctx, () => {
    ctx.translate(x, y)
    ctx.rotate(0.35)
    fillRoundRect(ctx, { x: -11, y: -11, w: 22, h: 22 }, 11, black)
    const head = { x: -8, y: -8, w: 16, h: 16 }
    fillRoundRect(ctx, head, 8, gradient(ctx, head, [gray[4], graphite, gray[5]]))
    ctx.fillStyle = black
    ctx.fillRect(-6, -1.5, 12, 3)
    ctx.fillRect(-1.5, -6, 3, 12)
  })
}

/** The clear window crops the spool, not the other way round. The two reels hold different lengths of tape. */
function spool(ctx: Ctx2D, r: Rect, right: boolean) {
  withState(ctx, () => {
    ctx.translate(right ? r.x + r.w : r.x, r.y)
    if (right) ctx.scale(-1, 1)
    const k = Math.min(r.w / 231, r.h / 309)
    ctx.scale(k, k)
    const w = r.w / k, h = r.h / k
    const bezel = { x: -7, y: -6, w: w + 14, h: h + 15 }
    fillRoundRect(ctx, bezel, 20, gradient(ctx, { ...bezel, w: 0 }, [black, gray[5], withAlpha(ink.paper, 0.24)]))
    fillRoundRect(ctx, { x: -3, y: -2, w: w + 6, h: h + 6 }, 17, black)
    ctx.beginPath()
    ctx.roundRect(2, 2, w - 4, h - 4, 13)
    ctx.clip()
    const window = { x: 0, y: 0, w, h }
    ctx.fillStyle = gradient(ctx, window, [gray[5], black, gray[5]])
    ctx.fillRect(0, 0, w, h)
    withState(ctx, () => {
      ctx.translate(w - 49, h / 2)
      const disc = (radius: number, color: string | CanvasGradient) => {
        ctx.beginPath()
        ctx.arc(0, 0, radius, 0, tau)
        ctx.fillStyle = color
        ctx.fill()
      }
      const rim = (radius: number, width: number, color: string) => {
        ctx.beginPath()
        ctx.arc(0, 0, radius, 0, tau)
        ctx.strokeStyle = color
        ctx.lineWidth = width
        ctx.stroke()
      }
      const rng = mulberry32(right ? 19 : 73)
      disc(188, black)
      rim(185, 4, withAlpha(ink.paper, 0.13))
      const radius = right ? 137 : 174
      for (let i = 99; i < radius; i++) rim(i, 1.3, mixColors(black, ink.inkMuted, rng() * 0.38))
      rim(radius, 1, withAlpha(ink.cream, 0.2))
      const ivory = mixColors(gray[2], gray[4], 0.24)
      disc(103, black)
      disc(99, gradient(ctx, { x: -100, y: -100, w: 100, h: 220 }, [gray[4], ivory, ink.paper, ivory]))
      rim(92, 2, withAlpha(gray[5], 0.48))
      ctx.setLineDash([2.3, 10.5])
      rim(85.5, 7, withAlpha(gray[5], 0.42))
      ctx.setLineDash([])
      rim(77, 3, withAlpha(gray[5], 0.35))
      disc(72, mixColors(ivory, gray[4], 0.47))
      ctx.rotate(right ? 0.45 : 0.12)
      for (let i = 0; i < 6; i++) {
        fillRoundRect(ctx, { x: -5, y: 34, w: 10, h: 39 }, 3, ink.cream)
        ctx.rotate(tau / 6)
      }
      disc(42, ivory)
      rim(40, 2, withAlpha(black, 0.3))
      disc(32, graphite)
      disc(28, black)
      ctx.fillStyle = ivory
      for (let i = 0; i < 9; i++) {
        ctx.fillRect(-3, 21, 6, 12)
        ctx.rotate(tau / 9)
      }
      disc(16, gray[5])
      rim(12, 1.2, gray[4])
    })
    const glass = ctx.createLinearGradient(0, 0, w, h)
    glass.addColorStop(0, withAlpha(gray[2], 0.2))
    glass.addColorStop(0.16, withAlpha(gray[2], 0.09))
    glass.addColorStop(0.165, withAlpha(black, 0.21))
    glass.addColorStop(0.46, withAlpha(black, 0.18))
    glass.addColorStop(0.47, withAlpha(gray[2], 0.12))
    glass.addColorStop(0.55, withAlpha(gray[2], 0.03))
    glass.addColorStop(1, withAlpha(black, 0.3))
    ctx.fillStyle = glass
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = withAlpha(gray[2], 0.6)
    for (let i = -9; i <= 9; i++) ctx.fillRect(12, h / 2 + i * 13, i % 3 === 0 ? 18 : 8, 2)
  })
}

function label(env: RenderEnv, rect: Rect, title: string, lead?: string) {
  const { ctx } = env
  const { x, y, w, h } = rect
  const top = lead ? h * 0.22 : h
  const bandWidth = w * (title.length > 16 ? 0.16 : lead && title.length < 6 ? 0.72 : 0.38)
  const lip = lead ? 10 : 4
  fillRoundRect(ctx, { x: x - lip, y: y - lip, w: w + lip * 2, h: h + lip * 2 + 1 }, lip, gradient(ctx, { ...rect, w: 0 }, [black, graphite, gray[4]]))
  fillRoundRect(ctx, { x: x - lip * 0.6, y: y - lip * 0.6, w: w + lip * 1.2, h: h + lip * 1.2 }, lip, black)
  withState(ctx, () => {
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, lip * 0.65)
    ctx.clip()
    ctx.fillStyle = gradient(ctx, rect, [ink.paper, ink.cream, mixColors(ink.cream, ink.sepia, 0.12)])
    ctx.fillRect(x, y, w, h)
    const pitch = bandWidth / bands.length
    bands.forEach((color, i) => {
      const left = x + w - bandWidth + pitch * i
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.moveTo(left + top * 0.64, y)
      ctx.lineTo(left + top * 0.64 + pitch + 1, y)
      ctx.lineTo(left + pitch + 1, y + top)
      ctx.lineTo(left, y + top)
      ctx.fill()
    })
    const short = title.length < 6
    const baseline = y + top * 0.525
    withState(ctx, () => {
      if (short) ctx.transform(1, 0, -0.16, 1, baseline * 0.16, 0)
      drawText(env, title, x + w * 0.05, baseline, {
        size: top * (short ? 0.74 : 0.59), color: ink.base, weight: 880, baseline: 'middle', letterSpacing: short ? -top * 0.032 : 0,
      }, { maxWidth: w * 0.93 - bandWidth, minSize: 9 })
    })
    if (!lead) return
    ctx.fillStyle = ink.base
    ctx.fillRect(x, y + top, w, h * 0.013)
    const size = Math.min(0.58 * h, w * 0.33)
    const cx = x + w * 0.47, cy = y + h * 0.707
    withState(ctx, () => {
      ctx.transform(1, 0, -0.11, 1, cy * 0.11, 0)
      const offset = size * 0.037
      const print = (dx: number, dy: number, color: string) => drawText(env, lead, cx + dx, cy + dy, {
        size, color, weight: 875, letterSpacing: -size * 0.034, align: 'center',
      }, { maxWidth: w * 0.84, minSize: size * 0.2 })
      print(-offset, -offset * 0.3, ink.cyan)
      print(offset, offset * 0.45, ink.magenta)
      print(0, 0, ink.base)
    })
    drawText(env, 'CONTRIBUTIONS', x + w / 2, y + h * 0.93, {
      size: Math.min(h * 0.105, w * 0.059), letterSpacing: w * 0.0062, color: ink.base, weight: 790, align: 'center', family: 'mono',
    }, { maxWidth: w * 0.91 })
  })
}

/** The label and reels share a row on landscape covers; taller cuts stack them so the hubs stay round. */
export function drawCassette(env: RenderEnv, L: Layout, subject: string, title: string, activity: readonly number[], lead?: string): Rect {
  const { ctx, size: { width: w, height: h } } = env
  const wide = L.orientation === 'landscape'
  const social = L.insets.top > L.margin
  const x = social ? L.safe.x : w * 0.04
  const top = social ? L.safe.y - 12 : 5
  const bottom = social ? L.safe.y + L.safe.h + 12 : h - 5
  const lid = lead ? (wide ? 80 : 101) : L.safe.y - top + (wide ? 41 : 52)
  const y = top + lid
  const base = lead ? bottom - (wide ? 67 : 90) : L.safe.y + L.safe.h - (wide ? 31 : 37)
  const mid = (base + bottom) / 2
  const area = { x, y, w: w - 2 * x, h: base - y }
  const plate = mixColors(graphite, gray[5], 0.56)
  withState(ctx, () => {
    ctx.fillStyle = black
    ctx.fillRect(0, 0, w, h)
    fillRoundRect(ctx, { x: 3, y: 3, w: w - 6, h: h - 6 }, 16, gradient(ctx, { x: 0, y: 0, w: 0, h }, [gray[4], ink.base, gray[4]]))
    fillRoundRect(ctx, { x: 5, y: 5, w: w - 10, h: h - 10 }, 14, gradient(ctx, { x: 0, y: 0, w: w * 0.3, h }, [graphite, ink.base, plate, graphite, ink.base]))
    if (social) {
      vent(ctx, 36, 24, w - 72, top - 48)
      vent(ctx, 36, bottom + 24, w - 72, h - bottom - 56)
    }
    fillRoundRect(ctx, { x: 6, y: top, w: w - 12, h: lid }, 9, gradient(ctx, { x: 0, y: top, w: 0, h: lid }, [withAlpha(gray[4], 0.26), withAlpha(black, 0.05), withAlpha(black, 0.37)]))
    for (const seam of [y, base]) {
      ctx.fillStyle = black
      ctx.fillRect(6, seam - 3, w - 12, 6)
      ctx.fillStyle = withAlpha(gray[2], 0.22)
      ctx.fillRect(6, seam + 3, w - 12, 2)
    }
    const center = top + lid / 2
    const logoH = wide ? 34 : 36
    drawLockup(env, x, center - logoH / 2, logoH)
    drawTapeHud(env, { right: w - x, baseline: center + 9, size: wide ? 23 : 22, color: ink.paper, seconds: stillTimecodeSeconds(fxSeedFor(subject, title)) })
    for (const edge of [x * 0.48, w - x * 0.48]) {
      screw(ctx, edge, y + 17)
      screw(ctx, edge, base - 17)
      vent(ctx, edge - 8, y + 34, 16, base - y - 72)
    }
    const fontSize = wide ? 26 : 29
    const right = drawText(env, brandConfig.siteLabel, w - x, mid + fontSize * 0.36, { size: fontSize, color: ink.paper, weight: 680, align: 'right' })
    const name = drawText(env, subject, x, mid + fontSize * 0.36, { size: fontSize + 1, color: ink.paper, weight: 720 },
      { maxWidth: area.w * 0.49, minSize: fontSize * 0.6 })
    const gap = Math.min(w / 2 - x - name.width, right.rect.x - w / 2) - 30
    if (gap > 80 && (wide || !lead)) equalizer(env, activity, { x: w / 2 - gap, y: mid - 18, w: gap * 2, h: 34 }, 1, [ink.cyan, ink.mint, ...bands.slice(0, 4)])
    if (!lead) {
      const span = Math.min(420, w * 0.37)
      const reelW = (lid - 26) * 0.73
      label(env, { x: (w - span) / 2 + reelW + 10, y: center - 21, w: span - 2 * (reelW + 10), h: 42 }, title)
      for (const right of [false, true]) spool(ctx, { x: (w - span) / 2 + (right ? span - reelW : 0), y: top + 13, w: reelW, h: lid - 26 }, right)
      return
    }
    const ribs = wide ? 210 : 158
    vent(ctx, w / 2 - ribs - 50, center - 11, 23, ribs, true)
    vent(ctx, w / 2 + 50, center - 11, 23, ribs, true)
    ctx.fillStyle = black
    ctx.beginPath()
    ctx.moveTo(w / 2 - 21, center + 9)
    ctx.lineTo(w / 2, center - 15)
    ctx.lineTo(w / 2 + 21, center + 9)
    ctx.fill()
    if (wide) {
      const reel = { x: 45, y: y + 25, w: 231, h: 309 }
      spool(ctx, reel, false)
      spool(ctx, { ...reel, x: w - reel.x - reel.w }, true)
      label(env, { x: 305, y: y + 29, w: w - 610, h: 304 }, title, lead)
    } else {
      const face = { x, y: y + 30, w: area.w, h: area.h * 0.44 }
      label(env, face, title, lead)
      const reelH = Math.min(area.h * 0.3, 360)
      const reel = { x, y: face.y + face.h + 27, w: reelH * 0.75, h: reelH }
      spool(ctx, reel, false)
      spool(ctx, { ...reel, x: w - x - reel.w }, true)
      const gauge = { x: x + reel.w + 30, y: reel.y + reelH / 2, w: area.w - 2 * reel.w - 60, h: reelH * 0.24 }
      fillRoundRect(ctx, { ...gauge, y: gauge.y - gauge.h, h: gauge.h * 2 }, 14, black)
      equalizer(env, activity, { x: gauge.x + 16, y: gauge.y - gauge.h * 0.5, w: gauge.w - 32, h: gauge.h }, 1, bands)
    }
  })
  return { ...area, y: base - (wide ? 114 : area.h * 0.19), h: wide ? 104 : area.h * 0.18 }
}
