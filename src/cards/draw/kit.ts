import {
  type BigNumberOptions,
  type BigNumberResult,
  type Layout,
  type Rect,
  type RenderEnv,
  type Theme,
  drawBackground,
  drawAvatar,
  drawBigNumber,
  drawChip,
  drawEyebrow,
  drawLockup,
  drawText,
  fillRoundRect,
  formatNumber,
  measureText,
  roundRect,
  withAlpha,
  withState,
  createSurface,
  surfaceEnv,
} from '../../render/index.ts'
import { formatStatNumber, provenanceLabel } from '../../stats/copy.ts'
import { cachedAvatar } from '../assets.ts'
import { formatShortDate } from '../../stats/format.ts'
import type { Stat, WrappedStats } from '../../stats/types.ts'

/**
 * Background painted at a quarter of the resolution and upscaled: the browser dithers canvas gradients with
 * per-pixel noise that makes exported PNGs 2-3x heavier. Smooth upscaling keeps gradients clean and compressible.
 */
function drawSmoothBackground(env: RenderEnv, opts: { dots: number; dotFocus: { x: number; y: number }; glow: number }): void {
  const { ctx, size, theme } = env
  const low = createSurface(size.width, size.height, { dpr: 0.25, opaque: true })
  drawBackground(surfaceEnv(low, theme), { dots: 0, glow: opts.glow, grain: 0 })
  withState(ctx, () => {
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(low.canvas as CanvasImageSource, 0, 0, size.width, size.height)
  })
  if (opts.dots <= 0) return
  const u = Math.min(size.width, size.height) / 1080
  const step = 36 * u
  const radius = Math.max(0.8, 1.6 * u)
  const fx = opts.dotFocus.x
  const fy = opts.dotFocus.y
  const maxD = Math.hypot(Math.max(fx, size.width - fx), Math.max(fy, size.height - fy))
  const buckets = 5
  const paths: Path2D[] = Array.from({ length: buckets }, () => new Path2D())
  for (let y = step / 2; y < size.height; y += step) {
    for (let x = step / 2; x < size.width; x += step) {
      const k = Math.max(0, 1 - Math.hypot(x - fx, y - fy) / maxD) ** 1.4
      const p = paths[Math.min(buckets - 1, Math.floor(k * buckets))]
      if (p) {
        p.moveTo(x + radius, y)
        p.arc(x, y, radius, 0, Math.PI * 2)
      }
    }
  }
  withState(ctx, () => {
    const base = theme.dark ? '#FFFFFF' : '#101411'
    paths.forEach((p, i) => {
      ctx.fillStyle = withAlpha(base, opts.dots * ((i + 1) / buckets) * 0.6)
      ctx.fill(p)
    })
  })
}

/** Everything a card design needs: env, layout helpers and the body rect between header and footer. */
export interface Frame {
  env: RenderEnv
  stats: WrappedStats
  L: Layout
  theme: Theme
  /** Content area between the brand header and footer (inside the social-safe insets). */
  body: Rect
  /** Design units -> px, boosted on landscape where the canvas is only 630px tall so type stays legible. */
  f: (units: number) => number
  landscape: boolean
  tall: boolean
}

export interface FrameOptions {
  dots?: number
  dotFocus?: { x: number; y: number }
  glow?: number
  /** Skip the brand header/footer (the trading card draws its own). */
  bare?: boolean
  /** Darkening scrim (0..1) over the background, for light backgrounds that carry white text (pearl). */
  scrim?: number
  /** Confine header, footer and body to a horizontal column of the safe area. */
  column?: { x: number; w: number }
}

/** Background + brand header (lockup, year chip, partial-year badge) + footer (@user, hashtag). Returns the body. */
export function beginFrame(env: RenderEnv, stats: WrappedStats, L: Layout, opts: FrameOptions = {}): Frame {
  const { theme, size } = env
  const landscape = L.orientation === 'landscape'
  const k = landscape ? 1.55 : 1
  const f = (units: number): number => L.s(units * k)
  drawSmoothBackground(env, {
    dots: opts.dots ?? (theme.dark ? 0.45 : 0.32),
    dotFocus: opts.dotFocus ?? { x: size.width * 0.9, y: size.height * 0.08 },
    glow: opts.glow ?? 1,
  })
  if (opts.scrim) {
    env.ctx.fillStyle = withAlpha('#0a0c24', opts.scrim)
    env.ctx.fillRect(0, 0, size.width, size.height)
  }
  const { safe: fullSafe } = L
  const safe = { ...fullSafe, x: opts.column?.x ?? fullSafe.x, w: opts.column?.w ?? fullSafe.w }
  const logoH = f(36)
  const chipSize = f(24)
  const footerSize = f(26)
  drawLockup(env, safe.x, safe.y, logoH)
  const chipY = safe.y + (logoH - chipSize * 1.8) / 2
  const year = drawChip(env, `Wrapped ${stats.year}`, safe.x + safe.w, chipY, { size: chipSize, align: 'right', weight: 650, maxWidth: safe.w * 0.5 })
  if (stats.isPartialYear) {
    drawChip(env, `Through ${formatShortDate(stats.through)}`, year.x - f(12), chipY, {
      size: chipSize,
      align: 'right',
      dot: theme.accent,
      fill: null,
      border: theme.cardBorder,
      maxWidth: safe.w * 0.4,
    })
  }
  const footerY = safe.y + safe.h
  const tag = '#GitHubWrapped'
  const tagW = measureText(env, tag, { size: footerSize, weight: 600 })
  drawText(env, tag, safe.x + safe.w, footerY, { size: footerSize, weight: 600, color: theme.textMuted, align: 'right' })
  const faceR = footerSize * 0.72
  const faceW = faceR * 2 + f(12)
  drawAvatar(env, cachedAvatar(stats.profile.avatarUrl), safe.x + faceR, footerY - footerSize * 0.35, faceR, { monogram: stats.username })
  drawText(env, `@${stats.username}`, safe.x + faceW, footerY, { size: footerSize, weight: 650, color: theme.text, alpha: 0.9 }, { maxWidth: Math.max(0, safe.w - tagW - faceW - f(28)), minSize: footerSize * 0.7 })
  const top = safe.y + (opts.bare ? 0 : logoH + f(30))
  const bottom = footerY - footerSize * 1.25 - f(20)
  const body: Rect = { x: safe.x, y: top, w: safe.w, h: Math.max(0, bottom - top) }
  return { env, stats, L, theme, body, f, landscape, tall: L.tall }
}

export function eyebrow(fr: Frame, text: string, x: number, y: number, maxWidth?: number): Rect {
  return drawEyebrow(fr.env, text, x, y, { size: fr.f(26), maxWidth })
}

/** Small uppercase mono caption (`y` = vertical centre). */
export function caption(fr: Frame, text: string, x: number, y: number, opts: { size?: number; align?: 'left' | 'center' | 'right'; maxWidth?: number; color?: string; alpha?: number } = {}): void {
  const size = opts.size ?? fr.f(23)
  drawText(fr.env, text.toUpperCase(), x, y, { size, weight: 600, family: 'mono', color: opts.color ?? fr.theme.textMuted, align: opts.align, baseline: 'middle', alpha: opts.alpha }, { maxWidth: opts.maxWidth, minSize: size * 0.7 })
}

/** Theme card panel. */
export function panel(fr: Frame, rect: Rect, radius?: number): void {
  const r = radius ?? Math.min(fr.f(30), Math.min(rect.w, rect.h) * 0.2)
  fillRoundRect(fr.env.ctx, rect, r, fr.theme.card)
  withState(fr.env.ctx, () => {
    const { ctx } = fr.env
    if (fr.theme.dark) {
      const g = ctx.createLinearGradient(0, rect.y, 0, rect.y + rect.h)
      g.addColorStop(0, 'rgba(255,255,255,0.06)')
      g.addColorStop(0.5, 'rgba(255,255,255,0)')
      fillRoundRect(ctx, rect, r, g)
    }
    ctx.lineWidth = Math.max(1.5, fr.f(2))
    ctx.strokeStyle = fr.theme.cardBorder
    ctx.beginPath()
    roundRect(ctx, rect.x + ctx.lineWidth / 2, rect.y + ctx.lineWidth / 2, rect.w - ctx.lineWidth, rect.h - ctx.lineWidth, Math.max(0, r - ctx.lineWidth / 2))
    ctx.stroke()
  })
}

export const known = (stat: { provenance: string }): boolean => stat.provenance !== 'unavailable'

/** Big stat number honouring provenance: "≈1,234" when sampled, "n/a" when unavailable. */
export function bigStat(fr: Frame, stat: Stat<number>, x: number, y: number, opts: BigNumberOptions): BigNumberResult {
  if (!known(stat)) {
    const t = drawText(fr.env, 'n/a', x, y, { size: opts.size * 0.8, weight: 700, color: fr.theme.textMuted, align: opts.align }, { maxWidth: opts.maxWidth })
    return { rect: t.rect, baseline: y, size: t.size, text: 'n/a', bottom: y }
  }
  const approx = stat.provenance === 'sampled' || stat.provenance === 'estimated'
  return drawBigNumber(fr.env, stat.value, x, y, { tabular: false, ...opts, format: (n) => `${approx ? '≈' : ''}${formatNumber(n)}` })
}

export const statLabel = (stat: Stat<number>): string => provenanceLabel(stat)
export { formatStatNumber }

export interface ChipSpec {
  text: string
  dot?: string
  fill?: string | null
  color?: string
  border?: string | null
}

/** Flows chips left to right, wrapping at `maxW`. Returns the bottom y of the last row. */
export function flowChips(fr: Frame, chips: readonly ChipSpec[], x: number, y: number, maxW: number, size: number, gap = size * 0.55): number {
  let cx = x
  let cy = y
  const h = size * 1.8
  for (const c of chips) {
    const probe = drawChip(fr.env, c.text, 0, 0, { size, dot: c.dot, maxWidth: maxW, alpha: 0 })
    if (cx > x && cx + probe.w > x + maxW) {
      cx = x
      cy += h + gap
    }
    const r = drawChip(fr.env, c.text, cx, cy, { size, dot: c.dot, fill: c.fill, color: c.color, border: c.border, maxWidth: maxW, weight: 600 })
    cx += r.w + gap
  }
  return cy + h
}

export interface RankRow {
  label: string
  value: string
  /** 0..1 */
  frac: number
  color: string
  /** Faint secondary text under the label. */
  sub?: string
  tag?: ChipSpec
}

/** Ranked list rows with colour dot, label, proportional bar and right-aligned value. Rows fill `rect` evenly. */
export function drawRankRows(fr: Frame, rows: readonly RankRow[], rect: Rect, opts: { numbered?: boolean; startRank?: number } = {}): void {
  const { env, theme, f } = fr
  const { ctx } = env
  const n = rows.length
  if (n === 0) return
  const rowH = rect.h / n
  const size = Math.min(f(34), rowH * 0.34)
  const barH = Math.max(f(8), Math.min(f(16), rowH * 0.14))
  rows.forEach((row, i) => {
    const y = rect.y + i * rowH
    const cy = y + rowH / 2
    const numW = opts.numbered ? size * 1.5 : size * 0.9
    if (opts.numbered) {
      drawText(env, String((opts.startRank ?? 1) + i), rect.x, cy - barH * 0.9, { size: size * 0.95, weight: 700, family: 'mono', color: theme.textMuted, baseline: 'middle' })
    } else {
      ctx.beginPath()
      ctx.arc(rect.x + size * 0.28, cy - barH * 0.9, size * 0.28, 0, Math.PI * 2)
      ctx.fillStyle = row.color
      ctx.fill()
    }
    const valueW = measureText(env, row.value, { size, weight: 700 })
    const textX = rect.x + numW
    const textW = rect.w - numW - valueW - f(20)
    const tagW = row.tag ? drawChip(env, row.tag.text, 0, 0, { size: size * 0.58, dot: row.tag.dot, alpha: 0 }).w + f(14) : 0
    const nameRes = drawText(env, row.label, textX, cy - barH * 0.9, { size, weight: 650, baseline: 'middle' }, { maxWidth: Math.max(0, textW - tagW), minSize: size * 0.65 })
    if (row.tag) {
      drawChip(env, row.tag.text, textX + nameRes.width + f(14), cy - barH * 0.9 - size * 0.58 * 0.9, { size: size * 0.58, dot: row.tag.dot, fill: row.tag.fill, border: row.tag.border, color: row.tag.color, maxWidth: Math.max(0, textW - nameRes.width - f(14)) })
    }
    drawText(env, row.value, rect.x + rect.w, cy - barH * 0.9, { size, weight: 700, align: 'right', baseline: 'middle' })
    const barX = textX
    const barW = rect.w - numW
    const barY = cy + size * 0.42
    fillRoundRect(ctx, { x: barX, y: barY, w: barW, h: barH }, barH / 2, withAlpha(theme.text, theme.dark ? 0.1 : 0.08))
    const fw = Math.max(barH, barW * Math.min(1, Math.max(0, row.frac)))
    if (row.frac > 0) fillRoundRect(ctx, { x: barX, y: barY, w: fw, h: barH }, barH / 2, row.color)
  })
}

/** Five-point star path centred at (cx, cy) with outer radius r. */
export function starPath(ctx: RenderEnv['ctx'], cx: number, cy: number, r: number): void {
  ctx.beginPath()
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    const rad = i % 2 === 0 ? r : r * 0.42
    const px = cx + Math.cos(a) * rad
    const py = cy + Math.sin(a) * rad
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()
}

/** Text colour that reads on the accent colour (black on bright, white on deep). */
export function onAccent(theme: Theme): string {
  return theme.dark ? '#0b0f0c' : '#FFFFFF'
}

export const cap = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max - 1)}…` : text)

/** Stat-tile header: coloured dot, caption label and an optional right-aligned note (dropped when it would crowd the label). */
export function tileHeader(fr: Frame, rect: Rect, pad: number, size: number, label: string, note: string, color: string): void {
  const { ctx } = fr.env
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(rect.x + pad + size * 0.3, rect.y + pad + size / 2, size * 0.3, 0, Math.PI * 2)
  ctx.fill()
  const labelX = rect.x + pad + size
  const room = rect.w - pad * 2 - size
  const measure = (t: string, s: number): number => measureText(fr.env, t.toUpperCase(), { size: s, weight: 600, family: 'mono' })
  const noteSize = size * 0.9
  const showNote = note !== '' && measure(label, size) + measure(note, noteSize) + fr.f(16) <= room
  caption(fr, label, labelX, rect.y + pad + size / 2, { size, maxWidth: room })
  if (showNote) caption(fr, note, rect.x + rect.w - pad, rect.y + pad + size / 2, { size: noteSize, align: 'right', alpha: 0.75 })
}
