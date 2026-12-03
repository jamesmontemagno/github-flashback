import { type Layout, type Rect, type RenderEnv, drawBigNumber, drawDonut, drawText, formatNumber, splitRect, withAlpha } from '../../render/index.ts'
import { formatPercent } from '../../stats/format.ts'
import type { LanguageShare, WrappedStats } from '../../stats/types.ts'
import { type Frame, type RankRow, beginFrame, caption, drawRankRows, eyebrow } from './kit.ts'

function shown(stats: WrappedStats): { top: LanguageShare | null; list: LanguageShare[] } {
  const real = stats.languages.filter((l) => l.name !== 'Other')
  return { top: real[0] ?? null, list: stats.languages }
}

const pct = (share: number): string => (share > 0 && share < 0.01 ? '<1%' : `${Math.round(share * 100)}%`)

function rows(fr: Frame, list: LanguageShare[], max: number): RankRow[] {
  if (!list.length) return ghostRows(fr)
  const top = Math.max(...list.map((l) => l.share), 0.0001)
  return list.slice(0, max).map((l) => ({ label: l.name, value: pct(l.share), frac: l.share / top, color: l.color || fr.theme.accent }))
}

function ghostRows(fr: Frame): RankRow[] {
  return [1, 2, 3].map((n, i) => ({ label: `Language #${n}`, value: '—', frac: 0.5 - i * 0.14, color: fr.theme.chart[i % fr.theme.chart.length] ?? fr.theme.accent }))
}

function donut(fr: Frame, list: LanguageShare[], cx: number, cy: number, r: number): void {
  const { env, theme, f } = fr
  const thickness = r * 0.3
  if (!list.length) {
    // designed empty state: ghosted multi-colour ring with a code glyph
    const ghost = [0.34, 0.26, 0.2, 0.2].map((value, i) => ({ value, color: withAlpha(theme.chart[i % theme.chart.length] ?? theme.accent, 0.28) }))
    drawDonut(env, ghost, cx, cy, r, { thickness, gap: 0.03 })
    drawText(env, '</>', cx, cy - r * 0.04, { size: r * 0.42, weight: 700, family: 'mono', align: 'center', baseline: 'middle', color: theme.textMuted })
    caption(fr, 'no languages yet', cx, cy + r * 0.34, { size: Math.min(f(20), r * 0.12), align: 'center' })
    return
  }
  drawDonut(env, list.map((l) => ({ value: l.share, color: l.color || theme.accent })), cx, cy, r, { thickness, gap: 0.012 })
  const n = list.filter((l) => l.name !== 'Other').length
  drawText(env, formatNumber(n), cx, cy - r * 0.04, { size: r * 0.5, weight: 800, align: 'center', baseline: 'middle' })
  caption(fr, n === 1 ? 'language' : 'languages', cx, cy + r * 0.36, { size: Math.min(f(20), r * 0.12), align: 'center' })
}

export function drawLanguages(env: RenderEnv, stats: WrappedStats, L: Layout): void {
  const fr = beginFrame(env, stats, L)
  const { body, f, theme } = fr
  const { top, list } = shown(stats)
  const heroName = top?.name ?? 'No languages yet'
  const heroPct = top ? Math.round(top.share * 100) : 0
  const hero = (x: number, y: number, w: number, nameSize: number, numSize: number): number => {
    eyebrow(fr, 'Your top language', x, y + f(12), w)
    const ny = y + f(44) + nameSize
    const t = drawText(env, heroName, x, ny, { size: nameSize, weight: 780, color: top ? theme.text : theme.textMuted }, { maxWidth: w, minSize: nameSize * 0.45 })
    const base = ny + f(26) + numSize * 0.9
    const num = drawBigNumber(env, heroPct, x, base, { size: numSize, weight: 800, gradient: true, tabular: false, unit: '%', maxWidth: w - f(10) })
    void t
    const msg = top ? 'of your repos, by language' : 'Push some code and this fills in'
    drawText(env, msg,     x, num.baseline + f(40), { size: f(32), weight: 560, color: theme.textMuted }, { maxWidth: w, minSize: f(22) })
    return num.baseline + f(54)
  }
  if (fr.landscape) {
    const [left, right] = splitRect(body, [0.38, 0.62], f(30), 'x') as [Rect, Rect]
    hero(left.x, left.y + f(20), left.w, f(86), f(150))
    const r = Math.min(right.h * 0.46, right.w * 0.3)
    donut(fr, list, right.x + r, right.y + right.h / 2, r)
    const lx = right.x + r * 2 + f(40)
    drawRankRows(fr, rows(fr, list, 5), { x: lx, y: right.y + f(10), w: right.x + right.w - lx, h: right.h - f(20) })
    return
  }
  const sq = L.orientation === 'square'
  const bottom = hero(body.x, body.y, body.w, f(sq ? 96 : 120), f(sq ? 170 : 210))
  const rest: Rect = { x: body.x, y: bottom + f(14), w: body.w, h: body.y + body.h - bottom - f(14) }
  if (sq) {
    const r = Math.min(rest.h * 0.48, rest.w * 0.24)
    donut(fr, list, rest.x + r, rest.y + rest.h / 2, r)
    const lx = rest.x + r * 2 + f(34)
    drawRankRows(fr, rows(fr, list, 5), { x: lx, y: rest.y, w: rest.x + rest.w - lx, h: rest.h })
  } else {
    const dh = rest.h * 0.5
    const r = Math.min(dh / 2, rest.w * 0.34)
    donut(fr, list, rest.x + rest.w / 2, rest.y + dh / 2, r)
    drawRankRows(fr, rows(fr, list, L.tall ? 5 : 5), { x: rest.x, y: rest.y + dh + f(24), w: rest.w, h: rest.h - dh - f(24) })
  }
}

export function languagesAlt(stats: WrappedStats): string {
  const real = stats.languages.filter((l) => l.name !== 'Other')
  if (!real.length) return `Top languages for @${stats.username} in ${stats.year}: no language data yet.`
  const parts = real.slice(0, 5).map((l) => `${l.name} ${formatPercent(l.share)}`)
  return `Top languages for @${stats.username} in ${stats.year}: ${parts.join(', ')}. Top language: ${real[0]?.name}.`
}
