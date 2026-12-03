// Contact sheet of every video scene at its settled frame, straight from the dev server.
//   node e2e/qa-scenes.mjs [--url http://localhost:5214/wrapped/] [--aspect vertical|square|landscape] [--variant heavy|light|no-copilot|boost|copilot-local|copilot-only] [--only copilot,archetype] [--thumb 540] [--out _shots/scenes.png]
// Needs `vite` running (dev server, so /src modules are importable).
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { chromium } from '@playwright/test'

const args = process.argv.slice(2)
const flag = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d)
const base = flag('url', 'http://localhost:5214/wrapped/').replace(/\/?$/, '/')
const aspect = flag('aspect', 'vertical')
const variant = flag('variant', 'heavy')
const out = flag('out', `_shots/scenes-${variant}-${aspect}.png`)
const only = flag('only', '') // comma-separated scene ids, e.g. copilot,archetype
const thumbOverride = Number(flag('thumb', 0)) // thumbnail width in px
mkdirSync(dirname(out), { recursive: true })

const browser = await chromium.launch({ channel: 'msedge' }).catch(() => chromium.launch())
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } })
page.on('pageerror', (e) => console.error('pageerror', e.message))
await page.goto(base, { waitUntil: 'load' })

const dataUrl = await page.evaluate(
  async ([aspect, variant, only, thumbOverride]) => {
    const root = location.pathname.replace(/\/?$/, '/')
    const { buildVideoProject } = await import(`${root}src/video/timeline/index.ts`)
    const { sampleStats } = await import(`${root}src/stats/sample.ts`)
    const { sampleStatsWithLocalCopilot } = await import(`${root}src/copilotCli/sample.ts`)
    const stats = variant === 'copilot-local' || variant === 'copilot-only' ? sampleStatsWithLocalCopilot() : sampleStats(variant)
    const project = buildVideoProject(stats, { aspect, ...(variant === 'copilot-only' ? { kind: 'copilot' } : {}) })
    await project.preload()
    const { width, height } = project.size
    const wanted = only ? only.split(',') : null
    const scenes = wanted ? project.scenes.filter((s) => wanted.includes(s.id)) : project.scenes
    const defCols = aspect === 'landscape' ? 3 : aspect === 'square' ? 4 : 8
    const cols = wanted ? Math.min(defCols, scenes.length) : defCols
    const thumbW = thumbOverride || (aspect === 'landscape' ? 640 : aspect === 'square' ? 400 : 250)
    const thumbH = Math.round((thumbW * height) / width)
    const rows = Math.ceil(scenes.length / cols)
    const sheet = document.createElement('canvas')
    sheet.width = cols * thumbW
    sheet.height = rows * thumbH
    const sctx = sheet.getContext('2d')
    sctx.fillStyle = '#000'
    sctx.fillRect(0, 0, sheet.width, sheet.height)
    const frame = document.createElement('canvas')
    frame.width = width
    frame.height = height
    const fctx = frame.getContext('2d')
    scenes.forEach((scene, i) => {
      const t = Math.max(scene.start + 0.2, scene.end - 0.75)
      fctx.clearRect(0, 0, width, height)
      project.renderFrame(fctx, t)
      sctx.drawImage(frame, (i % cols) * thumbW, Math.floor(i / cols) * thumbH, thumbW, thumbH)
      sctx.fillStyle = '#fff'
      sctx.font = '12px sans-serif'
      sctx.fillText(scene.id, (i % cols) * thumbW + 6, Math.floor(i / cols) * thumbH + thumbH - 6)
    })
    return sheet.toDataURL('image/png')
  },
  [aspect, variant, only, thumbOverride],
)
writeFileSync(out, Buffer.from(dataUrl.split(',')[1], 'base64'))
console.log(`wrote ${out}`)
await browser.close()
