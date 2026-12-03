import { type Rect, drawGlow, fillRoundRect, withAlpha } from '../../render/index.ts'
import { hashSeed, mulberry32 } from '../../util/rng.ts'
import type { ArchetypeId } from '../../stats/types.ts'
import { type Frame, starPath } from './kit.ts'

type Cells = readonly string[]

/** Draws an ASCII pattern as contribution squares ('#'=accent, 'o'=soft, '.'=empty). */
function pixels(fr: Frame, rect: Rect, rows: Cells, accent: string, emptyAlpha = 1): void {
  const { env, theme } = fr
  const h = rows.length
  const w = Math.max(...rows.map((r) => r.length))
  const pitch = Math.min(rect.w / w, rect.h / h)
  const ox = rect.x + (rect.w - pitch * w) / 2
  const oy = rect.y + (rect.h - pitch * h) / 2
  const cell = pitch * 0.8
  rows.forEach((row, r) => {
    for (let c = 0; c < w; c++) {
      const ch = row[c] ?? '.'
      const color = ch === '#' ? accent : ch === 'o' ? withAlpha(accent, 0.5) : ch === '+' ? withAlpha(accent, 0.28) : withAlpha(theme.heat[0] ?? theme.cardBorder, emptyAlpha)
      fillRoundRect(env.ctx, { x: ox + c * pitch + (pitch - cell) / 2, y: oy + r * pitch + (pitch - cell) / 2, w: cell, h: cell }, cell * 0.24, color)
    }
  })
}

const MOON: Cells = ['....####....', '..###.......', '.###........', '.###..o.....', '####........', '####........', '####........', '.###.....o..', '.####.....##', '..#####..###', '....########', '......####..']
const SUN: Cells = ['#....#....#', '.#...#...#.', '..#..o..#..', '...+###+...', '..+#####+..', '#o#######o#', '###########', '+++++++++++', '.o.o.o.o.o.']
const CHECK: Cells = ['..........###', '.........###.', '........###..', '#......###...', '##....###....', '.##..###.....', '..######.....', '...####......', '....##.......']
const STAIRS: Cells = ['.........###', '.........###', '......######', '......######', '...#########', '...#########', '######++++++', '######++++++']
const BRICKS: Cells = ['..####..####..', '.####..####...', '####..####..##', '..####..####..', '.####o.####o..', '####o.####o.##']
const BUBBLES: Cells = ['..########....', '.##########...', '.##########...', '.##########.##', '..####.#....##', '...##..##....#', '......######..', '.....########.', '.....########.', '......##..###.', '.......#...##.']
const DIFF: Cells = ['+++++++++++++', '#.##########.', '++++++++++++.', 'o.oooooooo...', '+++++++++++++', '#.#####......', '+++++++++++..']

function weekend(fr: Frame, rect: Rect, accent: string): void {
  const rows = 7
  const cols = 10
  const s = Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => (r === 0 || r === 6 ? (c % 3 === 1 ? 'o' : '#') : (c * 7 + r * 3) % 5 === 0 ? '+' : '.')).join(''))
  pixels(fr, rect, s, accent)
}

function venn(fr: Frame, rect: Rect): void {
  const { env, theme } = fr
  const { ctx } = env
  const r = Math.min(rect.w * 0.3, rect.h * 0.34)
  const cx = rect.x + rect.w / 2
  const cy = rect.y + rect.h / 2
  const pts: [number, number][] = [[cx - r * 0.62, cy - r * 0.45], [cx + r * 0.62, cy - r * 0.45], [cx, cy + r * 0.7]]
  ctx.save()
  ctx.globalCompositeOperation = theme.dark ? 'screen' : 'multiply'
  pts.forEach(([x, y], i) => {
    ctx.fillStyle = withAlpha(theme.chart[i * 2 % theme.chart.length] ?? theme.accent, 0.75)
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  })
  ctx.restore()
}

function constellation(fr: Frame, rect: Rect, accent: string): void {
  const { env, theme } = fr
  const { ctx } = env
  const rng = mulberry32(hashSeed(`const-${fr.stats.username}`))
  const pts: [number, number, number][] = Array.from({ length: 9 }, (_, i) => [rect.x + rect.w * (0.1 + 0.8 * ((i % 3) / 2 + (rng() - 0.5) * 0.25)), rect.y + rect.h * (0.1 + 0.8 * (Math.floor(i / 3) / 2 + (rng() - 0.5) * 0.25)), 0.4 + rng() * 0.6])
  ctx.save()
  ctx.lineWidth = Math.max(2, rect.w * 0.006)
  ctx.strokeStyle = withAlpha(accent, 0.55)
  ctx.beginPath()
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)))
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(pts[1]![0], pts[1]![1])
  ctx.lineTo(pts[4]![0], pts[4]![1])
  ctx.lineTo(pts[7]![0], pts[7]![1])
  ctx.stroke()
  ctx.restore()
  pts.forEach(([x, y, s], i) => {
    drawGlow(env, x, y, rect.w * 0.07 * s, accent, 0.5)
    ctx.fillStyle = i % 3 === 0 ? accent : theme.text
    ctx.beginPath()
    ctx.arc(x, y, rect.w * 0.018 + s * rect.w * 0.014, 0, Math.PI * 2)
    ctx.fill()
  })
}

function moonStars(fr: Frame, rect: Rect, accent: string): void {
  pixels(fr, { x: rect.x, y: rect.y, w: rect.w * 0.8, h: rect.h }, MOON, accent)
  const { env, theme } = fr
  const rng = mulberry32(hashSeed('stars'))
  for (let i = 0; i < 7; i++) {
    env.ctx.fillStyle = withAlpha(theme.text, 0.55 + rng() * 0.4)
    starPath(env.ctx, rect.x + rect.w * (0.55 + rng() * 0.45), rect.y + rect.h * (0.05 + rng() * 0.8), rect.w * (0.015 + rng() * 0.03))
    env.ctx.fill()
  }
}

/** One distinct motif per archetype, tinted with the archetype accent. */
export function drawArchetypeArt(fr: Frame, id: ArchetypeId, rect: Rect, accent: string): void {
  drawGlow(fr.env, rect.x + rect.w / 2, rect.y + rect.h / 2, Math.max(rect.w, rect.h) * 0.62, accent, fr.theme.dark ? 0.32 : 0.2)
  switch (id) {
    case 'night-owl':
      return moonStars(fr, rect, accent)
    case 'early-bird':
      return pixels(fr, rect, SUN, accent)
    case 'weekend-warrior':
      return weekend(fr, rect, accent)
    case 'the-closer':
      return pixels(fr, rect, CHECK, accent)
    case 'the-reviewer':
      return pixels(fr, rect, DIFF, accent)
    case 'conversationalist':
      return pixels(fr, rect, BUBBLES, accent)
    case 'streak-machine':
      return pixels(fr, rect, STAIRS, accent)
    case 'polyglot':
      return venn(fr, rect)
    case 'open-source-wanderer':
      return constellation(fr, rect, accent)
    default:
      return pixels(fr, rect, BRICKS, accent)
  }
}
