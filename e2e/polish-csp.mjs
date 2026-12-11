// CSP + console verification against `vite preview` (build must be fresh). Usage: node e2e/polish-csp.mjs
import { BASE, launch, watch } from './polish-util.mjs'

const browser = await launch({ channel: 'msedge' })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] })
const page = await ctx.newPage()
const sink = { console: [], errors: [], failed: [] }
await watch(page, sink)
const log = (m) => console.log(m)
const step = async (name, fn) => {
  try {
    await fn()
    log(`ok   ${name}`)
  } catch (e) {
    log(`FAIL ${name}: ${String(e.message).split('\n')[0]}`)
  }
}

await step('landing', async () => {
  await page.goto(BASE)
  await page.waitForSelector('text=Start my flashback')
})
for (const variant of ['heavy', 'light', 'no-copilot']) {
  await step(`demo ${variant}`, async () => {
    await page.goto(`${BASE}#/demo${variant === 'heavy' ? '' : `?variant=${variant}`}`)
    await page.reload()
    await page.waitForSelector('[data-testid="video-panel"]', { timeout: 20000 })
    await page.waitForTimeout(1500)
  })
}
await page.goto(`${BASE}#/demo`)
await page.reload()
await step('video play + modes', async () => {
  const panel = page.locator('[data-testid="video-panel"]')
  await panel.scrollIntoViewIfNeeded()
  await page.getByRole('button', { name: 'Play video' }).click()
  await page.waitForTimeout(4000)
  await panel.getByRole('radio').nth(1).click()
  await page.waitForTimeout(1500)
  await panel.getByRole('button', { name: 'Slides' }).click()
  await page.waitForTimeout(800)
  await panel.getByRole('button', { name: 'Next slide' }).click()
})
await step('cards gallery', async () => {
  const gal = page.locator('[data-testid="cards-gallery"]')
  await gal.scrollIntoViewIfNeeded()
  await page.waitForTimeout(2500)
  await gal.getByRole('radio', { name: /Light/i }).first().click()
  await gal.getByRole('radio', { name: /Square/i }).first().click()
  await page.waitForTimeout(1500)
  await gal.locator('.cg-tile').first().click()
  await page.waitForSelector('dialog[open] canvas.cg-big')
  const dl = page.waitForEvent('download', { timeout: 15000 })
  const dlg = page.locator('dialog[open]')
  await dlg.getByRole('button', { name: 'Download PNG' }).click()
  await dl
  await dlg.getByRole('button', { name: 'Copy image' }).click()
  await page.waitForTimeout(800)
  await page.keyboard.press('Escape')
})
await step('MP4 export start + cancel', async () => {
  const panel = page.locator('[data-testid="video-panel"]')
  await panel.scrollIntoViewIfNeeded()
  const btn = panel.getByRole('button', { name: /^Download/ })
  await btn.waitFor()
  await page.waitForFunction(() => !document.querySelector('.vp-export button[disabled]'), null, { timeout: 20000 }).catch(() => {})
  await btn.click()
  await page.waitForTimeout(5000)
  await panel.getByRole('button', { name: 'Cancel export' }).click()
  await page.waitForTimeout(800)
})
await step('share panel', async () => {
  const sp = page.locator('[data-testid="share-panel"]')
  await sp.scrollIntoViewIfNeeded()
  await page.waitForTimeout(2500)
  const btns = sp.getByRole('button', { name: /Copy text|Copy image/ })
  for (let i = 0; i < (await btns.count()); i++) await btns.nth(i).click().catch(() => {})
  await page.waitForTimeout(1500)
})
await step('about', async () => {
  await page.goto(`${BASE}#/about/privacy`)
  await page.waitForTimeout(1200)
  await page.getByRole('button', { name: 'Clear cached data' }).click()
  await page.waitForTimeout(500)
})

const csp = await page.evaluate(() => window.__csp ?? [])
log(`\nCSP violations: ${csp.length}`)
csp.forEach((v) => log('  ' + v))
log(`console errors: ${sink.console.length}`)
sink.console.forEach((v) => log('  ' + v))
log(`page errors: ${sink.errors.length}`)
sink.errors.forEach((v) => log('  ' + v))
log(`failed requests: ${sink.failed.length}`)
sink.failed.forEach((v) => log('  ' + v))
await browser.close()
