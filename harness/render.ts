/**
 * Render-core harness. Drives the shared Canvas 2D toolkit so Playwright can screenshot it.
 *   ?view=themes      6 themes x 4 image sizes (scaled thumbnails)
 *   ?view=primitives  contact sheet of every primitive (theme via &theme=dark|light|spectrum|mona-purple|high-contrast|pearl)
 *   ?view=motion      time-driven primitives at several t / progress values
 *   ?view=card        one full-resolution sample card (&size=landscape|square|portrait|story)
 *   ?view=text        text / emoji / CJK / tiny-rect edge cases
 * Sets window.__renderReady = true when drawing is finished.
 */
import {
  type DrawEnv,
  type ImageSizeId,
  type Rect,
  type RenderEnv,
  type Size,
  type Theme,
  type ThemeId,
  createSurface,
  drawArea,
  drawAvatar,
  drawBackground,
  drawBars,
  drawBigNumber,
  drawBranchGraph,
  drawBrandFooter,
  drawBrandHeader,
  drawCard,
  drawChip,
  drawCommitGrid,
  drawConfetti,
  drawContributionBurst,
  drawDonut,
  drawEyebrow,
  drawGlow,
  drawHeatmap,
  drawHourClock,
  drawHourHistogram,
  drawLegend,
  drawLockup,
  drawLogo,
  drawMascot,
  drawParticles,
  drawProgressRing,
  drawRibbon,
  drawSparkline,
  drawStackedBar,
  drawTerminal,
  drawTerminalLine,
  drawText,
  drawTextBlock,
  easeOutCubic,
  fontsLoaded,
  formatCompact,
  imageSizes,
  loadFonts,
  loadCopilotHead,
  loadLogo,
  makeLayout,
  particlesAt,
  spring,
  surfaceEnv,
  themes,
} from '../src/render/index.ts'
import { sampleStats } from '../src/stats/sample.ts'
import type { WrappedStats } from '../src/stats/types.ts'

declare global {
  interface Window {
    __renderReady?: boolean
    __renderInfo?: Record<string, unknown>
  }
}

const params = new URLSearchParams(location.search)
const view = params.get('view') ?? 'themes'
const themeParam = (params.get('theme') ?? 'dark') as ThemeId
const sizeParam = (params.get('size') ?? 'square') as ImageSizeId
const root = document.getElementById('root') as HTMLElement
const statusEl = document.getElementById('status') as HTMLElement
const stats = sampleStats('heavy')
const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']

interface MountOptions {
  theme: Theme
  /** Display scale (CSS px per logical px). */
  scale?: number
  dpr?: number
  parent?: HTMLElement
}

/** Creates a DOM canvas, draws into it, and appends it with a caption. */
function mount(caption: string, size: Size, draw: (env: RenderEnv) => void, opts: MountOptions): HTMLCanvasElement {
  const surface = createSurface(size.width, size.height, { dom: true, dpr: opts.dpr ?? 1, opaque: true })
  const env = surfaceEnv(surface, opts.theme)
  draw(env)
  const canvas = surface.canvas as HTMLCanvasElement
  const scale = opts.scale ?? 1
  canvas.style.width = `${Math.round(size.width * scale)}px`
  canvas.style.height = `${Math.round(size.height * scale)}px`
  const fig = document.createElement('figure')
  const cap = document.createElement('figcaption')
  cap.textContent = caption
  fig.append(cap, canvas)
  ;(opts.parent ?? root).append(fig)
  return canvas
}

/** A titled glass panel; returns the inner content rect. */
function panel(env: DrawEnv, rect: Rect, title: string): Rect {
  drawCard(env, rect, { radius: 22 })
  drawText(env, title.toUpperCase(), rect.x + 22, rect.y + 34, { size: 13, weight: 600, family: 'mono', color: env.theme.textMuted })
  return { x: rect.x + 22, y: rect.y + 52, w: rect.w - 44, h: rect.h - 52 - 20 }
}

/** The reference "wrapped card": exercises header, eyebrow, number, heatmap, footer on any size/theme. */
function drawSampleCard(env: RenderEnv, data: WrappedStats, p = 1): void {
  const { size, theme } = env
  const L = makeLayout(size)
  const s = L.s
  drawBackground(env, { dots: theme.dark ? 0.5 : 0.35, dotFocus: { x: size.width * 0.85, y: size.height * 0.2 } })
  const header = drawBrandHeader(env, L, { label: String(data.year) })
  const landscape = L.orientation === 'landscape'
  let y = header.y + header.h + s(landscape ? 34 : 70)
  drawEyebrow(env, 'Your year in code', L.safe.x, y + s(12), { size: s(landscape ? 26 : 24) })
  y += s(landscape ? 50 : 56)
  const numSize = s(landscape ? 250 : 210)
  const num = drawBigNumber(env, data.calendar.total, L.safe.x, y + numSize * 0.74, {
    size: numSize,
    gradient: true,
    progress: easeOutCubic(p),
    label: 'contributions in ' + data.year,
    maxWidth: L.safe.w,
  })
  y = num.bottom + s(20)
  const chipY = y + s(8)
  let cx = L.safe.x
  for (const [label, dot] of [
    [`${data.calendar.longestStreak.days}-day streak`, theme.accent],
    [`${data.calendar.activeDays} active days`, theme.chart[1] ?? theme.accent],
    ...(landscape ? [] : [[data.languages[0]?.name ?? 'TypeScript', data.languages[0]?.color ?? theme.accent] as [string, string]]),
  ] as [string, string][]) {
    const c = drawChip(env, label, cx, chipY, { size: s(24), dot, maxWidth: L.safe.w - (cx - L.safe.x) })
    cx = c.x + c.w + s(14)
  }
  const footerH = s(36)
  const mapH = landscape ? Math.min(L.safe.h * 0.36, s(420)) : s(230)
  const mapRect = { x: L.safe.x, y: L.safe.y + L.safe.h - footerH - s(22) - mapH, w: L.safe.w, h: mapH }
  if (landscape) {
    drawContributionBurst(env, L.safe.x + L.safe.w * 0.8, L.safe.y + s(170), s(190), { progress: p, seed: 'sample' })
  } else {
    const top = chipY + s(60)
    const free = mapRect.y - s(40) - top
    const r = Math.min(L.safe.w * 0.42, free / 2)
    if (r > s(60)) drawContributionBurst(env, L.safe.x + L.safe.w / 2, top + free / 2, r, { progress: p, seed: 'sample' })
  }
  drawHeatmap(env, data.calendar.days, mapRect, {
    progress: p,
    monthLabels: true,
    gap: 0.22,
    align: landscape ? 'start' : 'center',
    highlight: data.calendar.busiestDay ? { date: data.calendar.busiestDay.date, progress: p } : undefined,
  })
  drawBrandFooter(env, L, { left: `@${data.username}` })
}

async function viewThemes(): Promise<void> {
  const ids = Object.keys(themes) as ThemeId[]
  const sizeIds = Object.keys(imageSizes) as ImageSizeId[]
  for (const id of ids) {
    const row = document.createElement('div')
    row.className = 'row'
    root.append(row)
    for (const sid of sizeIds) {
      const sz = imageSizes[sid]
      mount(`${id} / ${sid} ${sz.width}x${sz.height}`, sz, (env) => drawSampleCard(env, stats), { theme: themes[id], scale: 330 / sz.height, parent: row })
    }
  }
}

async function viewCard(): Promise<void> {
  const sz = imageSizes[sizeParam]
  const scale = Number(params.get('scale') ?? '1')
  const p = Number(params.get('p') ?? '1')
  mount(`${themeParam} / ${sizeParam}`, sz, (env) => drawSampleCard(env, stats, p), { theme: themes[themeParam], scale })
}

async function viewPrimitives(): Promise<void> {
  const theme = themes[themeParam]
  const W = 2000
  const H = 2060
  mount(`primitives / ${themeParam}`, { width: W, height: H }, (env) => primitivesSheet(env, W, H), { theme, scale: 1 })
}

function primitivesSheet(env: RenderEnv, W: number, H: number): void {
  const { theme } = env
  drawBackground(env, { glow: 0.6, grain: 0.03 })
  const pad = 28
  const gap = 20
  const colW = (W - pad * 2 - gap * 3) / 4
  const col = (i: number): number => pad + i * (colW + gap)

  // Row 1: heatmap (wide) + weeks-rows heatmap + big numbers
  {
    const r = { x: col(0), y: pad, w: colW * 2 + gap, h: 330 }
    const inner = panel(env, r, 'drawHeatmap  weeks-columns  month labels  highlight')
    drawHeatmap(env, stats.calendar.days, inner, { monthLabels: true, highlight: stats.calendar.busiestDay ? { date: stats.calendar.busiestDay.date } : undefined })
  }
  {
    const r = { x: col(2), y: pad, w: colW, h: 330 }
    const inner = panel(env, r, 'heatmap p=.45 scatter')
    drawHeatmap(env, stats.calendar.days, inner, { progress: 0.45, reveal: 'scatter', monthLabels: true })
  }
  {
    const r = { x: col(3), y: pad, w: colW, h: 330 }
    const inner = panel(env, r, 'weeks-rows (story)')
    drawHeatmap(env, stats.calendar.days, inner, { orientation: 'weeks-rows' })
  }

  // Row 2: big numbers, chips, ribbon, logo
  const y2 = pad + 330 + gap
  {
    const r = { x: col(0), y: y2, w: colW, h: 270 }
    const inner = panel(env, r, 'drawBigNumber gradient')
    drawBigNumber(env, 18420, inner.x, inner.y + 130, { size: 130, gradient: true, label: 'contributions', maxWidth: inner.w })
  }
  {
    const r = { x: col(1), y: y2, w: colW, h: 270 }
    const inner = panel(env, r, 'number + unit  p=0.6')
    drawBigNumber(env, 142, inner.x, inner.y + 120, { size: 120, unit: 'day streak', progress: 0.6, label: 'longest streak', maxWidth: inner.w })
  }
  {
    const r = { x: col(2), y: y2, w: colW, h: 270 }
    const inner = panel(env, r, 'chips + ribbon')
    let x = inner.x
    for (const [label, dot] of [['TypeScript', '#3178c6'], ['Rust', '#dea584'], ['Go', '#00ADD8']] as const) {
      const c = drawChip(env, label, x, inner.y + 4, { size: 24, dot })
      x += c.w + 10
    }
    drawChip(env, 'Merged 412 PRs', inner.x, inner.y + 66, { size: 24, fill: theme.accent, color: theme.dark ? '#0d1117' : '#ffffff' })
    drawChip(env, 'MONO CHIP', inner.x + 250, inner.y + 66, { size: 20, mono: true, border: theme.cardBorder, fill: null })
    drawRibbon(env, { x: inner.x, y: inner.y + 140, w: inner.w, h: 14 }, { style: 'blocks' })
    drawRibbon(env, { x: inner.x, y: inner.y + 170, w: inner.w, h: 10 }, { style: 'gradient' })
  }
  {
    const r = { x: col(3), y: y2, w: colW, h: 270 }
    const inner = panel(env, r, 'logo / lockup / clear space')
    const lg = drawLogo(env, inner.x + 6, inner.y + 6, 64)
    drawLockup(env, inner.x + 110, inner.y + 20, 36)
    outline(env, lg.clear)
    drawText(env, 'clear space = 1/6 height', inner.x + 6, inner.y + 120, { size: 13, family: 'mono', color: theme.textMuted })
    drawLogo(env, inner.x + 6, inner.y + 140, 40, { color: 'green' })
    drawLogo(env, inner.x + 70, inner.y + 140, 40, { color: theme.dark ? 'white' : 'black' })
  }

  // Row 3: bars, stacked, donut, ring
  const y3 = y2 + 270 + gap
  const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  {
    const r = { x: col(0), y: y3, w: colW, h: 330 }
    const inner = panel(env, r, 'drawBars horizontal')
    drawBars(env, stats.languages.slice(0, 5).map((l) => ({ label: l.name, value: l.share * 100, color: l.color, valueLabel: `${Math.round(l.share * 100)}%` })), inner, { orientation: 'horizontal', highlight: 0 })
  }
  {
    const r = { x: col(1), y: y3, w: colW, h: 330 }
    const inner = panel(env, r, 'drawBars vertical  weekday  p=.7')
    drawBars(env, stats.calendar.byWeekday.map((v, i) => ({ label: weekdays[i] ?? '', value: v })), inner, { orientation: 'vertical', progress: 0.7, highlight: stats.calendar.busiestWeekday?.weekday })
  }
  {
    const r = { x: col(2), y: y3, w: colW, h: 330 }
    const inner = panel(env, r, 'stacked bar + legend')
    const segs = stats.languages.slice(0, 6).map((l) => ({ label: l.name, value: l.share, color: l.color }))
    drawStackedBar(env, segs, { x: inner.x, y: inner.y + 6, w: inner.w, h: 34 })
    drawLegend(env, segs.map((s) => ({ label: s.label, color: s.color, value: `${Math.round(s.value * 100)}%` })), inner.x, inner.y + 80, { size: 20, direction: 'column' })
  }
  {
    const r = { x: col(3), y: y3, w: colW, h: 330 }
    const inner = panel(env, r, 'donut + progress ring')
    const cx1 = inner.x + inner.w * 0.27
    const cx2 = inner.x + inner.w * 0.77
    const cy = inner.y + inner.h * 0.48
    drawDonut(env, stats.languages.slice(0, 6).map((l) => ({ value: l.share, color: l.color })), cx1, cy, 78, { thickness: 24 })
    drawProgressRing(env, 0.72, cx2, cy, 78, { thickness: 20, glow: true })
    drawText(env, '72%', cx2, cy + 12, { size: 34, weight: 800, align: 'center' })
  }

  // Row 4: sparkline, area, hour clock, hour histogram
  const y4 = y3 + 330 + gap
  {
    const r = { x: col(0), y: y4, w: colW, h: 280 }
    const inner = panel(env, r, 'drawSparkline')
    const pts = drawSparkline(env, stats.calendar.byMonth, { x: inner.x, y: inner.y, w: inner.w, h: inner.h - 28 }, { dots: 'peak' })
    pts.forEach((pt, i) => drawText(env, MONTHS[i] ?? '', pt.x, inner.y + inner.h - 6, { size: 13, family: 'mono', color: theme.textMuted, align: 'center' }))
  }
  {
    const r = { x: col(1), y: y4, w: colW, h: 280 }
    const inner = panel(env, r, 'drawArea  p=.8')
    drawArea(env, stats.calendar.byMonth, inner, { progress: 0.8, smooth: true })
  }
  {
    const r = { x: col(2), y: y4, w: colW, h: 280 }
    const inner = panel(env, r, 'drawHourClock')
    drawHourClock(env, stats.timing.hourly, inner.x + inner.w / 2, inner.y + inner.h / 2, Math.min(inner.w, inner.h) / 2 - 4, { labels: true })
  }
  {
    const r = { x: col(3), y: y4, w: colW, h: 280 }
    const inner = panel(env, r, 'drawHourHistogram')
    drawHourHistogram(env, stats.timing.hourly, inner, { labels: true })
  }

  // Row 5: avatar, mascots, motifs
  const y5 = y4 + 280 + gap
  {
    const r = { x: col(0), y: y5, w: colW, h: 330 }
    const inner = panel(env, r, 'avatar fallbacks + mascots')
    drawAvatar(env, null, inner.x + 56, inner.y + 66, 52, { monogram: 'M' })
    drawAvatar(env, null, inner.x + 170, inner.y + 66, 52)
    drawAvatar(env, null, inner.x + 262, inner.y + 66, 34, { ring: false, monogram: 'JM' })
    drawMascot(env, 'pearl', inner.x + 80, inner.y + 175, 130)
    drawMascot(env, 'default', inner.x + 250, inner.y + 175, 110)
  }
  {
    const r = { x: col(1), y: y5, w: colW, h: 330 }
    const inner = panel(env, r, 'contribution burst')
    drawContributionBurst(env, inner.x + inner.w / 2, inner.y + inner.h / 2, Math.min(inner.w, inner.h) / 2 - 4, { progress: 1, seed: 7 })
  }
  {
    const r = { x: col(2), y: y5, w: colW, h: 330 }
    const inner = panel(env, r, 'branch graph')
    drawBranchGraph(env, inner, { seed: 'abc' })
  }
  {
    const r = { x: col(3), y: y5, w: colW, h: 330 }
    const inner = panel(env, r, 'commit grid')
    drawCommitGrid(env, inner, 16, 9, { seed: 3, t: 1 })
  }

  // Row 6: terminal wide, particles wide
  const y6 = y5 + 330 + gap
  {
    const r = { x: col(0), y: y6, w: colW * 2 + gap, h: H - y6 - pad }
    const inner = panel(env, r, 'drawTerminal')
    drawTerminal(env, inner, [
      { text: `gh wrapped --user ${stats.username}` },
      { text: `fetching ${stats.year} activity… done`, command: false },
      { text: `${stats.calendar.total.toLocaleString('en-US')} contributions · ${stats.calendar.longestStreak.days}-day streak`, command: false, color: theme.text },
      { text: 'git push origin main' },
    ], { progress: 1, t: 0.4, title: 'zsh', size: 22 })
  }
  {
    const r = { x: col(2), y: y6, w: colW * 2 + gap, h: H - y6 - pad }
    const inner = panel(env, r, 'confetti burst t=0.35 / 0.9 / 1.6')
    const third = inner.w / 3
    ;[0.35, 0.9, 1.6].forEach((t, i) => {
      drawConfetti(env, t, 'sheet', { origin: { x: inner.x + third * i + third / 2, y: inner.y + inner.h * 0.55 }, count: 70, spread: 520, gravity: 700 })
    })
  }
}

function outline(env: DrawEnv, r: Rect): void {
  const { ctx } = env
  ctx.save()
  ctx.strokeStyle = 'rgba(255,80,160,0.9)'
  ctx.setLineDash([4, 4])
  ctx.lineWidth = 1
  ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w, r.h)
  ctx.restore()
}

async function viewMotion(): Promise<void> {
  const theme = themes[themeParam]
  const W = 1920
  const H = 1100
  mount(`motion / ${themeParam}`, { width: W, height: H }, (env) => {
    drawBackground(env, { glow: 0.6 })
    const pad = 28
    const cols = 5
    const cw = (W - pad * 2 - 20 * (cols - 1)) / cols
    const ps = [0, 0.25, 0.5, 0.75, 1]
    ps.forEach((p, i) => {
      const x = pad + i * (cw + 20)
      const r1 = { x, y: pad, w: cw, h: 250 }
      const in1 = panel(env, r1, `heatmap + number p=${p}`)
      drawBigNumber(env, 2847, in1.x, in1.y + 78, { size: 80, progress: p, gradient: true, maxWidth: in1.w })
      drawHeatmap(env, stats.calendar.days, { x: in1.x, y: in1.y + 96, w: in1.w, h: in1.h - 96 }, { progress: p, highlight: stats.calendar.busiestDay ? { date: stats.calendar.busiestDay.date, progress: p } : undefined })
      const r2 = { x, y: pad + 270, w: cw, h: 260 }
      const in2 = panel(env, r2, `bars / donut / ring p=${p}`)
      drawBars(env, stats.languages.slice(0, 4).map((l) => ({ label: l.name, value: l.share * 100, color: l.color })), { x: in2.x, y: in2.y, w: in2.w, h: 110 }, { progress: p, labelSize: 14 })
      drawDonut(env, stats.languages.slice(0, 5).map((l) => ({ value: l.share, color: l.color })), in2.x + in2.w * 0.25, in2.y + 160, 50, { thickness: 16, progress: p })
      drawProgressRing(env, 0.8, in2.x + in2.w * 0.75, in2.y + 160, 50, { thickness: 14, progress: p, glow: true })
      const r3 = { x, y: pad + 550, w: cw, h: 220 }
      const in3 = panel(env, r3, `line / clock p=${p}`)
      drawArea(env, stats.calendar.byMonth, { x: in3.x, y: in3.y, w: in3.w, h: 50 }, { progress: p })
      drawHourClock(env, stats.timing.hourly, in3.x + in3.w / 2, in3.y + 100, 28, { progress: p })
      const r4 = { x, y: pad + 790, w: cw, h: 250 }
      const in4 = panel(env, r4, `motifs p=${p}`)
      drawContributionBurst(env, in4.x + in4.w * 0.25, in4.y + 70, 62, { progress: p, seed: 1 })
      drawBranchGraph(env, { x: in4.x + in4.w * 0.5, y: in4.y + 6, w: in4.w * 0.5, h: 120 }, { progress: p, seed: 2 })
      drawTerminalLine(env, 'npm run ship', in4.x, in4.y + 160, { size: 20, progress: p, t: p * 2 })
      drawGlow(env, in4.x + in4.w * 0.8, in4.y + 180, 24, theme.accent, p)
    })
  }, { theme })
  // Springs + particle kinds
  const row = document.createElement('div')
  row.className = 'row'
  root.append(row)
  mount('particles: burst / fall / rise / twinkle at t=0.5, 1.5', { width: 1920, height: 520 }, (env) => {
    drawBackground(env, { glow: 0.4 })
    const kinds = ['burst', 'fall', 'rise', 'twinkle'] as const
    kinds.forEach((kind, i) => {
      const area = { x: 40 + i * 460, y: 40, w: 420, h: 440 }
      drawCard(env, area, { radius: 18 })
      const all = [0.5, 1.5].flatMap((t) => particlesAt(t, `k${i}`, { kind, count: 60, origin: { x: area.x + area.w / 2, y: area.y + area.h * 0.6 }, area, colors: kind === 'twinkle' ? [theme.accent, theme.accentSoft] : undefined }))
      env.ctx.save()
      env.ctx.beginPath()
      env.ctx.rect(area.x, area.y, area.w, area.h)
      env.ctx.clip()
      drawParticles(env, all, { glow: kind === 'twinkle' })
      env.ctx.restore()
      drawText(env, kind, area.x + 16, area.y + 30, { size: 14, family: 'mono', color: theme.textMuted })
    })
  }, { theme, parent: row })
  window.__renderInfo = { spring: [0, 0.1, 0.2, 0.4, 0.8].map((t) => spring(t)) }
}

async function viewText(): Promise<void> {
  const theme = themes[themeParam]
  const W = 1800
  const H = 1160
  mount(`text edge cases / ${themeParam}`, { width: W, height: H }, (env) => {
    drawBackground(env, { glow: 0.3 })
    const { ctx } = env
    const samples: [string, string][] = [
      ['plain', 'Shipped 18,420 contributions'],
      ['emoji', 'Launch day 🚀🎉 with 👨‍👩‍👧‍👦 and 🇯🇵 flags ✨'],
      ['CJK', '日本語のコミットメッセージがとても長い場合でも'],
      ['Korean', '한국어 텍스트도 문제없이 렌더링됩니다'],
      ['Arabic (rtl)', 'مرحبا بالعالم هذا نص طويل جدا'],
      ['Devanagari', 'नमस्ते दुनिया यह एक लंबा पाठ है'],
      ['combining', 'Zalgo e\u0301e\u0301e\u0301 a\u0308\u0308\u0308 ñ ü ç'],
      ['control chars', 'bad\u0000chars\u202Ehere\u200F ok\ud800 end'],
      ['long word', 'Pneumonoultramicroscopicsilicovolcanoconiosis-and-then-some-more-letters'],
      ['empty', ''],
    ]
    const widths = [420, 260, 140]
    samples.forEach(([name, text], row) => {
      const y = 30 + row * 108
      drawText(env, name, 24, y + 26, { size: 13, family: 'mono', color: theme.textMuted })
      let x = 190
      for (const w of widths) {
        const r = { x, y, w, h: 56 }
        ctx.save()
        ctx.strokeStyle = 'rgba(255,80,160,0.6)'
        ctx.lineWidth = 1
        ctx.strokeRect(r.x - 0.5, r.y - 0.5, r.w + 1, r.h + 1)
        ctx.restore()
        drawText(env, text, r.x, r.y + 40, { size: 34, weight: 700 }, { maxWidth: r.w, minSize: 14 })
        x += w + 40
      }
      // wrapped block in a tight rect
      const br = { x: x + 10, y, w: 300, h: 96 }
      ctx.save()
      ctx.strokeStyle = 'rgba(80,200,255,0.6)'
      ctx.strokeRect(br.x - 0.5, br.y - 0.5, br.w + 1, br.h + 1)
      ctx.restore()
      drawTextBlock(env, text, br, { size: 26, weight: 600 }, { maxLines: 3, lineHeight: 1.2, minSize: 14 })
    })
    drawText(env, 'weights 200 → 900', 24, 1112, { size: 13, family: 'mono', color: theme.textMuted })
    ;[200, 300, 400, 500, 600, 700, 800, 900].forEach((wt, i) => drawText(env, `${wt}`, 190 + i * 150, 1118, { size: 44, weight: wt }))
    drawText(env, `fonts: ${fontsLoaded()}  ${formatCompact(1234567)}`, 1500, 1118, { size: 16, family: 'mono', color: theme.textMuted })
  }, { theme })
}

async function main(): Promise<void> {
  await loadFonts()
  await loadLogo()
  await loadCopilotHead()
  const sans = document.fonts.check('600 20px "Geist"')
  const mono = document.fonts.check('600 20px "Geist Mono"')
  window.__renderInfo = { sans, mono, view }
  if (view === 'themes') await viewThemes()
  else if (view === 'primitives') await viewPrimitives()
  else if (view === 'motion') await viewMotion()
  else if (view === 'card') await viewCard()
  else if (view === 'text') await viewText()
  else root.textContent = `unknown view: ${view}`
  statusEl.textContent = `view=${view} theme=${themeParam} Geist=${sans} Geist Mono=${mono}`
  window.__renderReady = true
}

main().catch((err: unknown) => {
  statusEl.textContent = `ERROR: ${err instanceof Error ? `${err.message}\n${err.stack ?? ''}` : String(err)}`
  statusEl.style.whiteSpace = 'pre'
  statusEl.style.color = '#ff7b72'
  window.__renderReady = true
})
