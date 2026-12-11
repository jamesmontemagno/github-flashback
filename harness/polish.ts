/**
 * Composes the social preview, PWA icons, and featured sample cards from the actual renderers.
 * The poster is captured from the DOM; icons and cards are returned as data URLs.
 */
import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { TapeArtwork } from '../src/app/components/FlashbackTape.tsx'
import { currentYear } from '../src/app/years.ts'
import { brandConfig } from '../src/brand/brand.config.ts'
import { drive, flashback } from '../src/brand/colors.ts'
import { MARK_H, MARK_PATH, MARK_STROKE, MARK_W } from '../src/brand/flashbackMark.ts'
import { loadFonts } from '../src/render/index.ts'
import '../src/index.css'
import '../src/app/styles/landing.css'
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

function icon(size: number, padFraction: number) {
  const { c, ctx } = canvas(size, size)
  ctx.fillStyle = flashback.base
  ctx.fillRect(0, 0, size, size)
  const markW = size * (1 - padFraction * 2)
  const markH = markW * (MARK_H / MARK_W)
  mark(ctx, (size - markW) / 2, (size - markH) / 2, markW, flashback.mint)
  return c.toDataURL('image/png')
}

function githubAppIcon() {
  const { c, ctx } = canvas(1024, 1024)
  ctx.fillStyle = drive.ink
  ctx.fillRect(0, 0, c.width, c.height)

  const sunset = ctx.createLinearGradient(0, 80, 0, 944)
  sunset.addColorStop(0, flashback.gold)
  sunset.addColorStop(0.43, flashback.orange)
  sunset.addColorStop(1, flashback.magenta)
  ctx.fillStyle = sunset
  ctx.beginPath()
  ctx.arc(512, 512, 432, 0, 2 * Math.PI)
  ctx.fill()

  // Keep the horizon below the rewind mark so it stays legible at avatar sizes.
  ctx.fillStyle = drive.ink
  for (let i = 0; i < 4; i++) ctx.fillRect(0, 684 + i * 64, c.width, 12 + i * 10)
  mark(ctx, 206, 236, 560, drive.ink)
  return c.toDataURL('image/png')
}

function showPoster() {
  document.getElementById('poster')!.hidden = false
  document.querySelector<HTMLImageElement>('#poster img')!.src = brandConfig.assets.mark
  document.querySelector('#poster h1 span')!.textContent = brandConfig.shortName
  document.querySelector('#poster p')!.textContent = brandConfig.tagline
  document.querySelector('#poster .site')!.textContent = brandConfig.siteLabel
  createRoot(document.getElementById('art')!).render(createElement(TapeArtwork, { year: currentYear(), kind: 'profile' }))
}

async function featured(): Promise<Record<string, string>> {
  const stats = sampleStats('heavy', 2025)
  const repo = demoRepoStats(2025)
  const renders = {
    'profile-card-portrait.webp': renderCard({ stats, kind: 'trading', size: 'portrait', theme: 'sunset' }),
    'profile-daily-driver-vhs.webp': renderCard({ stats, kind: 'trading', size: 'landscape', theme: 'vhs' }),
    'profile-card-polaroid.webp': renderCard({ stats, kind: 'trading', size: 'square', theme: 'polaroid' }),
    'profile-contributions-light.webp': renderCard({ stats, kind: 'heatmap', size: 'square', theme: 'light' }),
    'repo-card-green.webp': renderRepoCard({ stats: repo, size: 'square', theme: 'dark' }),
    'repo-card-sunset.webp': renderRepoCard({ stats: repo, size: 'square', theme: 'sunset' }),
    'repo-commit-pulse.webp': renderRepoCard({ stats: repo, size: 'landscape', design: 'pulse', theme: 'sunset' }),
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
  if (job === 'og') showPoster()
  else if (job === 'featured') Object.assign(out, await featured())
  else {
    out['icon-192.png'] = icon(192, 0.2)
    out['icon-512.png'] = icon(512, 0.2)
    out['apple-touch-icon.png'] = icon(180, 0.2)
    out['brand/github-app-logo.png'] = githubAppIcon()
  }
  w.__polishOut = out
  w.__polishReady = true
}

main().catch((e) => {
  document.body.textContent = String(e)
  w.__polishReady = true
})
