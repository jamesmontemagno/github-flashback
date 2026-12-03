// Usage: node harness/polish-assets.mjs  (dev server on :5210 must be running). Writes public/og-image.png + icons.
import { chromium } from '@playwright/test'
import { writeFileSync, mkdirSync } from 'node:fs'

mkdirSync('public', { recursive: true })
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM_PATH ??
    'C:/Users/jamont/AppData/Local/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-win64/chrome-headless-shell.exe',
})
for (const job of ['og', 'icons']) {
  const page = await browser.newPage()
  page.on('pageerror', (e) => console.error('pageerror', e.message))
  await page.goto(`http://localhost:5210/wrapped/harness/polish.html?job=${job}`)
  await page.waitForFunction(() => window.__polishReady === true, null, { timeout: 60000 })
  const out = await page.evaluate(() => window.__polishOut)
  for (const [name, url] of Object.entries(out ?? {})) {
    writeFileSync(`public/${name}`, Buffer.from(url.split(',')[1], 'base64'))
    console.log('wrote', name)
  }
  await page.close()
}
await browser.close()
