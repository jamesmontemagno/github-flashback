// Post-deploy smoke check against the published site (no mocks).
// Usage: POLISH_BASE=https://jamesmontemagno.github.io/wrapped/ node e2e/live-smoke.mjs
import { BASE, launch } from './polish-util.mjs'

const routes = [
  ['landing', '#/', /year|wrapped/i],
  ['demo', '#/demo', /commits/i],
  ['demo boost', '#/demo?variant=boost', /exact|boost/i],
  ['compare demo', '#/compare/octocat/hubot?demo=1', /octocat/i],
  ['repo demo', '#/repo/octocat/Hello-World?demo=1', /Hello-World/i],
  ['privacy', '#/about/privacy', /privacy/i],
]

const browser = await launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
const failures = []
page.on('pageerror', (e) => failures.push(`pageerror: ${e.message}`))
page.on('requestfailed', (r) => failures.push(`requestfailed: ${r.url()}`))
page.on('response', (r) => {
  if (r.status() >= 400 && r.url().startsWith(BASE.replace(/\/$/, ''))) failures.push(`${r.status()} ${r.url()}`)
})

let bad = 0
for (const [name, hash, expect] of routes) {
  await page.goto(BASE + hash, { waitUntil: 'load' })
  await page.waitForSelector('main', { timeout: 30000 })
  await page.waitForTimeout(1500)
  const text = await page.locator('main').innerText()
  const ok = expect.test(text) && text.length > 200
  if (!ok) bad++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} (${text.length} chars)`)
}

const font = await page.evaluate(() => document.fonts.check('16px "Mona Sans"'))
console.log(`Mona Sans loaded: ${font}`)
if (failures.length) console.log('issues:\n' + [...new Set(failures)].join('\n'))
await browser.close()
process.exit(bad || failures.length ? 1 : 0)
