import { type Layout, type Rect, type RenderEnv, drawBigNumber, drawChip, drawText, drawTextBlock, fillRoundRect, formatNumber } from '../../render/index.ts'
import { hashSeed, mulberry32 } from '../../util/rng.ts'
import { formatShortDate, plural } from '../../stats/format.ts'
import type { StreakInfo, WrappedStats } from '../../stats/types.ts'
import { type Frame, beginFrame, caption, eyebrow } from './kit.ts'

/** A flame built from contribution squares. `lit` false draws unlit embers (zero streak). */
export function drawFlame(fr: Frame, rect: Rect, lit: boolean): void {
  const { env, theme } = fr
  const cols = 15
  const rows = 20
  const pitch = Math.min(rect.w / cols, rect.h / rows)
  const ox = rect.x + (rect.w - pitch * cols) / 2
  const oy = rect.y + (rect.h - pitch * rows) / 2
  const rng = mulberry32(hashSeed(`flame-${fr.stats.username}`))
  const cell = pitch * 0.8
  for (let r = 0; r < rows; r++) {
    const ny = r / (rows - 1)
    const half = 0.92 * Math.sin(Math.PI * Math.pow(ny, 0.85) * 0.98) * (0.35 + 0.65 * ny) + 0.04
    const sway = Math.sin(ny * 5) * 0.12 * (1 - ny)
    for (let c = 0; c < cols; c++) {
      const nx = (c / (cols - 1)) * 2 - 1
      const d = Math.abs(nx - sway)
      if (d > half) continue
      const edge = half > 0 ? d / half : 1
      if (edge > 0.82 && rng() < 0.4) continue
      const core = Math.hypot(nx * 1.1, (ny - 0.72) * 1.4)
      const level = core < 0.28 ? 4 : core < 0.52 ? 3 : core < 0.78 ? 2 : 1
      const color = lit ? (theme.heat[level] ?? theme.accent) : (theme.heat[Math.min(level, 1)] ?? theme.cardBorder)
      fillRoundRect(env.ctx, { x: ox + c * pitch + (pitch - cell) / 2, y: oy + r * pitch + (pitch - cell) / 2, w: cell, h: cell }, cell * 0.24, color)
    }
  }
}

/** 365-day strip with the longest streak range highlighted. */
function timeline(fr: Frame, rect: Rect): void {
  const { env, stats, theme } = fr
  const days = stats.calendar.days
  const n = days.length
  if (!n) return
  const s = stats.calendar.longestStreak
  const startIdx = s.start ? days.findIndex((d) => d.date === s.start) : -1
  const endIdx = s.end ? days.findIndex((d) => d.date === s.end) : -1
  const cols = Math.min(n, Math.floor(rect.w / Math.max(3, fr.f(9))))
  const per = n / cols
  const pitch = rect.w / cols
  for (let i = 0; i < cols; i++) {
    const lo = Math.floor(i * per)
    const hi = Math.max(lo + 1, Math.floor((i + 1) * per))
    let lvl = 0
    let inStreak = false
    for (let k = lo; k < hi && k < n; k++) {
      lvl = Math.max(lvl, days[k]?.level ?? 0)
      if (startIdx >= 0 && k >= startIdx && k <= endIdx) inStreak = true
    }
    const h = rect.h
    const color = inStreak ? theme.accent : (theme.heat[Math.min(lvl, 2)] ?? theme.cardBorder)
    fillRoundRect(env.ctx, { x: rect.x + i * pitch + pitch * 0.12, y: rect.y + (inStreak ? 0 : h * 0.22), w: pitch * 0.76, h: inStreak ? h : h * 0.56 }, pitch * 0.3, color)
  }
}

const span = (s: StreakInfo): string => (s.start && s.end ? `${formatShortDate(s.start)} → ${formatShortDate(s.end)}` : 'Your next contribution starts a streak')

export function drawStreak(env: RenderEnv, stats: WrappedStats, L: Layout): void {
  const fr = beginFrame(env, stats, L)
  const { body, f, theme } = fr
  const cal = stats.calendar
  const best = cal.longestStreak
  const cur = cal.currentStreak
  const q = cal.quietestStretch
  const lit = best.days > 0
  const quiet = !lit
    ? 'A blank canvas. Your first contribution starts the story.'
    : q.days > 0
      ? `Quietest stretch: ${formatNumber(q.days)} ${plural(q.days, 'day')} (${span(q)}). Touch grass, respect.`
      : 'No quiet stretch at all. Not one.'
  const text = (x: number, y: number, w: number, numSize: number): number => {
    eyebrow(fr, 'Longest streak', x, y + f(12), w)
    const num = drawBigNumber(env, best.days, x, y + f(40) + numSize * 0.78, { size: numSize, weight: 800, gradient: true, tabular: false, maxWidth: w * 0.6 })
    drawText(env, plural(best.days, 'day'), x + num.rect.w + f(18), num.baseline, { size: f(46), weight: 650, color: theme.text }, { maxWidth: Math.max(f(60), w - num.rect.w - f(18)) })
    drawText(env, span(best), x, num.baseline + numSize * 0.17 + f(30), { size: f(34), weight: 600, color: theme.textMuted }, { maxWidth: w, minSize: f(20) })
    return num.baseline + numSize * 0.17 + f(50)
  }
  const chips = (x: number, y: number, size: number): void => {
    drawChip(env, cur.days > 0 ? `Current streak · ${formatNumber(cur.days)} ${plural(cur.days, 'day')}` : 'Current streak · starts today', x, y, { size, dot: theme.accent, weight: 600, maxWidth: body.w })
  }
  const aside = (x: number, y: number, w: number, size: number): void => {
    caption(fr, 'Plot twist', x, y, { size: size * 0.8 })
    drawTextBlock(env, quiet, { x, y: y + size * 0.9, w, h: size * 3.4 }, { size, weight: 520, color: theme.textMuted }, { maxLines: 3, minSize: size * 0.7, lineHeight: 1.3 })
  }
  if (fr.landscape) {
    const flameW = body.w * 0.3
    const lw = body.w - flameW - f(30)
    text(body.x, body.y + f(4), lw, f(150))
    drawFlame(fr, { x: body.x + body.w - flameW, y: body.y, w: flameW, h: body.h }, lit)
    const asideH = f(78)
    aside(body.x, body.y + body.h - asideH, lw, f(21))
    chips(body.x, body.y + body.h - asideH - f(22) * 1.8 - f(26), f(22))
    return
  }
  const sq = L.orientation === 'square'
  const flameH = body.h * (sq ? 0.5 : 0.46)
  text(body.x, body.y, body.w * 0.5, f(sq ? 190 : 230))
  drawFlame(fr, { x: body.x + body.w * 0.46, y: body.y, w: body.w * 0.54, h: flameH }, lit)
  const chipSize = f(26)
  const chipsY = body.y + flameH + f(18)
  chips(body.x, chipsY, chipSize)
  const tlH = f(sq ? 30 : 44)
  const asideSize = f(sq ? 28 : 36)
  const stackH = asideSize * 4.3 + f(40) + f(26) + tlH
  const stackTop = chipsY + chipSize * 1.8
  const y0 = stackTop + Math.max(f(20), (body.y + body.h - stackTop - stackH) / 2)
  aside(body.x, y0, body.w, asideSize)
  const tlY = y0 + asideSize * 4.3 + f(40) + f(26)
  caption(fr, `${stats.year} at a glance`, body.x, tlY - f(26), { size: f(22) })
  timeline(fr, { x: body.x, y: tlY, w: body.w, h: tlH })
}

export function streakAlt(stats: WrappedStats): string {
  const b = stats.calendar.longestStreak
  const base = `Longest contribution streak for @${stats.username} in ${stats.year}: ${formatNumber(b.days)} ${plural(b.days, 'day')}`
  const dates = b.start && b.end ? ` from ${formatShortDate(b.start)} to ${formatShortDate(b.end)}` : ''
  return `${base}${dates}. Current streak: ${formatNumber(stats.calendar.currentStreak.days)} days.`
}
