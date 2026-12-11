/**
 * Composes the social preview, PWA icons, and featured sample cards from the actual renderers.
 *   harness/polish.html?job=og|icons|featured -> window.__polishReady = true, window.__polishOut = { name: dataURL }
 */
import { flashback, gray, green } from '../src/brand/colors.ts'
import { MARK_H, MARK_PATH, MARK_STROKE, MARK_W } from '../src/brand/flashbackMark.ts'
import { font, loadFonts, SANS } from '../src/render/index.ts'
import { renderCard } from '../src/cards/render.ts'
import { sampleStats } from '../src/stats/sample.ts'
import { renderRepoCard } from '../src/repo/card.ts'
import { demoRepoStats } from '../src/repo/demo.ts'

const w = window as unknown as { __polishReady?: boolean; __polishOut?: Record<string, string> }

function canvas(width: number, height: number) {
  const c = document.createElement('canvas')
  c.width = width
  c.height = height
  return { c, ctx: c.getContext('2d')! }
}

/** Draws the Flashback mark `width` px wide with its top-left at (x, y). */
function mark(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, color: string) {
  const path = new Path2D(MARK_PATH)
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(width / MARK_W, width / MARK_W)
  ctx.fillStyle = color
  ctx.strokeStyle = color
  ctx.lineJoin = 'round'
  ctx.lineWidth = MARK_STROKE
  ctx.fill(path)
  ctx.stroke(path)
  ctx.restore()
}

function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, color + Math.round(alpha * 255).toString(16).padStart(2, '0'))
  g.addColorStop(1, color + '00')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
}

async function icon(size: number, padFraction: number) {
  const { c, ctx } = canvas(size, size)
  ctx.fillStyle = flashback.night
  ctx.fillRect(0, 0, size, size)
  const markW = size * (1 - padFraction * 2)
  const markH = markW * (MARK_H / MARK_W)
  mark(ctx, (size - markW) / 2, (size - markH) / 2, markW, green[4])
  return c.toDataURL('image/png')
}

async function og() {
  const { c, ctx } = canvas(1200, 630)
  ctx.fillStyle = flashback.night
  ctx.fillRect(0, 0, 1200, 630)
  glow(ctx, 900, 330, 520, green[4], 0.22)
  glow(ctx, 1160, 600, 420, flashback.magenta, 0.16)
  glow(ctx, 120, 40, 360, flashback.cyan, 0.1)

  const thumbs = await Promise.all([
    renderCard({ kind: 'heatmap', size: 'square', theme: 'dark', stats: sampleStats('heavy'), scale: 0.4 }),
    renderCard({ kind: 'copilot', size: 'portrait', theme: 'dark', stats: sampleStats('heavy'), scale: 0.4 }),
    renderCard({ kind: 'summary', size: 'portrait', theme: 'dark', stats: sampleStats('heavy'), scale: 0.4 }),
  ])
  const place = (t: (typeof thumbs)[number], cx: number, cy: number, h: number, angle: number) => {
    const wd = (t.width / t.height) * h
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate((angle * Math.PI) / 180)
    ctx.shadowColor = 'rgba(0,0,0,0.55)'
    ctx.shadowBlur = 36
    ctx.shadowOffsetY = 14
    ctx.fillStyle = gray[5]
    ctx.beginPath()
    ctx.roundRect(-wd / 2, -h / 2, wd, h, 18)
    ctx.fill()
    ctx.shadowColor = 'transparent'
    ctx.clip()
    ctx.drawImage(t.canvas as CanvasImageSource, -wd / 2, -h / 2, wd, h)
    ctx.restore()
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate((angle * Math.PI) / 180)
    ctx.strokeStyle = 'rgba(255,255,255,0.16)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.roundRect(-wd / 2, -h / 2, wd, h, 18)
    ctx.stroke()
    ctx.restore()
  }
  place(thumbs[0]!, 700, 410, 300, -7)
  place(thumbs[1]!, 1050, 300, 440, 6)
  place(thumbs[2]!, 880, 300, 500, -1)

  // The mark, never scaled non-uniformly.
  mark(ctx, 72, 72, 76 * (MARK_W / MARK_H), green[4])

  ctx.fillStyle = '#ffffff'
  ctx.textBaseline = 'alphabetic'
  ctx.font = font(800, 84)
  ctx.fillText('GitHub', 72, 330)
  ctx.fillStyle = green[3]
  ctx.font = font(800, 72)
  ctx.fillText('Flashback', 72, 420)

  ctx.fillStyle = gray[3]
  ctx.font = font(500, 28)
  ctx.fillText('Rewind your year on GitHub, with a video', 72, 490)
  ctx.fillText('and a few shareable cards.', 72, 528)

  ctx.fillStyle = gray[4]
  ctx.font = `600 22px ${SANS}`
  ctx.fillText('Unofficial. Made in your browser. No sign-in.', 72, 580)
  return c.toDataURL('image/png')
}

async function featured(): Promise<Record<string, string>> {
  const stats = sampleStats('heavy', 2025)
  const repo = demoRepoStats(2025)
  const renders = {
    'profile-card-portrait.webp': renderCard({ stats, kind: 'trading', size: 'portrait', theme: 'dark' }),
    'profile-daily-driver-wide.webp': renderCard({ stats, kind: 'trading', size: 'landscape', theme: 'dark' }),
    'profile-card-square.webp': renderCard({ stats, kind: 'trading', size: 'square', theme: 'dark' }),
    'profile-contributions-light.webp': renderCard({ stats, kind: 'heatmap', size: 'square', theme: 'light' }),
    'repo-card-green.webp': renderRepoCard({ stats: repo, size: 'square', theme: 'dark' }),
    'repo-card-purple.webp': renderRepoCard({ stats: repo, size: 'square', theme: 'spectrum' }),
    'repo-commit-pulse.webp': renderRepoCard({ stats: repo, size: 'landscape', design: 'pulse', theme: 'mona-purple' }),
  }
  return Object.fromEntries(await Promise.all(Object.entries(renders).map(async ([name, render]) => {
    const card = await render
    const { c, ctx } = canvas(Math.round(card.width / card.height * 480), 480)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(card.canvas, 0, 0, c.width, c.height)
    return [name, c.toDataURL('image/webp', 0.82)]
  })))
}

async function main() {
  await loadFonts()
  const job = new URLSearchParams(location.search).get('job') ?? 'og'
  const out: Record<string, string> = {}
  if (job === 'og') out['og-image.png'] = await og()
  else if (job === 'featured') Object.assign(out, await featured())
  else {
    out['icon-192.png'] = await icon(192, 0.2)
    out['icon-512.png'] = await icon(512, 0.2)
    out['apple-touch-icon.png'] = await icon(180, 0.2)
  }
  w.__polishOut = out
  w.__polishReady = true
}

main().catch((e) => {
  document.body.textContent = String(e)
  w.__polishReady = true
})
