// Usage: node harness/cards-shots.mjs "<query>" <outfile> [width]   e.g. "kind=summary&size=landscape&theme=dark" cards-summary-landscape
import { chromium } from '@playwright/test'
const [query, name, width = '1400'] = process.argv.slice(2)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? 'C:/Users/jamont/AppData/Local/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-win64/chrome-headless-shell.exe' })
const page = await browser.newPage({ viewport: { width: Number(width), height: 900 } })
page.on('console', (m) => m.type() === 'error' && console.log('console:', m.text()))
page.on('pageerror', (e) => console.log('pageerror:', e.message))
await page.goto(`http://localhost:5206/wrapped/harness/cards.html?${query}`)
await page.waitForFunction('window.__cardsReady === true', null, { timeout: 120000 })
await page.waitForTimeout(300)
console.log(await page.textContent('#status'))
await page.screenshot({ path: `_shots/${name}.png`, fullPage: true })
await browser.close()
