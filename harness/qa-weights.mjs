// Usage: node harness/qa-weights.mjs [size] [port] [out.json]  -> PNG KB per card x theme
import { chromium } from '@playwright/test'
import { writeFileSync } from 'node:fs'

const size = process.argv[2] ?? 'story'
const port = process.argv[3] ?? '5212'
const out = process.argv[4] ?? `_shots/qa-weights-${size}.json`
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? `${process.env.LOCALAPPDATA}/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-win64/chrome-headless-shell.exe` })
const page = await browser.newPage()
await page.goto(`http://localhost:${port}/wrapped/harness/cards.html?test=weights&size=${size}&theme=all`)
await page.waitForFunction('window.__cardsReady === true', null, { timeout: 600000 })
const rows = await page.evaluate('window.__weights')
await browser.close()
const table = {}
for (const r of rows) {
  const [, theme, kind, kb] = r.split('\t')
  ;(table[kind] ??= {})[theme] = parseInt(kb, 10)
}
writeFileSync(out, JSON.stringify(table, null, 1))
const themes = [...new Set(rows.map((r) => r.split('\t')[1]))]
console.log(['kind', ...themes].join('\t'))
let max = 0
let total = 0
for (const [kind, v] of Object.entries(table)) {
  console.log([kind, ...themes.map((t) => v[t])].join('\t'))
  for (const t of themes) {
    max = Math.max(max, v[t])
    total += v[t]
  }
}
console.log('max KB', max, 'total KB', total)
