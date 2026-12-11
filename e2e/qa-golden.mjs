// Golden-image regression for the share cards.
//   npm run test:golden                -> compare against e2e/__golden__/*.png
//   npm run test:golden -- --update    -> (re)write the goldens
// Renders from sampleStats('heavy') in the Playwright chromium shell: no timers, fonts awaited by renderCard.
import { chromium } from '@playwright/test'
import { spawn, execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import pixelmatch from 'pixelmatch'
import { PNG } from 'pngjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const goldenDir = join(root, 'e2e', '__golden__')
const diffDir = join(root, '_shots', 'qa-golden-diff')
const update = process.argv.includes('--update')
const port = 5212
const localShell = `${process.env.LOCALAPPDATA}/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-win64/chrome-headless-shell.exe`
const executablePath = process.env.QA_CHROMIUM ?? process.env.CHROMIUM_PATH ?? (existsSync(localShell) ? localShell : undefined)

/** [kind, size, theme] */
const matrix = [
  ['summary', 'story', 'dark'],
  ['summary', 'story', 'spectrum'],
  ['summary', 'story', 'pearl'],
  ['heatmap', 'story', 'dark'],
  ['heatmap', 'story', 'spectrum'],
  ['heatmap', 'story', 'pearl'],
  ['copilot', 'story', 'pearl'],
  ['archetype', 'story', 'spectrum'],
  ['summary', 'landscape', 'vhs'],
  ['summary', 'story', 'vhs'],
  ['summary', 'square', 'polaroid'],
  ['heatmap', 'story', 'polaroid'],
  ['archetype', 'story', 'sunset'],
  ['summary', 'landscape', 'sunset'],
]

const MAX_DIFF_RATIO = 0.0005 // 0.05% of pixels
const PIXEL_THRESHOLD = 0.1

const harnessURL = `http://localhost:${port}/harness/qa-golden.html`
const isUp = async () => fetch(harnessURL).then((r) => r.ok, () => false)

let server = null
if (!(await isUp())) {
  server = spawn('cmd.exe', ['/c', `npx vite --port ${port} --strictPort --bypass-lock`], { cwd: root, stdio: 'ignore', windowsHide: true })
  for (let i = 0; i < 60 && !(await isUp()); i++) await new Promise((r) => setTimeout(r, 500))
  if (!(await isUp())) {
    server.kill()
    throw new Error('vite dev server did not start')
  }
}

let failed = 0
const browser = await chromium.launch(existsSync(executablePath) ? { executablePath } : {})
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } })
  await page.goto(harnessURL)
  await page.waitForFunction('window.__goldenReady === true')
  mkdirSync(goldenDir, { recursive: true })
  for (const [kind, size, theme] of matrix) {
    const name = `${kind}-${size}-${theme}.png`
    const b64 = await page.evaluate(([k, s, t]) => window.__renderPng(k, s, t), [kind, size, theme])
    const actualBuf = Buffer.from(b64, 'base64')
    const file = join(goldenDir, name)
    if (update || !existsSync(file)) {
      writeFileSync(file, actualBuf)
      console.log(`${update ? 'UPDATED' : 'CREATED'} ${name} (${Math.round(actualBuf.length / 1024)}KB)`)
      continue
    }
    const actual = PNG.sync.read(actualBuf)
    const golden = PNG.sync.read(readFileSync(file))
    if (actual.width !== golden.width || actual.height !== golden.height) {
      failed++
      console.log(`FAIL ${name}: size ${actual.width}x${actual.height} vs golden ${golden.width}x${golden.height}`)
      continue
    }
    const diff = new PNG({ width: actual.width, height: actual.height })
    const bad = pixelmatch(actual.data, golden.data, diff.data, actual.width, actual.height, { threshold: PIXEL_THRESHOLD })
    const ratio = bad / (actual.width * actual.height)
    if (ratio > MAX_DIFF_RATIO) {
      failed++
      mkdirSync(diffDir, { recursive: true })
      writeFileSync(join(diffDir, name), PNG.sync.write(diff))
      writeFileSync(join(diffDir, `actual-${name}`), actualBuf)
      console.log(`FAIL ${name}: ${bad} px differ (${(ratio * 100).toFixed(3)}% > ${MAX_DIFF_RATIO * 100}%) -> _shots/qa-golden-diff/${name}`)
    } else console.log(`ok   ${name}: ${bad} px differ (${(ratio * 100).toFixed(4)}%)`)
  }
} finally {
  await browser.close()
  if (server?.pid) {
    try {
      execFileSync('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' })
    } catch {
      /* already gone */
    }
  }
}
console.log(failed ? `${failed} golden mismatch(es)` : `${matrix.length} golden image(s) match`)
process.exit(failed ? 1 : 0)
