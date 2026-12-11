// Re-renders the README screenshots from the demo routes (sample data, no network).
// Needs `vite preview` (or dev) running at POLISH_BASE. Usage: node e2e/readme-shots.mjs
import { mkdirSync } from 'node:fs'
import { BASE, launch } from './polish-util.mjs'
import { mockNetwork } from './polish-mock.mjs'
import { showChapter, showRepoChapter } from './qa-mock.mjs'

const OUT = 'docs/screenshots'
mkdirSync(OUT, { recursive: true })
const browser = await launch()
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
const page = await ctx.newPage()
await mockNetwork(page, 'ok')
// Show the offline initials rather than the network mock's blank avatar swatch.
await page.route('https://avatars.githubusercontent.com/**', (route) => route.abort())

const open = async (hash) => {
  await page.goto(BASE + hash)
  await page.reload()
  await page.waitForTimeout(1500)
}
const scrollAll = async () => {
  for (let i = 0; i < 40; i++) {
    await page.mouse.wheel(0, 700)
    await page.waitForTimeout(90)
  }
  await page.waitForTimeout(1200)
}
const section = async (id, name) => {
  const chapter = { video: 'Video', cards: 'Share', copilot: 'AI', badge: 'Share', years: 'Activity', boost: 'Work' }[id]
  if (chapter) await showChapter(page, chapter)
  const el = page.locator(`#section-${id}`)
  await el.scrollIntoViewIfNeeded()
  await page.waitForTimeout(1600)
  if (id === 'video') await el.getByText('Preparing audio…', { exact: true }).waitFor({ state: 'hidden' })
  // Sticky nav overlays would be baked into the element screenshot.
  const hidden = await page.evaluate(() => {
    const list = []
    for (const n of document.querySelectorAll('body *')) {
      const pos = getComputedStyle(n).position
      if ((pos === 'sticky' || pos === 'fixed') && !n.closest('[id^="section-"]')) {
        n.dataset.prevVis = n.style.visibility
        n.style.visibility = 'hidden'
        list.push(true)
      }
    }
    return list.length
  })
  await el.screenshot({ path: `${OUT}/${name}.png` })
  await page.evaluate(() => {
    for (const n of document.querySelectorAll('[data-prev-vis]')) {
      n.style.visibility = n.dataset.prevVis
      delete n.dataset.prevVis
    }
  })
  console.log('wrote', name, hidden ? `(hid ${hidden} sticky)` : '')
}

await open('')
await page.screenshot({ path: `${OUT}/landing.png` })
console.log('wrote landing')

await open('#/demo')
await scrollAll()
await page.evaluate(() => scrollTo(0, 0))
await page.waitForTimeout(600)
await page.screenshot({ path: `${OUT}/dashboard.png` })
await section('video', 'video')
await section('cards', 'cards')
await section('copilot', 'copilot')
await section('badge', 'badge')
await section('years', 'years')

await open('#/demo?variant=boost')
await scrollAll()
await section('boost', 'boost')

await open('#/compare/octocat/hubot?year=2024&demo=1')
await page.waitForTimeout(2500)
await page.screenshot({ path: `${OUT}/compare.png`, fullPage: false })
console.log('wrote compare')

await open('#/repo/octocat/Hello-World?year=2024&demo=1')
await page.waitForTimeout(2500)
await page.screenshot({ path: `${OUT}/repo.png`, fullPage: false })
console.log('wrote repo')
const screenshotStyle = '.wr-header, .wr-chapter-progress { visibility: hidden !important; }'
const repoFaq = page.locator('.wr-data-faq')
await repoFaq.getByText('How these numbers were made', { exact: true }).click()
await repoFaq.screenshot({
  path: `${OUT}/repo-faq.png`, animations: 'disabled',
  style: `${screenshotStyle} .wr-faq-cover { position: static !important; }`,
})
console.log('wrote repo-faq')

await page.locator('.rp-more').screenshot({ path: `${OUT}/repo-more.png`, style: screenshotStyle, animations: 'disabled' })
console.log('wrote repo-more')
await showRepoChapter(page, 'Releases')
await page.getByRole('figure', { name: 'Releases by month' }).screenshot({ path: `${OUT}/repo-releases.png`, style: screenshotStyle, animations: 'disabled' })
console.log('wrote repo-releases')
await showRepoChapter(page, 'Share')
const repoPreview = page.getByTestId('repo-share').locator('.cg-carousel')
await repoPreview.locator('canvas').waitFor()
await repoPreview.screenshot({ path: `${OUT}/repo-share.png`, style: screenshotStyle, animations: 'disabled' })
console.log('wrote repo-share')

await open('#/copilot/report?year=2025&demo=1')
await page.screenshot({ path: `${OUT}/ai-usage.png`, fullPage: false })
console.log('wrote ai-usage')

await browser.close()
