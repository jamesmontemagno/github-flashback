/**
 * Reusable GitHub-flavoured motifs: contribution-square burst, terminal typing line / window, pull-request branch
 * graph, and a decorative commit grid. All are pure functions of their inputs (progress, optional `t`, seed).
 */
import { spectrum } from '../brand/colors.ts'
import { hashSeed, mulberry32 } from '../util/rng.ts'
import { withAlpha } from './color.ts'
import { type DrawEnv, withState } from './env.ts'
import { MONO } from './fonts.ts'
import type { Rect } from './layout.ts'
import { clamp, easeInOutCubic, easeOutBack, easeOutCubic, lerp, progress as windowProgress } from './motion.ts'
import { drawCard, drawGlow, fillRoundRect } from './shapes.ts'
import { drawText, measureText } from './text.ts'
import { graphemes } from './text-layout.ts'

const TAU = Math.PI * 2

export interface ContributionBurstOptions {
  /** 0..1: cells pop outward ring by ring (default 1). */
  progress?: number
  /** Number of concentric rings (default 6). */
  rings?: number
  seed?: number | string
  /** Radians the rings are rotated by (animate with `t * 0.1` for a slow spin). */
  spin?: number
  /** Cell colours by intensity; default `theme.heat.slice(1)`. */
  colors?: readonly string[]
}

/**
 * Contribution squares arranged in concentric rings around `(cx, cy)`, denser and brighter near the centre. `radius`
 * is the outer ring radius. Great as a hero backdrop or celebration shape.
 */
export function drawContributionBurst(env: DrawEnv, cx: number, cy: number, radius: number, opts: ContributionBurstOptions = {}): void {
  const { ctx, theme } = env
  const rings = Math.max(1, Math.floor(opts.rings ?? 6))
  const p = clamp(opts.progress ?? 1)
  const colors = opts.colors && opts.colors.length > 0 ? opts.colors : theme.heat.slice(1)
  const seed = opts.seed ?? 7
  const cell = (radius / rings) * 0.58
  if (p <= 0 || radius <= 0) return
  withState(ctx, () => {
    for (let k = 0; k < rings; k++) {
      const depth = rings === 1 ? 0 : k / (rings - 1)
      const ringR = (radius * (k + 1)) / rings
      const count = Math.max(6, Math.floor((TAU * ringR) / (cell * 1.5)))
      for (let j = 0; j < count; j++) {
        const rng = mulberry32(hashSeed(`${seed}:${k}:${j}`))
        const rSkip = rng()
        const rLevel = rng()
        const rDelay = rng()
        if (rSkip < depth * 0.45) continue
        const level = clamp(Math.round(lerp(colors.length, 1, depth) + (rLevel - 0.5) * 2), 1, colors.length)
        const delay = depth * 0.55 + rDelay * 0.15
        const cp = windowProgress(p, delay, delay + 0.3)
        if (cp <= 0) continue
        const a = (j / count) * TAU + k * 0.41 + (opts.spin ?? 0) * (k % 2 === 0 ? 1 : -1)
        const r = ringR * (0.82 + 0.18 * easeOutCubic(cp))
        const s = cell * Math.max(0, easeOutBack(cp, 2))
        ctx.globalAlpha = clamp(cp * 1.6) * (1 - depth * 0.35)
        fillRoundRect(ctx, { x: cx + Math.cos(a) * r - s / 2, y: cy + Math.sin(a) * r - s / 2, w: s, h: s }, s * 0.24, colors[level - 1] ?? theme.accent)
      }
    }
  })
}

export interface TerminalLineOptions {
  /** Font px. */
  size: number
  /** 0..1 share of the text typed (default 1). */
  progress?: number
  /** Seconds; drives the caret blink (default: solid caret). */
  t?: number
  /** Prompt glyph(s) drawn in the accent colour (default '$'; '' for none). */
  prompt?: string
  caret?: boolean
  color?: string
  /** Shrinks the font so the fully-typed line fits this width. */
  maxWidth?: number
}

export interface TerminalLineResult {
  /** Bounding box of what is currently visible (prompt + typed text), vertically centred on `y`. */
  rect: Rect
  typed: string
  /** Size actually used. */
  size: number
}

/**
 * Monospace terminal line like `$ git push origin main` typed out by `progress`. `(x, y)`: x is the left edge, y the
 * vertical centre of the line. The prompt is accent coloured; a block caret follows the last typed character and
 * blinks at 1 Hz with `t`. Typing never splits an emoji or combining sequence.
 */
export function drawTerminalLine(env: DrawEnv, text: string, x: number, y: number, opts: TerminalLineOptions): TerminalLineResult {
  const { ctx, theme } = env
  const prompt = opts.prompt ?? '$'
  const p = clamp(opts.progress ?? 1)
  const parts = graphemes(text)
  let size = opts.size
  const full = (prompt ? `${prompt} ` : '') + text
  if (opts.maxWidth !== undefined) {
    const w = measureText(env, full, { size, weight: 500, family: 'mono' })
    if (w > opts.maxWidth && w > 0) size = Math.max(6, size * (opts.maxWidth / w))
  }
  const typed = parts.slice(0, Math.floor(p * parts.length + 1e-9)).join('')
  const style = { size, weight: 500, family: 'mono', baseline: 'middle' as const }
  let cursor = x
  if (prompt) {
    const pr = drawText(env, prompt, x, y, { ...style, weight: 700, color: theme.accent })
    cursor += pr.width + measureText(env, 'M', style) * 0.62
  }
  const t1 = typed ? drawText(env, typed, cursor, y, { ...style, color: opts.color ?? theme.text }) : { width: 0 }
  const end = cursor + t1.width
  const blinkOn = opts.t === undefined || p < 1 || Math.floor(opts.t * 2) % 2 === 0
  if ((opts.caret ?? true) && blinkOn) {
    const cw = size * 0.56
    withState(ctx, () => {
      ctx.fillStyle = theme.accent
      ctx.fillRect(end + size * 0.06, y - size * 0.55, cw, size * 1.1)
    })
  }
  return { rect: { x, y: y - size * 0.6, w: end - x + size * 0.6, h: size * 1.2 }, typed, size }
}

export interface TerminalLine {
  text: string
  /** false = command output (muted, appears instantly when reached). Default true = typed command with prompt. */
  command?: boolean
  color?: string
}

export interface TerminalOptions {
  /** 0..1 over the whole window; lines are typed one after another. */
  progress?: number
  t?: number
  /** Title shown in the window bar (default none). */
  title?: string
  /** Font px (default fits the rect). */
  size?: number
}

/** Terminal window card (title bar with three dots, typed lines) filling `rect`. */
export function drawTerminal(env: DrawEnv, rect: Rect, lines: readonly TerminalLine[], opts: TerminalOptions = {}): void {
  const { ctx, theme } = env
  const radius = Math.min(rect.w, rect.h) * 0.06
  drawCard(env, rect, { radius })
  const barH = Math.min(rect.h * 0.18, rect.w * 0.08, 64)
  const dot = barH * 0.16
  withState(ctx, () => {
    ctx.fillStyle = withAlpha(theme.textMuted, 0.45)
    for (let i = 0; i < 3; i++) {
      ctx.beginPath()
      ctx.arc(rect.x + barH * 0.55 + i * dot * 3, rect.y + barH / 2, dot, 0, TAU)
      ctx.fill()
    }
    ctx.fillStyle = withAlpha(theme.textMuted, 0.25)
    ctx.fillRect(rect.x, rect.y + barH, rect.w, 1)
  })
  if (opts.title) {
    drawText(env, opts.title, rect.x + rect.w / 2, rect.y + barH / 2, { size: barH * 0.34, weight: 500, family: 'mono', color: theme.textMuted, align: 'center', baseline: 'middle' }, { maxWidth: rect.w * 0.6, minSize: 8 })
  }
  const pad = barH * 0.5
  const body = { x: rect.x + pad, y: rect.y + barH + pad, w: rect.w - pad * 2, h: rect.h - barH - pad * 2 }
  const n = Math.max(1, lines.length)
  const size = opts.size ?? Math.max(8, Math.min(body.h / (n * 1.55), body.w / 22, 56))
  const lineH = size * 1.55
  const p = clamp(opts.progress ?? 1)
  const per = 1 / n
  lines.forEach((line, i) => {
    const lp = windowProgress(p, i * per, (i + 1) * per)
    if (lp <= 0) return
    const y = body.y + lineH * (i + 0.5)
    const active = lp < 1 || (i === n - 1 && p >= 1)
    if (line.command === false) {
      drawText(env, line.text, body.x, y, { size, weight: 400, family: MONO, color: line.color ?? theme.textMuted, baseline: 'middle' }, { maxWidth: body.w, minSize: 8 })
    } else {
      drawTerminalLine(env, line.text, body.x, y, { size, progress: easeInOutCubic(lp), t: opts.t, caret: active, color: line.color, maxWidth: body.w })
    }
  })
}

export interface BranchGraphOptions {
  /** 0..1 left-to-right wipe (default 1). */
  progress?: number
  /** Feature branches that fork off main and merge back (default 3). */
  branches?: number
  seed?: number | string
  /** Commits on main (default 7). */
  commits?: number
}

/**
 * Pull-request branch graph inside `rect`: a main line with feature branches that fork and merge back (the merge
 * commit is the GitHub "merged" purple). Revealed by a left-to-right wipe with a glowing head. Returns the merge
 * points so scenes can attach callouts.
 */
export function drawBranchGraph(env: DrawEnv, rect: Rect, opts: BranchGraphOptions = {}): { x: number; y: number }[] {
  const { ctx, theme } = env
  const p = clamp(opts.progress ?? 1)
  const branches = Math.max(0, Math.floor(opts.branches ?? 3))
  const commits = Math.max(2, Math.floor(opts.commits ?? 7))
  const rng = mulberry32(hashSeed(`branch:${opts.seed ?? 3}`))
  const lineW = Math.max(2, Math.min(rect.h * 0.022, rect.w * 0.012))
  const dotR = lineW * 1.9
  const padX = dotR * 2
  const x0 = rect.x + padX
  const w = rect.w - padX * 2
  const slotW = (w * 0.86) / Math.max(1, branches)
  const laneGap = branches > 0 ? Math.min((rect.h - dotR * 4) / (branches + 0.2), slotW * 0.34, rect.h * 0.3) : 0
  const mainY = rect.y + rect.h / 2 + (laneGap * branches) / 2
  const merges: { x: number; y: number }[] = []
  const merged = spectrum.purple[2]
  interface Lane {
    forkX: number
    mergeX: number
    y: number
    color: string
  }
  const lanes: Lane[] = []
  for (let k = 1; k <= branches; k++) {
    const fork = x0 + w * 0.05 + slotW * (k - 1) + rng() * slotW * 0.25
    const merge = Math.min(x0 + w * 0.97, fork + slotW * (0.95 + rng() * 0.25))
    lanes.push({ forkX: fork, mergeX: merge, y: mainY - laneGap * k, color: theme.chart[k % theme.chart.length] ?? theme.accent })
  }
  const front = x0 - dotR * 2 + (w + dotR * 4) * easeInOutCubic(p)

  withState(ctx, () => {
    ctx.beginPath()
    ctx.rect(rect.x - 2, rect.y - dotR * 2, front - rect.x + 2, rect.h + dotR * 4)
    ctx.clip()
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.lineWidth = lineW
    ctx.strokeStyle = theme.accent
    ctx.beginPath()
    ctx.moveTo(x0, mainY)
    ctx.lineTo(x0 + w, mainY)
    ctx.stroke()
    for (const lane of lanes) {
      const cw = Math.min(laneGap * 1.1, (lane.mergeX - lane.forkX) * 0.4)
      ctx.beginPath()
      ctx.moveTo(lane.forkX, mainY)
      ctx.bezierCurveTo(lane.forkX + cw * 0.6, mainY, lane.forkX + cw * 0.4, lane.y, lane.forkX + cw, lane.y)
      ctx.lineTo(lane.mergeX - cw, lane.y)
      ctx.bezierCurveTo(lane.mergeX - cw * 0.4, lane.y, lane.mergeX - cw * 0.6, mainY, lane.mergeX, mainY)
      ctx.strokeStyle = lane.color
      ctx.stroke()
    }
    const dot = (x: number, y: number, color: string, r = dotR): void => {
      ctx.beginPath()
      ctx.arc(x, y, r, 0, TAU)
      ctx.fillStyle = color
      ctx.fill()
      ctx.lineWidth = lineW * 0.9
      ctx.strokeStyle = theme.dark ? theme.bg : '#FFFFFF'
      ctx.stroke()
    }
    for (let i = 0; i < commits; i++) {
      const x = x0 + (w * i) / (commits - 1)
      if (lanes.some((l) => Math.abs(l.mergeX - x) < dotR * 3)) continue
      dot(x, mainY, theme.accent)
    }
    for (const lane of lanes) {
      const cw = Math.min(laneGap * 1.1, (lane.mergeX - lane.forkX) * 0.4)
      const inner = lane.mergeX - lane.forkX - cw * 2
      const n = Math.max(1, Math.round(inner / (dotR * 7)))
      for (let i = 0; i < n; i++) dot(lane.forkX + cw + (inner * (i + 0.5)) / n, lane.y, lane.color)
      dot(lane.mergeX, mainY, merged, dotR * 1.35)
      merges.push({ x: lane.mergeX, y: mainY })
    }
  })
  if (p > 0 && p < 1) drawGlow(env, front, mainY, dotR * 6, theme.accent, 0.7)
  return merges
}

export interface CommitGridOptions {
  /** 0..1 diagonal wave reveal (default 1). */
  progress?: number
  seed?: number | string
  /** 0..1 share of lit cells (default 0.55). */
  density?: number
  /** Gap as a fraction of the cell (default 0.22). */
  gap?: number
  /** Seconds; gentle shimmer on lit cells (default: none). */
  t?: number
}

/**
 * Decorative grid of contribution squares (`cols` x `rows`) fitted into `rect` and centred. Intensity follows a
 * smooth seeded field, so it looks like real activity clusters rather than noise.
 */
export function drawCommitGrid(env: DrawEnv, rect: Rect, cols: number, rows: number, opts: CommitGridOptions = {}): void {
  const { ctx, theme } = env
  if (cols < 1 || rows < 1) return
  const g = opts.gap ?? 0.22
  const cell = Math.min(rect.w / (cols + g * (cols - 1)), rect.h / (rows + g * (rows - 1)))
  if (cell <= 0) return
  const pitch = cell * (1 + g)
  const ox = rect.x + (rect.w - (cols * pitch - cell * g)) / 2
  const oy = rect.y + (rect.h - (rows * pitch - cell * g)) / 2
  const rng = mulberry32(hashSeed(`grid:${opts.seed ?? 5}`))
  const ph = [rng() * TAU, rng() * TAU]
  const p = clamp(opts.progress ?? 1)
  const density = clamp(opts.density ?? 0.55)
  withState(ctx, () => {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const field = 0.5 + 0.25 * Math.sin(c * 0.55 + (ph[0] ?? 0)) + 0.25 * Math.sin(r * 0.8 + c * 0.2 + (ph[1] ?? 0))
        const noise = mulberry32(hashSeed(`${opts.seed ?? 5}:${r}:${c}`))()
        const v = field * 0.6 + noise * 0.4
        const level = v > 1 - density ? clamp(Math.ceil(((v - (1 - density)) / Math.max(density, 1e-6)) * 4), 1, 4) : 0
        const delay = ((c / cols + r / rows) / 2) * 0.6
        const cp = windowProgress(p, delay, delay + 0.4)
        const s = cell * (0.5 + 0.5 * easeOutBack(cp, 2))
        const shimmer = opts.t === undefined || level === 0 ? 1 : 0.88 + 0.12 * Math.sin(opts.t * 2.2 + c * 0.7 + r * 0.5)
        ctx.globalAlpha = clamp(cp * 1.4) * shimmer
        fillRoundRect(ctx, { x: ox + c * pitch + (cell - s) / 2, y: oy + r * pitch + (cell - s) / 2, w: s, h: s }, s * 0.24, theme.heat[level] ?? theme.heat[0] ?? theme.cardBorder)
      }
    }
  })
}
