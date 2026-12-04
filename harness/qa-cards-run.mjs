// Usage: node harness/qa-cards-run.mjs [datasets,comma] [sizes,comma] [theme] [port]
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'

const all = ['heavy', 'no-avatar', 'null-name', 'six-digit', 'seven-digit', 'partial-year', 'no-copilot', 'light', 'zero', 'unicode', 'max-username']
const datasets = process.argv[2] && process.argv[2] !== 'all' ? process.argv[2].split(',') : all
const sizes = process.argv[3] && process.argv[3] !== 'all' ? process.argv[3].split(',') : ['landscape', 'square', 'portrait', 'story']
const theme = process.argv[4] ?? 'dark'
const port = process.argv[5] ?? '5212'
const cols = { landscape: 3, square: 3, portrait: 3, story: 3 }
const scale = { landscape: 0.42, square: 0.46, portrait: 0.46, story: 0.46 }
mkdirSync('_shots', { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? `${process.env.LOCALAPPDATA}/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-win64/chrome-headless-shell.exe` })
const report = []
for (const data of datasets) {
  for (const size of sizes) {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
    page.on('pageerror', (e) => report.push({ card: `${data}/${size}`, kind: 'pageerror', text: e.message, detail: '' }))
    await page.addStyleTag({ content: '' }).catch(() => {})
    await page.goto(`http://localhost:${port}/wrapped/harness/qa-cards.html?data=${data}&size=${size}&theme=${theme}&scale=${scale[size]}`)
    await page.addStyleTag({ content: `#root{grid-template-columns:repeat(${cols[size]},auto)!important}` })
    await page.waitForFunction('window.__qaReady === true', null, { timeout: 120000 })
    const issues = await page.evaluate('window.__qaIssues ?? []')
    const err = await page.evaluate('window.__qaError ?? null')
    if (err) report.push({ card: `${data}/${size}`, kind: 'render-error', text: err, detail: '' })
    report.push(...issues)
    console.log(data, size, 'texts:', await page.evaluate('window.__qaTexts'), 'issues:', issues.length)
    if (process.env.NOSHOT !== '1') await page.screenshot({ path: `_shots/qa-${data}-${size}-${theme}.png`, fullPage: true })
    await page.close()
  }
}
await browser.close()
writeFileSync(`_shots/qa-issues-${theme}.json`, JSON.stringify(report, null, 1))
const byKind = {}
for (const r of report) byKind[r.kind] = (byKind[r.kind] ?? 0) + 1
console.log('issue counts', byKind)
for (const r of report.filter((x) => x.kind !== 'overlap')) console.log(r.card, r.kind, JSON.stringify(r.text), r.detail)
