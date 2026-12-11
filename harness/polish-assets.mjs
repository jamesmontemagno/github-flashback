// Usage: node harness/polish-assets.mjs [og|icons|featured] (dev server at POLISH_BASE, default :5210).
import { chromium } from '@playwright/test'
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const jobs = process.argv[2] ? [process.argv[2]] : ['og', 'icons']
if (jobs.some((job) => !['og', 'icons', 'featured'].includes(job))) throw new Error('Expected og, icons, or featured')
const base = process.env.POLISH_BASE ?? 'http://localhost:5210/wrapped/'
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM_PATH,
})
try {
  for (const job of jobs) {
    const page = await browser.newPage({ reducedMotion: 'reduce' })
    page.on('pageerror', (e) => console.error('pageerror', e.message))
    await page.goto(`${base}harness/polish.html?job=${job}`)
    await page.waitForFunction(() => window.__polishReady === true, null, { timeout: 60000 })
    const out = await page.evaluate(() => window.__polishOut)
    if (!out) throw new Error(`Could not render ${job} assets: ${await page.locator('body').innerText()}`)
    if (job === 'og') {
      await page.locator('#poster .fb-tape').waitFor()
      await page.locator('#poster img').evaluate((img) => img.decode())
      await page.locator('#poster').screenshot({ path: join('public', 'og-image.png') })
      console.log('wrote og-image.png')
      await page.close()
      continue
    }
    if (!Object.keys(out).length) throw new Error(`No ${job} assets rendered`)
    const directory = job === 'featured' ? join('src', 'assets', 'featured') : 'public'
    mkdirSync(directory, { recursive: true })
    for (const [name, url] of Object.entries(out)) {
      writeFileSync(join(directory, name), Buffer.from(url.split(',')[1], 'base64'))
      console.log('wrote', name)
    }
    await page.close()
  }
} finally {
  await browser.close()
}
