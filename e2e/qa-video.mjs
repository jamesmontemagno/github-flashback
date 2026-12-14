// Real MP4 export through the production preview build in Edge, validated with ffprobe + ffmpeg.
//   node e2e/qa-video.mjs [--url http://localhost:5213/] [--only heavy-vertical,...] [--out _shots/qa-video] [--save-dialog]
// Headless Edge cannot show the Save dialog, so by default the app falls back to a normal download. --save-dialog swaps in
// a stand-in Save dialog that hands the file the app writes to this script, so the Chrome and Edge path is validated too.
// The Copilot cases use Node 24 to load the same TypeScript export fixture as the app.
// Needs a running `vite preview` (see README of this script's header) and msedge (H.264/AAC).
import { execFile } from 'node:child_process'
import { mkdirSync, openSync, readSync, closeSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { chromium } from '@playwright/test'
import { mockNetwork, showChapter, showRepoChapter, waitForMockedReport } from './qa-mock.mjs'

const run = promisify(execFile)
const args = process.argv.slice(2)
const flag = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d)
const base = flag('url', 'http://localhost:5213/')
const only = flag('only', '')?.split(',').filter(Boolean)
const outDir = flag('out', join('_shots', 'qa-video'))
const saveDialog = args.includes('--save-dialog')
mkdirSync(outDir, { recursive: true })

const aspects = {
  vertical: { label: /9:16|vertical|story/i, w: 1080, h: 1920 },
  square: { label: /1:1|square/i, w: 1080, h: 1080 },
  landscape: { label: /16:9|landscape/i, w: 1920, h: 1080 },
}
// The scene plan adapts to visible content, so each export is checked against its own preview duration.
const cases = [
  { id: 'heavy-vertical', route: '#/demo', aspect: 'vertical' },
  { id: 'heavy-square', route: '#/demo', aspect: 'square' },
  { id: 'heavy-landscape', route: '#/demo', aspect: 'landscape' },
  { id: 'light-vertical', route: '#/demo?variant=light', aspect: 'vertical' },
  { id: 'nocopilot-vertical', route: '#/demo?variant=no-copilot', aspect: 'vertical' },
  { id: 'boost-vertical', route: '#/demo?variant=boost', aspect: 'vertical' },
  { id: 'zero-vertical', route: '#/u/monalisa?year=2025', mock: 'zero', aspect: 'vertical' },
  // A Copilot export blended in: the full cut gains three scenes (about a minute), the Copilot-only cut is short.
  { id: 'copilot-full-vertical', route: '#/demo', example: true, aspect: 'vertical' },
  { id: 'copilot-only-vertical', route: '#/demo', example: true, kind: /AI usage only/i, aspect: 'vertical' },
  { id: 'copilot-only-landscape', route: '#/demo', example: true, kind: /AI usage only/i, aspect: 'landscape' },
  { id: 'repo-recap-vertical', route: '#/repo/octocat/Hello-World?year=2024&demo=1', repo: true, aspect: 'vertical' },
  { id: 'repo-recap-square', route: '#/repo/octocat/Hello-World?year=2024&demo=1', repo: true, aspect: 'square' },
  { id: 'repo-recap-landscape', route: '#/repo/octocat/Hello-World?year=2024&demo=1', repo: true, aspect: 'landscape' },
  { id: 'repo-thanks-vertical', route: '#/repo/octocat/Hello-World?year=2024&demo=1', repo: true, kind: /contributor thanks/i, aspect: 'vertical' },
  { id: 'repo-thanks-square', route: '#/repo/octocat/Hello-World?year=2024&demo=1', repo: true, kind: /contributor thanks/i, aspect: 'square' },
  { id: 'repo-thanks-landscape', route: '#/repo/octocat/Hello-World?year=2024&demo=1', repo: true, kind: /contributor thanks/i, aspect: 'landscape' },
].filter((c) => !only.length || only.includes(c.id))

const probe = async (file) =>
  JSON.parse((await run('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file])).stdout)

function boxOrder(file) {
  const fd = openSync(file, 'r')
  const order = []
  let pos = 0
  const size = statSync(file).size
  const head = Buffer.alloc(16)
  while (pos < size && order.length < 12) {
    readSync(fd, head, 0, 16, pos)
    let len = head.readUInt32BE(0)
    if (len === 1) len = Number(head.readBigUInt64BE(8))
    order.push(head.toString('latin1', 4, 8))
    if (len < 8) break
    pos += len
  }
  closeSync(fd)
  return order
}

async function lumas(file, seek) {
  const vf = 'signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-'
  const a = seek ? ['-sseof', '-0.3'] : []
  const { stdout } = await run('ffmpeg', ['-v', 'error', ...a, '-i', file, ...(seek ? [] : ['-frames:v', '1']), '-vf', vf, '-f', 'null', '-'], { maxBuffer: 1 << 26 })
  const vals = [...stdout.matchAll(/YAVG=([\d.]+)/g)].map((m) => Number(m[1]))
  return vals.at(seek ? -1 : 0)
}

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] })
console.log('browser: msedge', browser.version())
const rows = []
let failures = 0

for (const c of cases) {
  const t0 = Date.now()
  const row = { id: c.id }
  const problems = []
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true })
  const page = await ctx.newPage()
  page.setDefaultTimeout(60_000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const written = []
  if (saveDialog) {
    await page.exposeFunction('qaWriteChunk', (name, base64) => written.push({ name, bytes: Buffer.from(base64, 'base64') }))
    await page.addInitScript(() => {
      window.showSaveFilePicker = async (options) => ({
        name: options.suggestedName,
        getFile: async () => new File([], options.suggestedName),
        remove: async () => {},
        createWritable: async () => {
          const parts = []
          return {
            write: async (data) => void parts.push(data),
            abort: async () => {},
            close: async () => {
              const blob = new Blob(parts)
              for (let at = 0; at < blob.size; at += 1 << 20) {
                const url = await new Promise((resolve) => {
                  const reader = new FileReader()
                  reader.onload = () => resolve(String(reader.result))
                  reader.readAsDataURL(blob.slice(at, at + (1 << 20)))
                })
                await window.qaWriteChunk(options.suggestedName, url.slice(url.indexOf(',') + 1))
              }
            },
          }
        },
      })
    })
  }
  await mockNetwork(page, c.mock ?? 'ok')
  // Exercise the in-product initials for offline playback, not the QA mock's blank avatar swatch.
  await page.route('https://avatars.githubusercontent.com/**', (route) => route.abort())
  try {
    if (c.mock) await page.clock.install()
    const year = 2025
    await page.goto(`${base}${c.route}${c.example ? `?year=${year}` : ''}`)
    if (c.mock) {
      await waitForMockedReport(page, '[data-testid="report-ready"], .wr-chapter-progress')
      if (await page.getByTestId('report-ready').isVisible()) await page.getByRole('button', { name: 'View stats instead' }).click()
    }
    if (c.repo) {
      await showRepoChapter(page, 'Video')
    } else {
      await page.getByRole('navigation', { name: 'Your Flashback chapters' }).waitFor({ timeout: 60_000 })
      if (c.example) {
        const { buildExampleExport } = await import('../src/copilotCli/fixture.ts')
        await showChapter(page, 'AI')
        const section = page.locator('#section-copilot-cli')
        await section.locator('.wr-cli-intake input[type=file]').setInputFiles({
          name: 'copilot-usage.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(buildExampleExport(year))),
        })
        await section.getByTestId('copilot-surfaces').waitFor()
      }
      await showChapter(page, 'Video')
      await page.locator('#section-video').scrollIntoViewIfNeeded()
    }
    const panel = page.getByTestId('video-panel')
    await panel.waitFor({ timeout: 60_000 })
    if (c.kind) await panel.getByRole('radio', { name: c.kind }).click()
    await panel.getByRole('radio', { name: aspects[c.aspect].label }).click()
    const dl = panel.getByRole('button', { name: /^Download/ })
    await page.waitForFunction(() => !document.querySelector('[data-testid="video-panel"] button[aria-label^="Download"]')?.disabled, null, { timeout: 120_000 })
    const previewDuration = Number(await panel.getByRole('slider', { name: 'Seek' }).getAttribute('max'))
    if (!Number.isFinite(previewDuration) || previewDuration <= 0) throw new Error('Invalid preview duration')
    row.format = (await dl.getAttribute('aria-label')) ?? ''
    // Saving starts with the Save dialog, straight from the click, with no preview step; the render goes into the chosen file.
    let file
    if (saveDialog) {
      await dl.click()
      await panel.locator('.vp-saved').waitFor({ timeout: 8 * 60_000 })
      const name = written[0]?.name
      if (!name) throw new Error('the Save dialog stand-in received no file')
      file = join(outDir, `${c.id}-${name}`)
      writeFileSync(file, Buffer.concat(written.map((chunk) => chunk.bytes)))
    } else {
      const [download] = await Promise.all([page.waitForEvent('download', { timeout: 8 * 60_000 }), dl.click()])
      file = join(outDir, `${c.id}-${download.suggestedFilename()}`)
      await download.saveAs(file)
      await panel.locator('.vp-saved').waitFor()
    }
    const note = (await panel.locator('.vp-saved').innerText()).trim()
    if (!note.startsWith(saveDialog ? 'Saved ' : 'Downloaded ')) problems.push(`unexpected save note: ${note}`)
    if (await panel.locator('video, a[download]').count()) problems.push('a preview or save link is shown')
    row.file = file
    row.exportSec = Math.round((Date.now() - t0) / 1000)

    const info = await probe(file)
    const v = info.streams.find((s) => s.codec_type === 'video')
    const a = info.streams.find((s) => s.codec_type === 'audio')
    const [fn, fd] = (v?.avg_frame_rate ?? '0/1').split('/').map(Number)
    const fps = fd ? fn / fd : 0
    const dur = Number(info.format.duration)
    const bytes = statSync(file).size
    const boxes = boxOrder(file)
    const first = await lumas(file, false)
    const last = await lumas(file, true)
    Object.assign(row, {
      codec: v?.codec_name, pix: v?.pix_fmt, res: `${v?.width}x${v?.height}`, fps: +fps.toFixed(2), dur: +dur.toFixed(2),
      audio: a ? `${a.codec_name} ${a.channels}ch ${a.sample_rate}Hz` : 'none', MB: +(bytes / 1048576).toFixed(2),
      moovFirst: boxes.indexOf('moov') >= 0 && boxes.indexOf('moov') < boxes.indexOf('mdat'), lumaFirst: first, lumaLast: last,
    })
    const ext = file.split('.').pop()
    if (ext !== 'mp4') problems.push(`container ${ext} (expected mp4)`)
    if (v?.codec_name !== 'h264') problems.push(`codec ${v?.codec_name}`)
    if (v?.pix_fmt !== 'yuv420p') problems.push(`pix_fmt ${v?.pix_fmt}`)
    if (row.res !== `${aspects[c.aspect].w}x${aspects[c.aspect].h}`) problems.push(`resolution ${row.res}`)
    if (Math.abs(dur - previewDuration) > 0.1) problems.push(`duration ${dur} (preview ${previewDuration})`)
    if (c.repo && dur > (c.kind ? 20 : 45)) problems.push(`repo runtime exceeds the cut budget: ${dur}`)
    if (!a || a.codec_name !== 'aac') problems.push('no aac audio')
    if (Math.abs(fps - 30) > 0.5) problems.push(`fps ${fps}`)
    if (bytes < 200_000 || bytes > 150 * 1048576) problems.push(`size ${bytes}`)
    if (!row.moovFirst) problems.push(`moov not first (${boxes.join(',')})`)
    if (!(first > 10)) problems.push(`frame 0 too dark (${first})`)
    if (!(last > 10)) problems.push(`last frame too dark (${last})`)
    if (errors.length) problems.push(`page errors: ${errors.join(' | ')}`)
  } catch (e) {
    problems.push(`export failed: ${e instanceof Error ? e.message : e}`)
  }
  row.result = problems.length ? `FAIL ${problems.join('; ')}` : 'ok'
  if (problems.length) failures++
  rows.push(row)
  console.log(JSON.stringify(row))
  await ctx.close()
}
await browser.close()
console.table(rows.map(({ file: _file, ...r }) => r))
if (failures) {
  console.error(`${failures} video case(s) failed`)
  process.exit(1)
}
console.log(`${rows.length} video case(s) valid`)
