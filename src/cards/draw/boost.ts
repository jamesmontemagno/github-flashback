import { accents, green } from '../../brand/colors.ts'
import { type Layout, type Rect, type RenderEnv, type Theme, drawBigNumber, drawChip, drawText, drawTextBlock, fillRoundRect, formatNumber, measureText, splitRect, withAlpha } from '../../render/index.ts'
import { plural } from '../../stats/format.ts'
import type { WrappedStats } from '../../stats/types.ts'
import { type BoostModel, boostModel } from '../mediaModel.ts'
import { type Frame, type RankRow, beginFrame, drawRankRows, eyebrow, panel, tileHeader } from './kit.ts'

/** Semantic diff colours, independent of the theme accent so added/removed always read as green/red. */
export const addedColor = (theme: Theme): string => (theme.dark ? green[4] : green[5])
export const removedColor = (theme: Theme): string => (theme.dark ? accents.red.main : accents.red.deep)
const reviewColors = (theme: Theme): [string, string, string] => [addedColor(theme), theme.dark ? accents.orange.soft : accents.orange.deep, theme.dark ? accents.blue.main : accents.blue.deep]

const signedNumber = (n: number, sign: '+' | '−'): string => `${sign}${formatNumber(n)}`

interface Box {
  pad: number
  size: number
  /** Content area under the tile header. */
  inner: Rect
}

function box(fr: Frame, rect: Rect): Box {
  const pad = Math.min(fr.f(26), rect.h * 0.11, rect.w * 0.07)
  const size = Math.min(fr.f(21), rect.h * 0.095)
  const top = rect.y + pad + size * 1.9
  return { pad, size, inner: { x: rect.x + pad, y: top, w: rect.w - pad * 2, h: Math.max(0, rect.y + rect.h - pad - top) } }
}

/** Big number with a muted label, vertically centred in the tile. */
function statTile(fr: Frame, rect: Rect, value: number, label: string, aside: string | null, hero: boolean, dot: string): void {
  const { env, theme, f } = fr
  panel(fr, rect)
  const pad = Math.min(f(26), rect.h * 0.14, rect.w * 0.07)
  const w = rect.w - pad * 2
  const size = Math.min(f(96), (rect.h - pad * 2) * 0.52)
  const labelSize = Math.min(f(25), (rect.h - pad * 2) * 0.22)
  const block = size * 0.72 + labelSize * 1.5
  const top = rect.y + (rect.h - block) / 2
  const num = drawBigNumber(env, value, rect.x + pad, top + size * 0.72, { size, weight: 800, gradient: hero, tabular: false, maxWidth: aside ? w * 0.72 : w })
  if (aside) {
    const room = w - num.rect.w - f(16)
    const aw = measureText(env, aside, { size: labelSize, weight: 600 })
    if (aw <= room) drawText(env, aside, rect.x + rect.w - pad, num.baseline, { size: labelSize, weight: 600, color: theme.textMuted, align: 'right' })
  }
  const ly = num.baseline + labelSize * 1.15
  env.ctx.fillStyle = dot
  env.ctx.beginPath()
  env.ctx.arc(rect.x + pad + labelSize * 0.28, ly, labelSize * 0.28, 0, Math.PI * 2)
  env.ctx.fill()
  drawText(env, label, rect.x + pad + labelSize * 0.9, ly, { size: labelSize, weight: 600, color: theme.textMuted, baseline: 'middle' }, { maxWidth: w - labelSize * 0.9, minSize: labelSize * 0.7 })
}

function linesTile(fr: Frame, rect: Rect, lines: NonNullable<BoostModel['lines']>): void {
  const { env, theme, f } = fr
  const { ctx } = env
  panel(fr, rect)
  const { pad, size, inner } = box(fr, rect)
  const { added, deleted } = lines
  const net = added !== null && deleted !== null ? added - deleted : null
  tileHeader(fr, rect, pad, size, 'Lines of code', net === null ? '' : `Net ${net < 0 ? '−' : '+'}${formatNumber(Math.abs(net))}`, theme.accent)
  const plus = addedColor(theme)
  const minus = removedColor(theme)
  const valueSize = Math.min(f(54), inner.h * 0.3)
  const capSize = Math.min(f(20), inner.h * 0.11)
  const barH = Math.min(f(34), inner.h * 0.2)
  const block = valueSize + capSize * 1.9 + barH + f(14)
  const y0 = inner.y + Math.max(0, (inner.h - block) / 2)
  const half = inner.w / 2
  const cx = inner.x + half
  const cap = (text: string, x: number, align: 'left' | 'right', color: string): void => {
    drawText(env, text.toUpperCase(), x, y0 + valueSize + capSize * 0.95, { size: capSize, weight: 600, family: 'mono', color, align, baseline: 'middle' }, { maxWidth: half - f(8), minSize: capSize * 0.7 })
  }
  if (deleted !== null) {
    drawText(env, signedNumber(deleted, '−'), inner.x, y0 + valueSize * 0.82, { size: valueSize, weight: 800, color: minus }, { maxWidth: half - f(10), minSize: valueSize * 0.5 })
    cap('removed', inner.x, 'left', theme.textMuted)
  }
  if (added !== null) {
    drawText(env, signedNumber(added, '+'), inner.x + inner.w, y0 + valueSize * 0.82, { size: valueSize, weight: 800, color: plus, align: 'right' }, { maxWidth: half - f(10), minSize: valueSize * 0.5 })
    cap('added', inner.x + inner.w, 'right', theme.textMuted)
  }
  const by = y0 + valueSize + capSize * 1.9 + f(14)
  const scale = Math.max(added ?? 0, deleted ?? 0, 1)
  fillRoundRect(ctx, { x: inner.x, y: by, w: inner.w, h: barH }, barH / 2, withAlpha(theme.text, theme.dark ? 0.1 : 0.08))
  const minSeg = barH * 0.55
  const seg = (v: number | null): number => (v === null || v <= 0 ? 0 : Math.max(minSeg, (v / scale) * half))
  const lw = seg(deleted)
  const rw = seg(added)
  const r = barH / 2
  if (lw > 0) fillRoundRect(ctx, { x: cx - lw, y: by, w: lw, h: barH }, [r, 0, 0, r], minus)
  if (rw > 0) fillRoundRect(ctx, { x: cx, y: by, w: rw, h: barH }, [0, r, r, 0], plus)
  ctx.fillStyle = theme.text
  ctx.globalAlpha = 0.85
  ctx.fillRect(cx - Math.max(1, f(1.5)), by - barH * 0.2, Math.max(2, f(3)), barH * 1.4)
  ctx.globalAlpha = 1
}

function prTile(fr: Frame, rect: Rect, pr: NonNullable<BoostModel['pr']>): void {
  const { env, theme, f } = fr
  panel(fr, rect)
  const { pad, size, inner } = box(fr, rect)
  tileHeader(fr, rect, pad, size, 'Biggest pull request', '', theme.accent)
  const runSize = Math.min(f(25), inner.h * 0.13)
  const repoSize = Math.min(f(26), inner.h * 0.13)
  const gap = Math.min(f(12), inner.h * 0.05)
  const titleRect: Rect = { x: inner.x, y: inner.y, w: inner.w, h: Math.max(0, inner.h - (pr.repo ? repoSize * 1.4 + gap : 0) - runSize * 1.5 - gap) }
  drawTextBlock(env, pr.title, titleRect, { size: Math.min(f(46), titleRect.h * 0.5), weight: 760 }, { maxLines: 3, minSize: Math.min(f(22), titleRect.h * 0.3), lineHeight: 1.12 })
  if (pr.repo) drawText(env, pr.repo, inner.x, inner.y + inner.h - runSize * 1.5 - gap - repoSize * 0.45, { size: repoSize, weight: 600, family: 'mono', color: theme.textMuted, baseline: 'middle' }, { maxWidth: inner.w, minSize: repoSize * 0.7 })
  const runs = [
    { text: signedNumber(pr.additions, '+'), color: addedColor(theme) },
    { text: signedNumber(pr.deletions, '−'), color: removedColor(theme) },
    ...(pr.changedFiles > 0 ? [{ text: `${formatNumber(pr.changedFiles)} ${plural(pr.changedFiles, 'file')}`, color: theme.textMuted }] : []),
  ]
  const spacing = runSize * 0.8
  const widthAt = (s: number): number => runs.reduce((sum, r) => sum + measureText(env, r.text, { size: s, weight: 700 }), 0) + spacing * (runs.length - 1) * (s / runSize)
  const fitted = widthAt(runSize) > inner.w ? runSize * (inner.w / widthAt(runSize)) : runSize
  let x = inner.x
  const y = inner.y + inner.h - fitted * 0.5
  for (const r of runs) {
    const t = drawText(env, r.text, x, y, { size: fitted, weight: 700, color: r.color, baseline: 'middle' })
    x += t.width + spacing * (fitted / runSize)
  }
}

function reviewsTile(fr: Frame, rect: Rect, rv: NonNullable<BoostModel['reviews']>): void {
  const { theme } = fr
  panel(fr, rect)
  const { pad, size, inner } = box(fr, rect)
  tileHeader(fr, rect, pad, size, 'Reviews', `${formatNumber(rv.total)} total`, theme.accent)
  const [c0, c1, c2] = reviewColors(theme)
  const entries: [string, number | null, string][] = [
    ['Approved', rv.approved, c0],
    ['Changes requested', rv.changesRequested, c1],
    ['Commented', rv.commented, c2],
  ]
  const present = entries.filter((e): e is [string, number, string] => e[1] !== null)
  const top = Math.max(...present.map((e) => e[1]), 1)
  const rows: RankRow[] = present.map(([label, value, color]) => ({ label, value: formatNumber(value), frac: value / top, color }))
  drawRankRows(fr, rows, inner)
}

interface RowSpec {
  /** Tiles left to right with their width weights. */
  tiles: { w: number; draw: (rect: Rect) => void }[]
  min: number
  max: number
  weight: number
}

/** Heights for the rows: every row gets its minimum, then the rest is shared by weight up to each row's cap. */
export function allocateHeights(avail: number, specs: readonly { min: number; max: number; weight: number }[]): number[] {
  const heights = specs.map((s) => s.min)
  const base = heights.reduce((a, b) => a + b, 0)
  if (base <= 0) return heights
  if (avail <= base) return heights.map((h) => (h * Math.max(0, avail)) / base)
  let extra = avail - base
  const open = new Set(specs.map((_, i) => i))
  while (extra > 0.5 && open.size > 0) {
    const totalWeight = [...open].reduce((a, i) => a + (specs[i]?.weight ?? 0), 0)
    let used = 0
    for (const i of [...open]) {
      const s = specs[i]
      if (!s) continue
      const room = s.max - (heights[i] ?? 0)
      const take = Math.min((extra * s.weight) / totalWeight, Math.max(0, room))
      heights[i] = (heights[i] ?? 0) + take
      used += take
      if (room - take <= 0.01) open.delete(i)
    }
    extra -= used
    if (used < 0.01) break
  }
  return heights
}

export function drawBoost(env: RenderEnv, stats: WrappedStats, L: Layout): void {
  const fr = beginFrame(env, stats, L)
  const { body, f, theme } = fr
  const m = boostModel(stats)
  eyebrow(fr, 'The exact numbers', body.x, body.y + f(12), body.w * 0.7)
  drawChip(env, 'Boost', body.x + body.w, body.y - f(2), { size: f(22), align: 'right', dot: theme.accent, weight: 650 })
  const area: Rect = { x: body.x, y: body.y + f(64), w: body.w, h: Math.max(0, body.h - f(64)) }
  if (!m || m.sections === 0) {
    panel(fr, { x: area.x, y: area.y, w: area.w, h: Math.min(area.h, f(300)) })
    drawTextBlock(env, 'Private contributions, lines of code, your biggest pull request and review outcomes show up here in Boost mode.', { x: area.x + f(32), y: area.y + f(32), w: area.w - f(64), h: Math.min(area.h, f(300)) - f(64) }, { size: f(40), weight: 650, color: theme.textMuted }, { maxLines: 4, minSize: f(24), valign: 'middle' })
    return
  }
  const stat = (value: number, label: string, aside: string | null, hero: boolean, dot: string) => ({ w: 1, draw: (r: Rect) => statTile(fr, r, value, label, aside, hero, dot) })
  const stats3 = [
    m.privateContributions !== null ? stat(m.privateContributions, 'private contributions', null, true, theme.accent) : null,
    m.reactions !== null ? stat(m.reactions, 'reactions received', null, false, addedColor(theme)) : null,
    m.discussions
      ? m.discussions.answered
        ? stat(m.discussions.answered, 'discussions answered', m.discussions.started ? `${formatNumber(m.discussions.started)} started` : null, false, reviewColors(theme)[2])
        : stat(m.discussions.started ?? 0, 'discussions started', null, false, reviewColors(theme)[2])
      : null,
  ].filter((t): t is NonNullable<typeof t> => t !== null)
  const linesT = m.lines ? { w: 1.15, draw: (r: Rect) => linesTile(fr, r, m.lines as NonNullable<BoostModel['lines']>) } : null
  const prT = m.pr ? { w: 1.05, draw: (r: Rect) => prTile(fr, r, m.pr as NonNullable<BoostModel['pr']>) } : null
  const reviewsT = m.reviews ? { w: 0.9, draw: (r: Rect) => reviewsTile(fr, r, m.reviews as NonNullable<BoostModel['reviews']>) } : null
  const present = <T>(...xs: (T | null)[]): T[] => xs.filter((x): x is T => x !== null)
  const sq = L.orientation === 'square'
  const rows: RowSpec[] = fr.landscape
    ? [
        { tiles: stats3, min: f(118), max: f(190), weight: 1 },
        { tiles: present(linesT, prT, reviewsT), min: f(230), max: f(420), weight: 2.3 },
      ]
    : sq
      ? [
          { tiles: stats3, min: f(140), max: f(230), weight: 1 },
          { tiles: present(linesT), min: f(160), max: f(280), weight: 1 },
          { tiles: present(prT, reviewsT), min: f(240), max: f(380), weight: 1.6 },
        ]
      : [
          { tiles: stats3, min: f(150), max: f(250), weight: 1 },
          { tiles: present(linesT), min: f(170), max: f(300), weight: 1 },
          { tiles: present(prT), min: f(210), max: f(380), weight: 1.35 },
          { tiles: present(reviewsT), min: f(190), max: f(330), weight: 1.2 },
        ]
  const live = rows.filter((r) => r.tiles.length > 0)
  const gap = f(L.tall ? 22 : 18)
  const heights = allocateHeights(area.h - gap * Math.max(0, live.length - 1), live)
  let y = area.y
  live.forEach((row, i) => {
    const h = heights[i] ?? 0
    const cols = splitRect({ x: area.x, y, w: area.w, h }, row.tiles.map((t) => t.w), gap, 'x')
    row.tiles.forEach((t, k) => {
      const r = cols[k]
      if (r) t.draw(r)
    })
    y += h + gap
  })
}

export function boostAlt(stats: WrappedStats): string {
  const m = boostModel(stats)
  if (!m || m.sections === 0) return `The exact numbers for @${stats.username} in ${stats.year}: available in Boost mode.`
  const parts: string[] = []
  if (m.privateContributions !== null) parts.push(`${formatNumber(m.privateContributions)} private contributions`)
  if (m.lines) {
    const a = m.lines.added !== null ? `${formatNumber(m.lines.added)} lines added` : ''
    const d = m.lines.deleted !== null ? `${formatNumber(m.lines.deleted)} lines removed` : ''
    parts.push([a, d].filter(Boolean).join(' and '))
  }
  if (m.pr) parts.push(`biggest pull request “${m.pr.title}”${m.pr.repo ? ` in ${m.pr.repo}` : ''}, +${formatNumber(m.pr.additions)} −${formatNumber(m.pr.deletions)}${m.pr.changedFiles ? ` across ${formatNumber(m.pr.changedFiles)} files` : ''}`)
  if (m.reviews) {
    const bits = [
      m.reviews.approved !== null ? `${formatNumber(m.reviews.approved)} approved` : '',
      m.reviews.changesRequested !== null ? `${formatNumber(m.reviews.changesRequested)} changes requested` : '',
      m.reviews.commented !== null ? `${formatNumber(m.reviews.commented)} commented` : '',
    ].filter(Boolean)
    parts.push(`reviews: ${bits.join(', ')}`)
  }
  if (m.discussions) {
    const bits = [m.discussions.started !== null ? `${formatNumber(m.discussions.started)} started` : '', m.discussions.answered !== null ? `${formatNumber(m.discussions.answered)} answered` : ''].filter(Boolean)
    parts.push(`discussions: ${bits.join(', ')}`)
  }
  if (m.reactions !== null) parts.push(`${formatNumber(m.reactions)} reactions received`)
  return `The exact numbers for @${stats.username} in ${stats.year}: ${parts.join('; ')}.`
}
