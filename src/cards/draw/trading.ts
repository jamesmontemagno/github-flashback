import { type Layout, type Rect, type RenderEnv, drawAvatar, drawChip, drawGlow, drawText, drawTextBlock, fillRoundRect, insetRect, isAnalogPrint, roundRect, withAlpha } from '../../render/index.ts'
import { hashSeed } from '../../util/rng.ts'
import type { Stat, WrappedStats } from '../../stats/types.ts'
import { cachedAvatar } from '../assets.ts'
import { drawArchetypeArt } from './archetypeArt.ts'
import { type Frame, beginFrame, caption, drawRankRows, eyebrow, formatStatNumber } from './kit.ts'

export type Rarity = 'Common' | 'Uncommon' | 'Rare' | 'Epic' | 'Legendary'

/** Rarity from contribution volume only: no invented percentiles. */
export function rarityFor(total: number): Rarity {
  if (total < 100) return 'Common'
  if (total < 500) return 'Uncommon'
  if (total < 1500) return 'Rare'
  if (total < 3000) return 'Epic'
  return 'Legendary'
}

/** GitHub user ID with the Flashback year, e.g. "No. 583231-2026". */
export function serialFor(login: string, year: number, userId?: number): string {
  if (typeof userId === 'number' && Number.isSafeInteger(userId) && userId > 0) return `No. ${userId}-${year}`
  // Saved Flashback exports from before user IDs were collected still get a stable serial.
  const n = hashSeed(`${login}-${year}`) % 10000
  return `No. ${String(n).padStart(4, '0')}-${year}`
}

/** 0..1 on a log scale so a quiet profile still shows a bar and a huge one doesn't pin the end. */
export function statFill(value: number, ceiling: number): number {
  if (value <= 0) return 0
  return Math.min(1, Math.max(0.06, Math.log10(value + 1) / Math.log10(ceiling + 1)))
}

function tradingStats({ totals, calendar }: WrappedStats) {
  const streak: Stat<number> = { value: calendar.longestStreak.days, provenance: calendar.source === 'search-fallback' ? 'estimated' : 'exact' }
  return [
    { label: 'Commits', short: 'COMMITS', stat: totals.commits, ceiling: 5000 },
    { label: 'Pull requests', short: 'PULL REQS', stat: totals.pullRequests, ceiling: 500 },
    { label: 'Reviews', short: 'REVIEWS', stat: totals.reviews, ceiling: 500 },
    { label: 'Longest streak', short: 'STREAK', stat: streak, ceiling: 365 },
  ].map(({ label, short, stat, ceiling }) => ({
    label, short, value: formatStatNumber(stat), frac: stat.provenance === 'unavailable' ? 0 : statFill(stat.value, ceiling),
  }))
}

function cardBody(fr: Frame, rect: Rect, compact: boolean): void {
  const { env, stats, theme } = fr
  const { ctx } = env
  const k = rect.w / 600
  const rarity = rarityFor(stats.calendar.total)
  // foil border
  const foil = ctx.createConicGradient ? ctx.createConicGradient(Math.PI * 0.25, rect.x + rect.w / 2, rect.y + rect.h / 2) : ctx.createLinearGradient(rect.x, rect.y, rect.x + rect.w, rect.y + rect.h)
  const cols = [theme.chart[0], theme.chart[1], theme.chart[2], theme.chart[3], theme.chart[4], theme.chart[0]].map((c, i) => c ?? theme.chart[i % theme.chart.length] ?? theme.accent)
  cols.forEach((c, i) => foil.addColorStop(i / (cols.length - 1), c))
  const R = 34 * k
  const bw = 12 * k
  ctx.save()
  ctx.shadowColor = withAlpha('#000000', theme.dark ? 0.55 : 0.25)
  ctx.shadowBlur = 50 * k
  ctx.shadowOffsetY = 18 * k
  fillRoundRect(ctx, rect, R, foil)
  ctx.restore()
  const inner: Rect = { x: rect.x + bw, y: rect.y + bw, w: rect.w - bw * 2, h: rect.h - bw * 2 }
  fillRoundRect(ctx, inner, R - bw * 0.6, theme.id === 'sunset' ? theme.card : theme.dark ? '#0d1117' : '#FFFFFF')
  const pad = 30 * k
  const x = inner.x + pad
  const w = inner.w - pad * 2
  // header
  const name = stats.profile.name?.trim() || stats.profile.login
  const chip = drawChip(env, rarity, inner.x + inner.w - pad, inner.y + pad * 0.9, { size: 17 * k, align: 'right', dot: theme.accent, weight: 700 })
  drawText(env, name, x, inner.y + pad * 0.9 + 22 * k, { size: 38 * k, weight: 800, baseline: 'middle' }, { maxWidth: w - chip.w - 16 * k, minSize: 20 * k })
  drawText(env, `@${stats.username}`, x, inner.y + pad * 0.9 + 58 * k, { size: 23 * k, weight: 560, family: 'mono', color: theme.textMuted, baseline: 'middle' }, { maxWidth: w, minSize: 12 * k })
  // art window
  const art: Rect = { x, y: inner.y + 120 * k, w, h: (compact ? 440 : 300) * k }
  ctx.save()
  ctx.beginPath()
  roundRect(ctx, art.x, art.y, art.w, art.h, 22 * k)
  ctx.clip()
  const g = ctx.createLinearGradient(0, art.y, 0, art.y + art.h)
  g.addColorStop(0, withAlpha(theme.accent, theme.dark ? 0.28 : 0.2))
  g.addColorStop(1, withAlpha(theme.chart[2] ?? theme.accent, theme.dark ? 0.16 : 0.1))
  ctx.fillStyle = g
  ctx.fillRect(art.x, art.y, art.w, art.h)
  ctx.globalAlpha = 0.55
  drawArchetypeArt(fr, stats.archetype.id, { x: art.x + art.w * 0.05, y: art.y + art.h * 0.06, w: art.w * 0.9, h: art.h * 0.88 }, theme.accent)
  ctx.globalAlpha = 1
  drawGlow(env, art.x + art.w / 2, art.y + art.h / 2, art.h * 0.5, theme.accent, 0.35)
  ctx.restore()
  drawAvatar(env, cachedAvatar(stats.profile.avatarUrl), art.x + art.w / 2, art.y + art.h / 2, art.h * 0.3, { ring: true, ringColor: theme.accent, monogram: name })
  ctx.lineWidth = 2 * k
  ctx.strokeStyle = withAlpha(theme.text, 0.18)
  ctx.beginPath()
  roundRect(ctx, art.x, art.y, art.w, art.h, 22 * k)
  ctx.stroke()
  // class
  const cy = art.y + art.h + 34 * k
  caption(fr, 'Class', x, cy, { size: 19 * k })
  drawText(env, stats.archetype.title, x, cy + 36 * k, { size: 36 * k, weight: 780, baseline: 'middle' }, { maxWidth: w, minSize: 18 * k })
  if (compact) {
    drawFooter(fr, inner, x, w, pad, k)
    return
  }
  // stat bars
  const rows = tradingStats(stats)
  const top = cy + 78 * k
  const rowH = 44 * k
  rows.forEach(({ short, value, frac }, i) => {
    const y = top + i * rowH
    drawText(env, short, x, y + rowH / 2, { size: 19 * k, weight: 650, family: 'mono', color: theme.textMuted, baseline: 'middle' })
    const bx = x + 150 * k
    const valW = 90 * k
    const bwid = x + w - valW - bx - 14 * k
    fillRoundRect(ctx, { x: bx, y: y + rowH / 2 - 8 * k, w: bwid, h: 16 * k }, 8 * k, withAlpha(theme.text, 0.1))
    const fillW = Math.max(16 * k, bwid * frac)
    if (frac > 0) fillRoundRect(ctx, { x: bx, y: y + rowH / 2 - 8 * k, w: fillW, h: 16 * k }, 8 * k, theme.chart[i % theme.chart.length] ?? theme.accent)
    drawText(env, value, x + w, y + rowH / 2, { size: 26 * k, weight: 750, align: 'right', baseline: 'middle' }, { maxWidth: valW, minSize: 12 * k })
  })
  drawFooter(fr, inner, x, w, pad, k)
}

function drawFooter(fr: Frame, inner: Rect, x: number, w: number, pad: number, k: number): void {
  const { env, stats, theme } = fr
  const { ctx } = env
  const fy = inner.y + inner.h - pad * 0.8
  ctx.fillStyle = withAlpha(theme.text, 0.12)
  ctx.fillRect(x, fy - 34 * k, w, Math.max(1, 1.5 * k))
  const since = new Date(stats.profile.createdAt).getUTCFullYear()
  drawText(env, Number.isFinite(since) ? `Since ${since}` : `Year in review ${stats.year}`, x, fy - 6 * k, { size: 22 * k, weight: 650, baseline: 'middle' })
  drawText(env, serialFor(stats.username, stats.year, stats.profile.id), x + w, fy - 6 * k, { size: 19 * k, weight: 600, family: 'mono', color: theme.textMuted, align: 'right', baseline: 'middle' }, { maxWidth: w * 0.6 })
}

export function drawTrading(env: RenderEnv, stats: WrappedStats, L: Layout): void {
  if (L.orientation === 'landscape') {
    drawTradingLandscape(env, stats, L)
    return
  }
  const fr = beginFrame(env, stats, L, { dots: 0.5, glow: 1.2 })
  const { body, theme } = fr
  const ratio = 5 / 7
  const availH = body.h
  const availW = body.w
  const h = Math.min(availH, (L.orientation === 'portrait' || L.tall ? availW * 0.92 : availW * 0.8) / ratio)
  const w = h * ratio
  const rect: Rect = { x: body.x + (body.w - w) / 2, y: body.y + (body.h - h) / 2, w, h }
  drawGhosts(env, rect, theme)
  cardBody(fr, rect, false)
}

function drawGhosts(env: RenderEnv, rect: Rect, theme: Frame['theme']): void {
  const { ctx } = env
  for (const rot of [-0.1, 0.1]) {
    ctx.save()
    ctx.translate(rect.x + rect.w / 2, rect.y + rect.h / 2)
    ctx.rotate(rot)
    ctx.globalAlpha = 0.5
    fillRoundRect(ctx, { x: -rect.w / 2, y: -rect.h / 2, w: rect.w, h: rect.h }, 34 * (rect.w / 600), theme.card)
    ctx.lineWidth = 2
    ctx.strokeStyle = theme.cardBorder
    ctx.beginPath()
    roundRect(ctx, -rect.w / 2, -rect.h / 2, rect.w, rect.h, 34 * (rect.w / 600))
    ctx.stroke()
    ctx.restore()
  }
}

/** Landscape: the card runs the full height on the left, brand + archetype + stat bars fill the right column. */
function drawTradingLandscape(env: RenderEnv, stats: WrappedStats, L: Layout): void {
  const safe = isAnalogPrint(env.theme) ? insetRect(L.safe, { top: 63, bottom: 61 }) : L.safe
  const h = safe.h
  const w = (h * 5) / 7
  const rect: Rect = { x: safe.x + h * 0.06, y: safe.y, w, h }
  const colX = rect.x + w + h * 0.13
  const column = { x: colX, w: safe.x + safe.w - colX }
  const fr = beginFrame(env, stats, L, { dots: 0.5, glow: 1.2, column })
  const { body, f, theme } = fr
  drawGhosts(env, rect, theme)
  cardBody(fr, rect, true)
  const rarity = rarityFor(stats.calendar.total)
  eyebrow(fr, 'Developer card', body.x, body.y + f(10), body.w)
  drawChip(env, rarity, body.x + body.w, body.y - f(6), { size: f(22), align: 'right', dot: theme.accent, weight: 700 })
  const tb = drawTextBlock(env, stats.archetype.title, { x: body.x, y: body.y + f(34), w: body.w, h: f(130) }, { size: f(64), weight: 800 }, { lineHeight: 1.04, maxLines: 2, minSize: f(36) })
  const rows = tradingStats(stats).map((r, i) => ({ ...r, color: theme.chart[i % theme.chart.length] ?? theme.accent }))
  const top = Math.max(tb.rect.y + tb.rect.h, body.y + f(34) + f(64)) + f(10)
  drawRankRows(fr, rows, { x: body.x, y: top, w: body.w, h: body.y + body.h - top })
}

export function tradingAlt(stats: WrappedStats): string {
  const [commits, prs, reviews, streak] = tradingStats(stats)
  return `Developer trading card for @${stats.username}, ${stats.year}: ${stats.archetype.title}, ${rarityFor(stats.calendar.total)} rarity. ${commits.value} commits, ${prs.value} pull requests, ${reviews.value} reviews, and a longest streak of ${streak.value} days.`
}
