import { accents, flashback } from '../brand/colors.ts'
import { formatDate, formatPercent } from '../app/fmt.ts'
import {
  contrastingInk, drawAvatar, drawEyebrow, drawText, drawTextBlock, fillRoundRect, insetRect, splitRect,
  withAlpha, withState, type DrawEnv, type ImageSource, type Rect,
} from '../render/index.ts'
import { hashSeed } from '../util/rng.ts'
import { drawMascot } from '../render/mascot.ts'
import { seriesColors } from '../render/themes.ts'
import { isKnown } from './copy.ts'
import { latestRelease, type RepoFeature, type RepoHighlight } from './highlights.ts'
import type { Contributor, RepoStats } from './types.ts'

const tau = Math.PI * 2
const highlights = {
  ship: accents.orange.soft, pulse: accents.green.soft, crew: accents.pink.main,
  pace: accents.blue.soft, stack: accents.purple.soft, spotlight: accents.yellow.soft,
}
const sunsetHighlights = {
  ship: flashback.gold, pulse: flashback.cyan, crew: flashback.pink,
  pace: flashback.coral, stack: flashback.lilac, spotlight: flashback.gold,
}
const labels = { ship: 'Shipping ledger', pulse: 'Commit pulse', crew: 'The crew', pace: 'On the clock', stack: 'Stack mix', spotlight: 'In the spotlight' }
const middle = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })

function circle(env: DrawEnv, x: number, y: number, r: number, fill: string): void {
  env.ctx.beginPath()
  env.ctx.arc(x, y, r, 0, tau)
  env.ctx.fillStyle = fill
  env.ctx.fill()
}

export function portrait(env: DrawEnv, person: Contributor, image: ImageSource | null, x: number, y: number, r: number): void {
  if (r <= 0) return
  if (person.kind === 'copilot') {
    drawMascot(env, 'pearl', x, y, 2 * r, { image, glow: 0 })
  } else if (image) {
    drawAvatar(env, image, x, y, r, { ring: false })
  } else {
    const shade = env.theme.chart[hashSeed(person.login) % env.theme.chart.length] ?? env.theme.accentSoft
    circle(env, x, y, r, shade)
    drawText(env, person.login.slice(0, 1).toUpperCase(), x, y, { size: r, color: contrastingInk(shade), align: 'center', baseline: 'middle', weight: 800 })
  }
}

function ticket(env: DrawEnv, stats: RepoStats, r: Rect, accent: string, p: number): void {
  const release = latestRelease(stats)
  const ink = contrastingInk(accent)
  const { x, y } = middle(r)
  const w = r.w * 0.88, h = Math.min(r.h * 0.81, w * 0.65)
  withState(env.ctx, () => {
    const { ctx } = env
    ctx.translate(x, y)
    ctx.rotate(-0.065 - (1 - p) * 0.10)
    ctx.scale(0.92 + 0.08 * p, 0.92 + 0.08 * p)
    fillRoundRect(ctx, { x: -w / 2, y: -h / 2, w, h }, h * 0.09, accent)
    const seam = h * 0.18
    for (const edge of [-w / 2, w / 2]) circle(env, edge, seam, h * 0.046, env.theme.bg)
    ctx.strokeStyle = withAlpha(ink, 0.6)
    ctx.lineWidth = Math.max(1, h * 0.008)
    ctx.setLineDash([h * 0.027, h * 0.022])
    ctx.beginPath(); ctx.moveTo(-w * 0.46, seam); ctx.lineTo(w * 0.46, seam); ctx.stroke()
    const text = (str: string, yy: number, size: number, mono = false) =>
      drawText(env, str, -w * 0.40, yy, { size, color: ink, baseline: 'middle', family: mono ? 'mono' : 'sans', weight: mono ? 650 : 850 }, { maxWidth: w * 0.8 })
    text(release ? 'RELEASE TAG' : 'SHIPPING RECEIPT', -h * 0.33, h * 0.09, true)
    text(release?.tag ?? 'SHIPPED', -h * 0.08, h * 0.27)
    text(release ? formatDate(release.date, 'short').toUpperCase() : `REPO FLASHBACK / ${stats.year}`, h * 0.33, h * 0.09, true)
  })
}

function waveform(env: DrawEnv, stats: RepoStats, r: Rect, accent: string, p: number): void {
  const a = stats.activity
  const w = isKnown(a.weekly) && a.weekly.value.length ? a.weekly.value.map((v) => v.commits) : isKnown(a.months) ? a.months.value : []
  if (!w.length) return
  const plot = insetRect(r, { left: r.w * 0.035, right: r.w * 0.035, top: r.h * 0.08, bottom: r.h * 0.18 })
  const peak = Math.max(...w, 1), col = plot.w / w.length
  const mid = plot.y + plot.h / 2
  w.forEach((n, i) => {
    const h = Math.max(3, plot.h * n / peak * Math.min(1, Math.max(0, p * 1.5 - i / w.length * 0.5)))
    const fill = env.theme.id === 'sunset' ? env.theme.chart[1 + Math.floor(i * 5 / w.length)] : withAlpha(accent, 0.52)
    const peakInk = env.theme.id === 'sunset' ? env.theme.accent : accent
    fillRoundRect(env.ctx, { x: plot.x + i * col, y: mid - h / 2, w: col * 0.72, h }, col / 3, n === peak ? peakInk : fill)
  })
  drawText(env, !isKnown(a.weekly) || !a.weekly.value.length ? 'MONTHLY COMMITS' : 'WEEKLY COMMITS', plot.x, r.y + r.h * 0.94,
    { family: 'mono', size: Math.min(r.h * 0.10, r.w * 0.06), color: env.theme.textMuted })
}

function dial(env: DrawEnv, r: Rect, accent: string, p: number): void {
  const { ctx } = env, { x, y } = middle(r)
  const radius = Math.min(r.w, r.h) * 0.43
  withState(ctx, () => {
    circle(env, x, y, radius, withAlpha(accent, 0.10))
    for (let i = 0; i < 48; i++) {
      const a = i / 48 * tau, long = i % 4 === 0
      const inner = radius * (long ? 0.80 : 0.91)
      ctx.strokeStyle = long ? accent : withAlpha(accent, 0.52)
      ctx.lineWidth = radius * (long ? 0.032 : 0.012)
      ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * inner, y + Math.sin(a) * inner)
      ctx.lineTo(x + Math.cos(a) * radius, y + Math.sin(a) * radius); ctx.stroke()
    }
    ctx.lineCap = 'round'; ctx.lineWidth = radius * 0.063; ctx.strokeStyle = accent
    const a = -Math.PI / 2 + 1.02 * p
    ctx.beginPath(); ctx.moveTo(x - radius * 0.34, y - radius * 0.14); ctx.lineTo(x, y)
    ctx.lineTo(x + Math.cos(a) * radius * 0.67, y + Math.sin(a) * radius * 0.67); ctx.stroke()
    circle(env, x, y, radius * 0.08, accent)
  })
}

function stack(env: DrawEnv, stats: RepoStats, r: Rect, p: number): void {
  const list = stats.languages.value
  const colors = seriesColors(env.theme)
  const h = r.h * 0.40, bar = { x: r.x, y: r.y + r.h * 0.15, w: r.w, h }
  let left = bar.x
  withState(env.ctx, () => {
    env.ctx.beginPath(); env.ctx.roundRect(bar.x, bar.y, bar.w, bar.h, h * 0.12); env.ctx.clip()
    list.forEach((l, i) => {
      const w = bar.w * l.share * p
      env.ctx.fillStyle = colors[i % colors.length] ?? env.theme.accent
      env.ctx.fillRect(left, bar.y, w, h)
      left += w
    })
  })
  list.slice(0, 3).forEach((l, i) => {
    const col = r.w / Math.min(3, list.length), x = r.x + i * col, y = bar.y + h + r.h * 0.18
    circle(env, x + r.w * 0.009, y, r.w * 0.009, colors[i] ?? env.theme.accent)
    const fs = Math.min(r.w * 0.048, r.h * 0.13)
    drawText(env, l.name, x + r.w * 0.027, y, { size: fs, baseline: 'middle' }, { maxWidth: col - r.w * 0.035 })
    drawText(env, formatPercent(l.share, l.share < 0.1 ? 1 : 0), x + r.w * 0.027, y + fs * 1.45, { size: fs * 0.9, color: env.theme.textMuted })
  })
}

/** The same print artwork is used for PNGs and motion beats, in the safe area of either format. */
export function drawFeature(env: DrawEnv, stats: RepoStats, design: RepoFeature | 'spotlight', fact: RepoHighlight, area: Rect,
  p = 1, crew: readonly Contributor[] = [], images?: ReadonlyMap<string, ImageSource | null>): void {
  const wide = area.w / area.h > 1.48
  const u = Math.min(area.w / (wide ? 1.9 : 1), area.h) / 650
  const weights = design === 'crew' && crew.length ? [0.7, 1.3] : [1, wide ? 0.86 : 0.85]
  const [type, art] = splitRect(area, weights, 24 * u, wide ? 'x' : 'y') as [Rect, Rect]
  const accent = env.theme.id === 'sunset' ? sunsetHighlights[design] : env.theme.id === 'dark' ? highlights[design] : env.theme.accent
  const label = (str: string, y: number, size: number, color: string, weight: number) =>
    drawText(env, str, type.x, y, { size, color, weight, baseline: 'middle' }, { maxWidth: type.w, minSize: size * 0.43 })
  drawEyebrow(env, labels[design], type.x, type.y + type.h * 0.10, { size: 31 * u, color: accent, maxWidth: type.w })
  label(fact.value, type.y + type.h * 0.43, Math.min(167 * u, type.h * 0.41), accent, 850)
  label(fact.label, type.y + type.h * 0.66, Math.min(50 * u, type.h * 0.15), env.theme.text, 750)
  drawTextBlock(env, fact.detail, { x: type.x, y: type.y + type.h * 0.76, w: type.w, h: type.h * 0.23 },
    { size: Math.min(40 * u, type.h * 0.12), color: env.theme.textMuted, weight: 550 }, { maxLines: 2, minSize: 23 * u, valign: 'middle' })
  drawFeatureArt(env, stats, design, art, accent, p, crew, images)
}

/** The video choreographs these instruments separately from its title and readouts. */
export function drawFeatureArt(env: DrawEnv, stats: RepoStats, design: RepoFeature | 'spotlight', art: Rect, accent: string,
  p: number, crew: readonly Contributor[] = [], images?: ReadonlyMap<string, ImageSource | null>): void {
  switch (design) {
    case 'ship': return ticket(env, stats, art, accent, p)
    case 'pulse': return waveform(env, stats, art, accent, p)
    case 'pace': return dial(env, art, accent, p)
    case 'stack': return stack(env, stats, art, p)
    case 'spotlight': {
      const { x, y } = middle(art), size = Math.min(art.w, art.h) * (0.36 + p * 0.08)
      withState(env.ctx, () => {
        const ctx = env.ctx
        ctx.beginPath()
        for (let i = 0; i < 32; i++) {
          const a = i / 32 * tau - 0.18, r = size * (i % 2 ? 0.73 : 1)
          if (i === 0) ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r)
          else ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r)
        }
        ctx.closePath(); ctx.fillStyle = accent; ctx.fill()
        drawText(env, String(stats.year), x, y, { align: 'center', baseline: 'middle', size: size * 0.43, color: contrastingInk(accent), weight: 850 })
      })
      break
    }
    case 'crew': {
      if (!crew.length) return
      // Maximize portrait diameter, then balance the rows to avoid a sparse last row.
      let pitch = 0, rows = 1
      for (let cols = 1; cols <= crew.length && art.w / cols > pitch; cols++) {
        const n = Math.ceil(crew.length / cols), cell = Math.min(art.w / cols, art.h / n)
        if (cell > pitch) { pitch = cell; rows = n }
      }
      const { x, y } = middle(art)
      let i = 0
      for (let row = 0; row < rows; row++) {
        const count = Math.floor(crew.length / rows) + (row < crew.length % rows ? 1 : 0)
        for (let col = 0; col < count; col++) {
          const person = crew[i++]!
          portrait(env, person, images?.get(person.login) ?? null,
            x + (col - (count - 1) / 2) * pitch, y + (row - (rows - 1) / 2) * pitch, pitch * 0.46)
        }
      }
    }
  }
}
