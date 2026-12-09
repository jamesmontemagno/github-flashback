// axe (WCAG 2.0/2.1/2.2 A+AA) over the real screens + keyboard / motion / layout checks. Usage: node e2e/polish-a11y.mjs
import AxeBuilder from '@axe-core/playwright'
import { BASE, launch } from './polish-util.mjs'
import { mockNetwork, USER } from './polish-mock.mjs'

const browser = await launch()
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
let total = 0

async function page(vp, mode = 'ok', extra = {}) {
  const ctx = await browser.newContext({ viewport: vp, ...extra })
  const p = await ctx.newPage()
  await mockNetwork(p, mode, { resetIn: 900, delay: 4000 })
  return { ctx, p }
}

async function axe(p, label) {
  const r = await new AxeBuilder({ page: p }).withTags(TAGS).analyze()
  total += r.violations.length
  console.log(`${r.violations.length ? 'FAIL' : 'ok  '} axe ${label} (${r.passes.length} rules passed, ${r.incomplete.length} need review)`)
  for (const v of r.violations) {
    console.log(`     [${v.impact}] ${v.id}: ${v.help} (${v.nodes.length})`)
    for (const n of v.nodes.slice(0, 3)) console.log(`        ${n.target.join(' ')}  ${(n.failureSummary ?? '').split('\n')[1] ?? ''}`)
  }
}

const dashReady = async (p) => {
  await p.waitForSelector('[data-testid="video-panel"]', { timeout: 30000 })
  for (let y = 0; y < 30; y++) {
    await p.mouse.wheel(0, 700)
    await p.waitForTimeout(120)
  }
  await p.waitForSelector('[data-testid="share-panel"]', { timeout: 15000 })
  await p.waitForTimeout(1500)
  await p.evaluate(() => scrollTo(0, 0))
  await p.waitForTimeout(500)
}

const screens = [
  ['landing', '', 'ok', null],
  ['about', '#/about', 'ok', null],
  ['about/methodology', '#/about/methodology', 'ok', null],
  ['about/privacy', '#/about/privacy', 'ok', null],
  ['loading', `#/u/${USER}?year=2025`, 'slow', async (p) => p.waitForSelector('text=Unwrapping your year')],
  ['error: 404', '#/u/ghost-xyz?year=2025', 'notfound', (p) => p.waitForSelector('text=Profile not found')],
  ['error: rate limit', `#/u/${USER}?year=2025`, 'ratelimit', (p) => p.waitForSelector('text=GitHub needs a breather')],
  ['error: offline', `#/u/${USER}?year=2025`, 'offline', (p) => p.waitForSelector('text=We can’t reach GitHub', { timeout: 40000 })],
  ['results (mocked user)', `#/u/${USER}?year=2025`, 'ok', dashReady],
  ['demo heavy', '#/demo', 'ok', dashReady],
  ['demo light', '#/demo?variant=light', 'ok', dashReady],
  ['demo no-copilot', '#/demo?variant=no-copilot', 'ok', dashReady],
  ['demo boost', '#/demo?variant=boost', 'ok', dashReady],
  ['compare form', '#/compare', 'ok', null],
  ['compare demo', '#/compare/octocat/hubot?year=2024&demo=1', 'ok', (p) => p.waitForTimeout(2500)],
  ['repo form', '#/repo', 'ok', null],
  ['repo demo', '#/repo/octocat/Hello-World?year=2024&demo=1', 'ok', (p) => p.waitForTimeout(2500)],
]
for (const w of [1440, 390]) {
  for (const [label, hash, mode, ready] of screens) {
    const { ctx, p } = await page({ width: w, height: w === 390 ? 844 : 900 }, mode)
    await p.goto(BASE + hash)
    await p.reload()
    if (ready) await ready(p)
    else await p.waitForTimeout(1200)
    await p.waitForTimeout(400)
    await axe(p, `${label} @${w}`)
    await ctx.close()
  }
}

// dashboard with the card dialog open (modal state)
{
  const { ctx, p } = await page({ width: 1440, height: 900 })
  await p.goto(`${BASE}#/demo`)
  await p.reload()
  await dashReady(p)
  await p.locator('.cg-tile').first().click()
  await p.waitForSelector('dialog[open] canvas.cg-big')
  await axe(p, 'demo + card dialog open @1440')
  await ctx.close()
}

// per-route titles, lang, landmarks, headings
console.log('\n-- structure --')
{
  const { ctx, p } = await page({ width: 1440, height: 900 })
  console.log('lang =', await p.goto(BASE).then(() => p.evaluate(() => document.documentElement.lang)))
  for (const [label, hash] of [['landing', ''], ['demo', '#/demo'], ['about', '#/about'], ['privacy', '#/about/privacy'], ['404', '#/u/ghost-xyz?year=2025']]) {
    await p.goto(BASE + hash)
    await p.reload()
    await p.waitForTimeout(1200)
    const s = await p.evaluate(() => {
      const hs = [...document.querySelectorAll('h1,h2,h3,h4')].filter((h) => h.offsetParent !== null)
      let prev = 0
      const skips = []
      for (const h of hs) {
        const l = Number(h.tagName[1])
        if (prev && l > prev + 1) skips.push(`${h.tagName} after H${prev}: ${h.textContent.slice(0, 30)}`)
        prev = l
      }
      return {
        title: document.title,
        h1: hs.filter((h) => h.tagName === 'H1').length,
        skips,
        main: document.querySelectorAll('main').length,
        banner: document.querySelectorAll('header, [role=banner]').length,
        contentinfo: document.querySelectorAll('footer, [role=contentinfo]').length,
        nav: document.querySelectorAll('nav').length,
      }
    })
    console.log(label.padEnd(8), JSON.stringify(s))
  }
  await ctx.close()
}

// skip link + keyboard traversal + focus-visible
console.log('\n-- keyboard --')
{
  const { ctx, p } = await page({ width: 1440, height: 900 })
  await p.goto(`${BASE}#/demo`)
  await p.reload()
  await p.waitForSelector('[data-testid="video-panel"]')
  await p.waitForTimeout(800)
  await p.keyboard.press('Tab')
  const first = await p.evaluate(() => ({ t: document.activeElement?.textContent?.trim(), vis: document.activeElement?.getBoundingClientRect().top >= 0 }))
  console.log('first Tab →', JSON.stringify(first))
  await p.keyboard.press('Enter')
  console.log('after skip link, focus in main:', await p.evaluate(() => !!document.activeElement?.closest('main') || document.activeElement?.tagName === 'MAIN'))
  const stops = []
  let noRing = []
  for (let i = 0; i < 80; i++) {
    await p.keyboard.press('Tab')
    const r = await p.evaluate(() => {
      const e = document.activeElement
      if (!e || e === document.body) return null
      const cs = getComputedStyle(e)
      const r = e.getBoundingClientRect()
      const ring = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== 'none'
      // some components draw the ring on a child/pseudo; accept :focus-visible match with any non-none outline/box-shadow
      return { n: (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 28), ring, w: Math.round(r.width), h: Math.round(r.height), vis: r.width > 0 }
    })
    if (!r) continue
    stops.push(r.n)
    if (!r.ring) noRing.push(r.n)
  }
  console.log(`tab stops visited: ${stops.length}; without visible outline/box-shadow: ${JSON.stringify([...new Set(noRing)])}`)
  console.log('sample order:', stops.slice(0, 16).join(' | '))
  await ctx.close()
}

// reduced motion
console.log('\n-- reduced motion --')
{
  const { ctx, p } = await page({ width: 1440, height: 900 }, 'ok', { reducedMotion: 'reduce' })
  await p.goto(`${BASE}#/demo`)
  await p.reload()
  await p.waitForSelector('[data-testid="video-panel"]')
  await p.waitForTimeout(1500)
  const info = await p.evaluate(() => {
    const anim = document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations === Infinity)
    const v = document.querySelector('[data-testid="video-panel"]')
    return {
      infiniteAnimations: anim.map((a) => a.effect?.target?.className?.toString?.().slice(0, 40) ?? a.animationName),
      canvasPlaying: !!v?.querySelector('[aria-label="Pause video"]'),
    }
  })
  console.log('running infinite CSS animations:', JSON.stringify(info.infiniteAnimations), '| video autoplaying:', info.canvasPlaying)
  await p.waitForTimeout(1500)
  const cu = await p.locator('main').first().innerText()
  console.log('reduced-motion page rendered, chars:', cu.length)
  await ctx.close()
}

// layout: horizontal scroll + touch targets
console.log('\n-- layout --')
for (const w of [320, 390]) {
  for (const [label, hash] of [['landing', ''], ['demo', '#/demo'], ['about', '#/about'], ['rate-limit', `#/u/${USER}?year=2025`]]) {
    const mode = label === 'rate-limit' ? 'ratelimit' : 'ok'
    const { ctx, p } = await page({ width: w, height: 800 }, mode)
    await p.goto(BASE + hash)
    await p.reload()
    await p.waitForTimeout(label === 'demo' ? 3000 : 1500)
    const r = await p.evaluate(() => {
      const doc = document.documentElement
      const offenders = []
      for (const e of document.querySelectorAll('a, button, input, select, summary, [role=radio], [role=button]')) {
        const b = e.getBoundingClientRect()
        const cs = getComputedStyle(e)
        if (!b.width || cs.visibility === 'hidden' || e.closest('[aria-hidden=true],[hidden]')) continue
        if (cs.position === 'absolute' && b.width < 2) continue
        if (e.matches('a') && getComputedStyle(e).display === 'inline' && e.closest('p, li, small')) continue
        if (b.width < 44 || b.height < 44) offenders.push(`${(e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 22)} ${Math.round(b.width)}x${Math.round(b.height)}`)
      }
      return { overflow: doc.scrollWidth - doc.clientWidth, small: offenders }
    })
    console.log(`${label}@${w}: horizontal overflow ${r.overflow}px; targets <44px: ${r.small.length} ${JSON.stringify(r.small.slice(0, 8))}`)
    await ctx.close()
  }
}

// forced colors glance
{
  const { ctx, p } = await page({ width: 1440, height: 900 }, 'ok', { forcedColors: 'active' })
  await p.goto(`${BASE}#/demo`)
  await p.reload()
  await p.waitForSelector('[data-testid="video-panel"]')
  await p.waitForTimeout(1000)
  await p.screenshot({ path: '_shots/polish-forced-colors.png' })
  await p.goto(BASE)
  await p.waitForTimeout(800)
  await p.screenshot({ path: '_shots/polish-forced-colors-landing.png' })
  await ctx.close()
}

await browser.close()
console.log(`\ntotal axe violations: ${total}`)
process.exit(total ? 1 : 0)
