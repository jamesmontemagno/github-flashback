// Real-UI resilience run with mocked network. Usage: node e2e/polish-resilience.mjs
import { BASE, launch, watch } from './polish-util.mjs'
import { mockNetwork, USER } from './polish-mock.mjs'

const browser = await launch()
const results = []
const rec = (name, ok, note = '') => {
  results.push({ name, ok })
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${note ? ' — ' + note : ''}`)
}
async function fresh(mode, opts = {}, vp = { width: 1440, height: 900 }) {
  const ctx = await browser.newContext({ viewport: vp })
  const page = await ctx.newPage()
  const sink = { console: [], errors: [], failed: [] }
  await watch(page, sink)
  await mockNetwork(page, mode, opts)
  return { ctx, page, sink }
}
const shot = (page, name, full = false) => page.screenshot({ path: `_shots/polish-${name}.png`, fullPage: full })
const heading = (page) => page.locator('main h1, main h2').first().innerText()
const dash = (page, t = 60000) => page.waitForSelector('[data-testid="video-panel"]', { timeout: t }).then(() => true, () => false)

// success via the form + loading screen progression
{
  const { ctx, page, sink } = await fresh('slow', { delay: 500 })
  await page.goto(BASE)
  await page.getByRole('textbox').first().fill(USER)
  await page.getByRole('button', { name: /unwrap/i }).first().click()
  await page.waitForTimeout(900)
  await shot(page, 'loading-1440')
  const seen = await page.locator('main').innerText()
  rec('loading screen shows progress', /Step \d+ of/.test(seen), seen.replace(/\s+/g, ' ').slice(0, 90))
  rec('success → dashboard', await dash(page), page.url().split('#')[1])
  await shot(page, 'results-1440')
  await page.goBack()
  rec('back → leaves results', !page.url().includes('/u/'), page.url().split('#')[1] ?? '')
  await page.goForward()
  rec('forward → dashboard again', await dash(page, 30000))
  const calls = []
  page.on('request', (r) => r.url().includes('api.github.com') && calls.push(r.url()))
  await page.reload()
  rec('reload shows dashboard', await dash(page, 30000))
  rec('reload served from cache', calls.length === 0, `${calls.length} api calls after reload`)
  rec('no console/page errors on success path', sink.console.length + sink.errors.length === 0, [...sink.console, ...sink.errors].join(' | ').slice(0, 200))
  await ctx.close()
}

// 404
{
  const { ctx, page } = await fresh('notfound')
  await page.goto(`${BASE}#/u/ghost-user-xyz?year=2025`)
  const ok = await page.waitForSelector('text=Profile not found', { timeout: 20000 }).then(() => true, () => false)
  rec('404 → friendly screen', ok, ok ? await heading(page) : '')
  await shot(page, 'notfound-1440')
  await ctx.close()
}

// rate limit
for (const [w, h] of [[1440, 900], [390, 844]]) {
  const { ctx, page } = await fresh('ratelimit', { resetIn: 754 }, { width: w, height: h })
  await page.goto(`${BASE}#/u/${USER}?year=2025`)
  await page.waitForSelector('text=GitHub needs a breather', { timeout: 30000 })
  const t1 = await page.locator('main strong[aria-live]').innerText()
  await page.waitForTimeout(2200)
  const t2 = await page.locator('main strong[aria-live]').innerText()
  rec(`rate-limit countdown @${w}`, t1 !== t2, `${t1} → ${t2}`)
  await shot(page, `ratelimit-${w}`, true)
  await ctx.close()
}

// countdown reaching zero
{
  const { ctx, page } = await fresh('ratelimit', { resetIn: 3 })
  await page.goto(`${BASE}#/u/${USER}?year=2025`)
  await page.waitForSelector('text=GitHub needs a breather', { timeout: 30000 })
  const ok = await page.waitForSelector('text=The limit has reset', { timeout: 12000 }).then(() => true, () => false)
  rec('countdown reaches “limit has reset” state', ok)
  await shot(page, 'ratelimit-ready-1440')
  await ctx.close()
}

// offline
{
  const { ctx, page } = await fresh('offline')
  await page.goto(`${BASE}#/u/${USER}?year=2025`)
  const ok = await page.waitForSelector('text=We can’t reach GitHub', { timeout: 40000 }).then(() => true, () => false)
  rec('network failure → connection screen', ok)
  await shot(page, 'offline-1440')
  await ctx.close()
}

// calendar down → fallback still reaches dashboard
{
  const { ctx, page } = await fresh('calendar-down')
  await page.goto(`${BASE}#/u/${USER}?year=2025`)
  const ok = await dash(page)
  rec('calendar API down → dashboard via fallback', ok)
  if (ok) {
    await page.waitForTimeout(800)
    await shot(page, 'calendar-down-1440', true)
    const txt = await page.locator('main').innerText()
    rec('fallback is disclosed in UI', /calendar|estimat|approximate|couldn.t be reached|wasn.t reachable/i.test(txt))
  }
  await ctx.close()
}

// invalid username → inline validation
{
  const { ctx, page } = await fresh('ok')
  await page.goto(BASE)
  await page.getByRole('textbox').first().fill('not a user!!')
  await page.getByRole('button', { name: /unwrap/i }).first().click()
  await page.waitForTimeout(400)
  const msg = await page.locator('.wr-form__error').first().innerText()
  rec('invalid username → inline validation', msg.length > 0 && !page.url().includes('/u/'), msg)
  rec('input marked aria-invalid', (await page.getByRole('textbox').first().getAttribute('aria-invalid')) === 'true')
  await ctx.close()
}

// deep link + invalid year
for (const [label, q] of [['cold deep link', '2025'], ['invalid year param', 'banana'], ['out-of-range year param', '1999']]) {
  const { ctx, page } = await fresh('ok')
  await page.goto(`${BASE}#/u/${USER}?year=${q}`)
  const ok = await dash(page)
  rec(`${label} → dashboard`, ok, page.url().split('#')[1])
  await ctx.close()
}

await browser.close()
const bad = results.filter((r) => !r.ok)
console.log(`\n${results.length - bad.length}/${results.length} passed`)
process.exit(bad.length ? 1 : 0)
