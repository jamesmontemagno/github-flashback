// Node driver for the export spike: drives harness/export.html in a real browser and saves artifacts to _shots\.
//   node harness/run-export.mjs <scenario> [--browser chromium|shell|msedge] [--aspect vertical|landscape|square]
//        [--duration 8] [--audio soundtrack|click|none] [--format mp4|webm] [--fallback] [--abort-ms N] [--name x]
// scenarios: detect | audio | export
import { execFile } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { chromium } from '@playwright/test'

const run = promisify(execFile)
const args = process.argv.slice(2)
const scenario = args[0] ?? 'detect'
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : fallback
}
const has = (name) => args.includes(`--${name}`)

const browserName = flag('browser', 'shell')
const url = flag('url', 'http://localhost:5205/wrapped/harness/export.html')
const outDir = join('_shots', browserName)
mkdirSync(outDir, { recursive: true })

const launchOptions = {
  headless: !has('headed'),
  args: ['--autoplay-policy=no-user-gesture-required', '--enable-precise-memory-info'],
}
const playwrightBrowsers = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright')
if (browserName === 'msedge') launchOptions.channel = 'msedge'
// The installed browser builds are older than the revision this Playwright expects, so point at them directly.
else if (browserName === 'chromium') {
  launchOptions.executablePath = join(playwrightBrowsers, 'chromium-1243', 'chrome-win64', 'chrome.exe')
} else {
  launchOptions.executablePath = join(
    playwrightBrowsers,
    'chromium_headless_shell-1243',
    'chrome-headless-shell-win64',
    'chrome-headless-shell.exe',
  )
}

async function workingSetMB() {
  try {
    const { stdout } = await run('powershell', [
      '-NoProfile',
      '-Command',
      "(Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*playwright_chromiumdev_profile*' } | Measure-Object -Property WorkingSetSize -Sum).Sum",
    ])
    return Math.round(Number(stdout.trim()) / 1048576)
  } catch {
    return -1
  }
}

const browser = await chromium.launch(launchOptions)
const page = await browser.newPage()
page.on('console', (msg) => {
  if (msg.type() === 'warning' || msg.type() === 'error') console.log(`[page ${msg.type()}]`, msg.text())
})
page.on('pageerror', (error) => console.log('[pageerror]', error.message))
page.setDefaultTimeout(0)
await page.goto(url)
await page.waitForFunction(() => typeof window.harness !== 'undefined')
console.log(`browser: ${browserName} ${browser.version()}`)

async function save(which, fileName) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.evaluate(([w, n]) => window.harness.download(w, n), [which, fileName]),
  ])
  const path = join(outDir, fileName)
  await download.saveAs(path)
  return path
}

try {
  if (scenario === 'detect') {
    const report = await page.evaluate(() => window.harness.detect())
    writeFileSync(join(outDir, 'detect.json'), JSON.stringify(report, null, 2))
    console.log(JSON.stringify(report, null, 2))
  } else if (scenario === 'levels') {
    console.table(
      await page.evaluate((options) => window.harness.layerLevels(options), {
        only: has('only') ? flag('only').split(',') : undefined,
      }),
    )
  } else if (scenario === 'profile') {
    const seconds = Number(flag('seconds', 10))
    console.log(
      JSON.stringify(
        await page.evaluate(
          (options) => window.harness.profileAudio(options),
          { seconds, only: has('only') ? flag('only').split(',') : undefined, jitOnly: has('jit-only') },
        ),
        null,
        2,
      ),
    )
  } else if (scenario === 'audio') {
    const report = await page.evaluate((seed) => window.harness.renderAudio({ seed }), Number(flag('seed', 20260101)))
    console.log(JSON.stringify(report, null, 2))
    const path = await save('wav', flag('name', 'soundtrack.wav'))
    console.log('saved', path)
  } else if (scenario === 'probe') {
    const lines = await page.evaluate(
      (o) => window.harness.recorderProbe(o),
      { clock: flag('clock', 'audio'), carrier: has('carrier'), settleMs: Number(flag('settle', 0)), remux: has('remux') },
    )
    console.log(lines.join('\n'))
    console.log('saved', await save('video', flag('name', 'probe.webm')))
  } else if (scenario === 'export') {
    const options = {
      aspect: flag('aspect', 'vertical'),
      duration: Number(flag('duration', 8)),
      audio: flag('audio', 'soundtrack'),
      format: flag('format', undefined),
      forceFallback: has('fallback'),
      abortAfterMs: has('abort-ms') ? Number(flag('abort-ms')) : undefined,
    }
    const samples = []
    let sampling = true
    const sampler = (async () => {
      while (sampling) {
        samples.push(await workingSetMB())
        await new Promise((r) => setTimeout(r, 2000))
      }
    })()
    const report = await page.evaluate((o) => window.harness.exportProject(o), options)
    sampling = false
    await sampler
    report.processWorkingSetMB = { samples, peak: Math.max(...samples) }
    report.memory = report.memory.filter((_, i, a) => i % Math.max(1, Math.floor(a.length / 12)) === 0)
    console.log(JSON.stringify(report, null, 2))
    if (report.ok) {
      const name = flag('name', report.fileName.replace(/^github-unwrapped-\d+-octocat-/, `t-${browserName}-`))
      console.log('saved', await save('video', name))
    }
  } else {
    throw new Error(`unknown scenario ${scenario}`)
  }
} finally {
  await browser.close()
}
