// Real-network lookup against the published site. Usage: POLISH_BASE=<site url> node e2e/live-lookup.mjs [user] [year]
import { BASE, launch } from './polish-util.mjs'

const user = process.argv[2] ?? 'octocat'
const year = process.argv[3] ?? '2025'
const browser = await launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
const issues = []
page.on('console', (m) => {
  if (/content security policy|refused to/i.test(m.text())) issues.push(m.text())
})
page.on('pageerror', (e) => issues.push(`pageerror: ${e.message}`))

await page.goto(`${BASE}#/u/${user}?year=${year}`, { waitUntil: 'load' })
const started = Date.now()
try {
  await page.waitForSelector('#section-numbers', { timeout: 240000 })
  const text = await page.locator('main').innerText()
  console.log(`dashboard for ${user} ${year} after ${Math.round((Date.now() - started) / 1000)}s, ${text.length} chars`)
  console.log(text.split('\n').filter(Boolean).slice(0, 14).join(' | '))
} catch {
  console.log('dashboard did not render; page text:')
  console.log((await page.locator('body').innerText()).slice(0, 600))
}
if (issues.length) console.log('issues:\n' + issues.join('\n'))
await browser.close()
