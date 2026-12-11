import { brandConfig } from '../brand/brand.config.ts'
import { flashback as ink } from '../brand/colors.ts'
import { drawPolaroidFrame } from '../render/flashback.ts'
import { drawMountainPhoto, forest, signPrint } from '../render/instant.ts'
import { drawLockup, drawText, insetRect, withAlpha, withState, type Layout, type Rect, type RenderEnv } from '../render/index.ts'
import { formatShortDate } from '../stats/format.ts'
import { drawCassette } from './vhs.ts'

interface Imprint {
  subject: string
  year: number
  through?: string
  edition?: string
  activity: readonly number[]
}

export interface CoverMetric {
  value: string
  label: string
}

function instant(env: RenderEnv, L: Layout, data: Imprint, title: string, lead?: string): Rect {
  const { ctx } = env
  const { safe, full, margin } = L
  const social = L.insets.top > margin
  const wide = L.orientation === 'landscape'
  const short = Math.min(full.w, full.h)
  const paper = social ? { x: 12, y: safe.y - 84, w: full.w - 24, h: safe.h + 96 } : full
  if (social) {
    const table = ctx.createLinearGradient(0, 0, full.w, full.h)
    table.addColorStop(0, env.theme.bg)
    table.addColorStop(1, forest)
    ctx.fillStyle = table
    ctx.fillRect(0, 0, full.w, full.h)
    withState(ctx, () => {
      const cy = paper.y + paper.h / 2
      ctx.translate(full.w / 2, cy)
      ctx.rotate(-0.065)
      ctx.fillStyle = ink.cream
      ctx.fillRect(-paper.w / 2, -paper.h / 2, paper.w, paper.h)
    })
  }
  const stock = ctx.createLinearGradient(0, 0, paper.w * 0.85, paper.h)
  stock.addColorStop(0, ink.paper)
  stock.addColorStop(1, ink.cream)
  const { photo, caption } = drawPolaroidFrame(env, paper, {
    paper: stock, edge: withAlpha(ink.sepia, 0.36),
    side: Math.round(short * (lead ? 0.0454 : 0.031)),
    bottom: Math.round(short * (lead ? 0.1815 : wide ? 0.103 : 0.095)),
  })
  // The very long comparison print is a continuous sheet, not a vertically stretched photograph.
  ctx.fillStyle = forest
  ctx.fillRect(photo.x, photo.y, photo.w, photo.h)
  const vista = { ...photo, h: Math.min(photo.h, photo.w * 1.65) }
  drawMountainPhoto(ctx, vista, data.activity)
  const lockupH = wide ? 32 : 36
  const left = lead ? photo.x + short * 0.037 : safe.x
  const top = lead ? photo.y + short * 0.036 : safe.y
  if (!lead) {
    ctx.fillStyle = withAlpha(forest, 0.73)
    ctx.fillRect(photo.x, photo.y, photo.w, photo.h)
  }
  drawLockup(env, left, top, lockupH)
  if (!lead || data.edition || data.through) {
    drawText(env, title, full.w - left, top + lockupH * 0.8,
      { size: lockupH * 0.7, color: ink.paper, family: 'mono', weight: 690, align: 'right' }, { maxWidth: safe.w * 0.65 })
  }
  const sign = insetRect(caption, { left: short * 0.019, right: short * 0.019 })
  const upper = social ? Math.min(sign.h, safe.y + safe.h - sign.y) : sign.h
  signPrint(env, data.subject, { ...sign, w: sign.w * 0.55, h: upper }, Math.min(72, upper * 0.44))
  const date = `${formatShortDate(data.through ?? `${data.year}-12-31`).toUpperCase()}, ${data.year}`
  const right = sign.x + sign.w
  const size = Math.min(33, (lead ? 0.18 : 0.28) * upper)
  drawText(env, date, right, sign.y + upper * (lead ? 0.425 : 0.385),
    { size, family: 'mono', letterSpacing: size * 0.079, color: ink.deepOrange, weight: 730, align: 'right' }, { maxWidth: sign.w * 0.41 })
  drawText(env, brandConfig.siteLabel, right, sign.y + upper * (lead ? 0.69 : 0.77),
    { size: Math.min(31, size), color: ink.ink, weight: 680, align: 'right' }, { maxWidth: sign.w * 0.42 })
  if (lead) {
    const baseline = photo.y + photo.h * 0.313
    const fontSize = Math.min(photo.w * 0.23, photo.h * 0.249)
    withState(ctx, () => {
      ctx.transform(1, 0, -0.06, 1, baseline * 0.06, 0)
      drawText(env, lead, full.w / 2 - fontSize * 0.064, baseline, {
        size: fontSize, letterSpacing: -fontSize * 0.033, color: ink.paper, weight: 830, align: 'center',
      }, { maxWidth: photo.w * (wide ? 0.51 : 0.85), minSize: fontSize * 0.22 })
    })
    drawText(env, 'CONTRIBUTIONS', full.w / 2, photo.y + photo.h * 0.406,
      { size: Math.min(42, photo.h * 0.043), family: 'mono', letterSpacing: 5, color: ink.paper, weight: 670, align: 'center' })
  }
  return { x: photo.x + photo.w * 0.02, y: photo.y + photo.h * 0.815, w: photo.w * 0.96, h: photo.h * 0.142 }
}

/** The same stock holds a full-bleed summary or the original card's data in the space between the two rails. */
export function drawAnalogFrame(env: RenderEnv, L: Layout, data: Imprint, cover?: readonly CoverMetric[]) {
  const title = [data.edition, data.year, data.through && `Through ${formatShortDate(data.through)}`].filter(Boolean).join(' · ')
  const tape = env.theme.id === 'vhs'
  const lead = cover?.[0].value
  withState(env.ctx, () => {
    const area = tape
      ? drawCassette(env, L, data.subject, title, data.activity, lead)
      : instant(env, L, data, title, lead)
    if (!cover) return
    const more = cover.slice(1)
    const cells = L.cols(more.length, 0, area)
    more.forEach(({ label, value }, i) => {
      const r = cells[i]
      const x = r.x + r.w / 2
      const size = Math.min(r.w * 0.235, r.h * (tape ? 0.645 : 0.61))
      if (i) {
        env.ctx.fillStyle = tape ? withAlpha(ink.night, 0.86) : withAlpha(ink.cream, 0.35)
        env.ctx.fillRect(r.x, r.y + r.h * 0.1, tape ? 3 : 1.7, r.h * 0.76)
        if (tape) {
          env.ctx.fillStyle = withAlpha(ink.paper, 0.22)
          env.ctx.fillRect(r.x + 3, r.y + r.h * 0.1, 1, r.h * 0.76)
        }
      }
      drawText(env, value, x, r.y + r.h * 0.54, {
        size, weight: tape ? 820 : 750, color: tape ? env.theme.chart[i] : ink.paper, align: 'center', letterSpacing: -size * 0.033,
      }, { maxWidth: r.w * 0.88, minSize: size * 0.25 })
      drawText(env, tape ? label.toUpperCase() : label, x, r.y + r.h * 0.9, {
        size: Math.min(r.h * 0.24, r.w * 0.105), weight: 600, color: ink.cream, align: 'center',
        family: tape ? 'mono' : 'sans', letterSpacing: tape ? 1.3 : 0,
      }, { maxWidth: r.w * 0.88 })
    })
  })
}
