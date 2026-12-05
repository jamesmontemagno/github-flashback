// Accessibility sweep: axe (WCAG 2.0-2.2 A/AA + best practices) over every route and the interesting states, plus the
// checks axe cannot make: structure, target size, reflow and zoom.
// Usage: POLISH_BASE=http://localhost:4174/wrapped/ node e2e/a11y-sweep.mjs [filter]
import AxeBuilder from '@axe-core/playwright'
import { BASE, launch } from './polish-util.mjs'
import { mockNetwork, USER } from './polish-mock.mjs'

const only = process.argv[2]
const browser = await launch()
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']
const problems = []
const note = (area, text) => {
  problems.push(`${area}: ${text}`)
  console.log(`  FAIL ${area}: ${text}`)
}

async function open(vp, mode = 'ok') {
  const ctx = await browser.newContext({ viewport: vp })
  const p = await ctx.newPage()
  await mockNetwork(p, mode, { resetIn: 900, delay: 4000 })
  return { ctx, p }
}

/** Scrolls the whole page so lazy chapters mount, then returns to the top. */
async function settle(p, ms = 120) {
  await p.waitForTimeout(800)
  for (let y = 0; y < 60; y++) {
    const done = await p.evaluate(() => {
      scrollBy(0, 700)
      return innerHeight + scrollY >= document.documentElement.scrollHeight - 2
    })
    await p.waitForTimeout(ms)
    if (done) break
  }
  await p.waitForTimeout(900)
  await p.evaluate(() => scrollTo(0, 0))
  await p.waitForTimeout(500)
}

const wait = (sel, timeout = 30000) => (p) => p.waitForSelector(sel, { timeout })
const clickAll = (sel) => async (p) => {
  for (const el of await p.locator(sel).all()) await el.click().catch(() => {})
  await p.waitForTimeout(400)
}
const openDetails = async (p) => {
  await p.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)))
  await p.waitForTimeout(1200)
}
const resultsReady = async (p) => {
  await wait('[data-testid="video-panel"]')(p)
  await settle(p)
}
const subpage = async (p) => {
  await p.waitForTimeout(2500)
  await settle(p)
}

const typeAndSubmit = async (p) => {
  await p.getByRole('textbox', { name: 'GitHub username' }).fill(USER)
  await p.locator('.wr-form').getByRole('button', { name: 'Wrap up my year' }).click()
  await p.waitForSelector('dialog[open]')
  await p.waitForTimeout(600)
}

const screens = [
  ['landing', '', 'ok', null],
  ['landing + details open', '', 'ok', async (p) => { await clickAll('.wr-copbar__toggle')(p); await openDetails(p) }],
  ['landing + extras dialog', '', 'ok', typeAndSubmit],
  ['about', '#/about', 'ok', null],
  ['about/tags', '#/about/tags', 'ok', null],
  ['about/methodology', '#/about/methodology', 'ok', null],
  ['about/copilot', '#/about/copilot', 'ok', null],
  ['about/privacy', '#/about/privacy', 'ok', null],
  ['about/accessibility', '#/about/accessibility', 'ok', null],
  ['about/legal', '#/about/legal', 'ok', null],
  ['saved (nothing opened)', '#/saved', 'ok', null],
  ['loading', `#/u/${USER}?year=2025`, 'slow', null],
  ['error: 404', '#/u/ghost-xyz?year=2025', 'notfound', null],
  ['error: rate limit', `#/u/${USER}?year=2025`, 'ratelimit', null],
  ['error: offline', `#/u/${USER}?year=2025`, 'offline', (p) => p.waitForTimeout(8000)],
  ['results (mocked user)', `#/u/${USER}?year=2025`, 'ok', resultsReady],
  ['demo heavy', '#/demo', 'ok', resultsReady],
  ['demo heavy + details open', '#/demo', 'ok', async (p) => { await resultsReady(p); await openDetails(p) }],
  ['demo heavy + card dialog', '#/demo', 'ok', async (p) => { await resultsReady(p); await p.locator('.cg-tile').first().scrollIntoViewIfNeeded(); await p.locator('.cg-tile').first().click(); await p.waitForSelector('.cg-dialog[open]'); await p.waitForTimeout(800) }],
  ['demo light', '#/demo?variant=light', 'ok', resultsReady],
  ['demo no-copilot', '#/demo?variant=no-copilot', 'ok', resultsReady],
  ['demo boost', '#/demo?variant=boost', 'ok', resultsReady],
  ['compare form', '#/compare', 'ok', null],
  ['compare demo', '#/compare/octocat/hubot?year=2024&demo=1', 'ok', subpage],
  ['compare demo + details open', '#/compare/octocat/hubot?year=2024&demo=1', 'ok', async (p) => { await subpage(p); await openDetails(p) }],
  ['compare error: rate limit', '#/compare/monalisa/hubot?year=2025', 'ratelimit', (p) => p.waitForTimeout(3500)],
  ['compare loading', '#/compare/monalisa/hubot?year=2025', 'slow', (p) => p.waitForTimeout(1500)],
  ['repo form', '#/repo', 'ok', null],
  ['repo demo', '#/repo/octocat/Hello-World?year=2024&demo=1', 'ok', subpage],
  ['repo demo + details open', '#/repo/octocat/Hello-World?year=2024&demo=1', 'ok', async (p) => { await subpage(p); await openDetails(p) }],
  ['repo error: rate limit', '#/repo/monalisa/hello?year=2025', 'ratelimit', (p) => p.waitForTimeout(3500)],
  ['repo loading', '#/repo/monalisa/hello?year=2025', 'slow', (p) => p.waitForTimeout(1500)],
  ['route not found', '#/nope/nothing/here', 'ok', null],
]

const incomplete = new Map()

async function scan(p, label) {
  const r = await new AxeBuilder({ page: p }).withTags(TAGS).analyze()
  console.log(`${r.violations.length ? 'FAIL' : 'ok  '} axe ${label} (${r.passes.length} passed, ${r.incomplete.length} need review)`)
  for (const v of r.violations) {
    problems.push(`axe ${label}: ${v.id}`)
    console.log(`     [${v.impact}] ${v.id}: ${v.help} (${v.nodes.length})`)
    for (const n of v.nodes.slice(0, 4)) console.log(`        ${n.target.join(' ')}  ${(n.failureSummary ?? '').split('\n')[1] ?? ''}`)
  }
  for (const v of r.incomplete) {
    const key = `${v.id}: ${v.help}`
    const e = incomplete.get(key) ?? { screens: new Set(), samples: new Set() }
    e.screens.add(label)
    for (const n of v.nodes.slice(0, 2)) e.samples.add(n.target.join(' '))
    incomplete.set(key, e)
  }
}

/** Facts axe does not check, evaluated in the page. */
const structure = (p) => p.evaluate(() => {
  const visible = (e) => {
    const b = e.getBoundingClientRect()
    const cs = getComputedStyle(e)
    return b.width > 0 && b.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && !e.closest('[aria-hidden="true"], [hidden]')
  }
  const hs = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(visible)
  let prev = 0
  const skips = []
  for (const h of hs) {
    const l = Number(h.tagName[1])
    if (prev && l > prev + 1) skips.push(`${h.tagName} after H${prev}: ${h.textContent.trim().slice(0, 30)}`)
    prev = l
  }
  const ids = new Map()
  for (const e of document.querySelectorAll('[id]')) ids.set(e.id, (ids.get(e.id) ?? 0) + 1)
  const name = (e) => (e.getAttribute('aria-label') ?? e.getAttribute('aria-labelledby') ?? '').trim()
  const viewport = document.querySelector('meta[name=viewport]')?.getAttribute('content') ?? ''
  const newTab = [...document.querySelectorAll('a[target=_blank]')].filter(visible)
  return {
    title: document.title,
    lang: document.documentElement.lang,
    h1: hs.filter((h) => h.tagName === 'H1').length,
    skips,
    main: document.querySelectorAll('main').length,
    dupIds: [...ids].filter(([, n]) => n > 1).map(([id]) => id),
    imgNoAlt: [...document.querySelectorAll('img:not([alt])')].map((i) => i.currentSrc.slice(-40)),
    imgAltFilename: [...document.querySelectorAll('img[alt]')].filter((i) => /\.(png|jpe?g|svg|gif|webp)$/i.test(i.alt)).map((i) => i.alt),
    canvasUnnamed: [...document.querySelectorAll('canvas')].filter((c) => visible(c) && !name(c) && !c.getAttribute('role') && !c.closest('[role=img], figure, [aria-label]')).map((c) => c.className || 'canvas'),
    svgUnnamed: [...document.querySelectorAll('svg')].filter((s) => visible(s) && s.getAttribute('role') === 'img' && !name(s) && !s.querySelector('title')).map((s) => s.getAttribute('class') ?? 'svg'),
    positiveTabindex: [...document.querySelectorAll('[tabindex]')].filter((e) => Number(e.getAttribute('tabindex')) > 0).length,
    blankLinks: [...document.querySelectorAll('a[target=_blank]')].filter((a) => !/noopener/.test(a.rel)).length,
    newTabNoWarning: newTab.filter((a) => !/new tab|new window/i.test(`${a.getAttribute('aria-label') ?? ''} ${a.textContent} ${a.title}`)).map((a) => (a.textContent || a.href).trim().slice(0, 30)),
    zoomLocked: /user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?\b/.test(viewport),
    emptyHeadings: hs.filter((h) => !h.textContent.trim() && !h.querySelector('img[alt]')).length,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  }
})

/** Interactive controls smaller than WCAG 2.2's 24 CSS px minimum (inline links in running text are exempt). */
const targets = (p) => p.evaluate(() => {
  const small = []
  for (const e of document.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, summary, [role=radio], [role=button], [role=checkbox], [role=tab]')) {
    const b = e.getBoundingClientRect()
    const cs = getComputedStyle(e)
    if (!b.width || !b.height || cs.visibility === 'hidden' || e.closest('[aria-hidden=true],[hidden],[inert]')) continue
    if (e.matches('.wr-sr-only, .wr-skip-link') || (cs.position === 'absolute' && b.width < 2)) continue
    const lab = e.labels?.[0]
    const box = lab ? lab.getBoundingClientRect() : b
    if (e.matches('a') && cs.display === 'inline' && e.parentElement && /\S/.test(e.parentElement.textContent.replace(e.textContent, ''))) continue
    const cls = typeof e.className === 'string' && e.className ? `.${e.className.split(' ')[0]}` : ''
    const label = `${e.tagName.toLowerCase()}${cls} "${(e.getAttribute('aria-label') || e.textContent || e.value || '').trim().slice(0, 20)}"`
    const w = Math.max(b.width, box.width)
    const h = Math.max(b.height, box.height)
    if (w < 24 || h < 24) small.push(`${label} ${Math.round(w)}x${Math.round(h)}`)
  }
  return small
})

const textSpacing = async (p) => {
  await p.addStyleTag({ content: '* { line-height: 1.5 !important; letter-spacing: .12em !important; word-spacing: .16em !important } p { margin-bottom: 2em !important }' })
  return p.evaluate(() => {
    const clipped = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6,p,a,button,label,summary,span,strong,em')].flatMap((e) => {
      const box = e.getBoundingClientRect()
      if (box.width <= 2 || box.height <= 2 || e.closest('.wr-sr-only,[aria-hidden="true"],details:not([open])') || !/\S/.test(e.textContent ?? '')) return []
      for (let parent = e.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
        const cs = getComputedStyle(parent)
        if ((/\b(auto|scroll)\b/.test(cs.overflowX) && parent.scrollWidth > parent.clientWidth + 2) ||
            (/\b(auto|scroll)\b/.test(cs.overflowY) && parent.scrollHeight > parent.clientHeight + 2)) return []
        if (!/\b(hidden|clip)\b/.test(`${cs.overflowX} ${cs.overflowY}`)) continue
        const clip = parent.getBoundingClientRect()
        if (box.left < clip.left - 2 || box.right > clip.right + 2 || box.top < clip.top - 2 || box.bottom > clip.bottom + 2) {
          return [`${e.tagName.toLowerCase()}.${typeof e.className === 'string' ? e.className.split(' ')[0] : ''} extends beyond ${parent.tagName.toLowerCase()}.${typeof parent.className === 'string' ? parent.className.split(' ')[0] : ''} (${Math.round(box.left)}..${Math.round(box.right)}, ${Math.round(box.top)}..${Math.round(box.bottom)} vs ${Math.round(clip.left)}..${Math.round(clip.right)}, ${Math.round(clip.top)}..${Math.round(clip.bottom)}; ${cs.overflowX}/${cs.overflowY}): ${(e.textContent ?? '').trim().slice(0, 40)}`]
        }
      }
      return []
    })
    return { overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, clipped: [...new Set(clipped)] }
  })
}

for (const width of [1440, 320]) {
  console.log(`\n=== screens @${width} ===`)
  for (const [label, hash, mode, ready] of screens) {
    if (only && !label.includes(only)) continue
    const { ctx, p } = await open({ width, height: width === 320 ? 700 : 900 }, mode)
    const logErrors = []
    p.on('pageerror', (e) => logErrors.push(e.message))
    await p.goto(BASE + hash)
    await p.reload()
    if (ready) await ready(p).catch((e) => console.log(`  (ready step skipped: ${String(e.message).split('\n')[0]})`))
    else await p.waitForTimeout(1500)
    await p.waitForTimeout(400)
    const area = `${label} @${width}`
    await scan(p, area)
    const s = await structure(p)
    if (!s.title || /^\s*$/.test(s.title)) note(area, 'no document title')
    if (s.lang !== 'en') note(area, `lang is "${s.lang}"`)
    if (s.main !== 1) note(area, `${s.main} <main> elements`)
    if (s.h1 !== 1) note(area, `${s.h1} visible <h1>`)
    if (s.skips.length) note(area, `heading levels skipped: ${s.skips.join('; ')}`)
    if (s.emptyHeadings) note(area, `${s.emptyHeadings} empty headings`)
    if (s.dupIds.length) note(area, `duplicate ids: ${s.dupIds.join(', ')}`)
    if (s.imgNoAlt.length) note(area, `images without alt: ${s.imgNoAlt.join(', ')}`)
    if (s.imgAltFilename.length) note(area, `alt text that is a file name: ${s.imgAltFilename.join(', ')}`)
    if (s.canvasUnnamed.length) note(area, `canvases with no name or role: ${s.canvasUnnamed.join(', ')}`)
    if (s.svgUnnamed.length) note(area, `role=img SVGs with no name: ${s.svgUnnamed.join(', ')}`)
    if (s.positiveTabindex) note(area, `${s.positiveTabindex} elements with tabindex > 0`)
    if (s.blankLinks) note(area, `${s.blankLinks} target=_blank links without rel=noopener`)
    if (s.newTabNoWarning.length) note(area, `new-tab links that do not say so: ${s.newTabNoWarning.slice(0, 5).join(', ')} (${s.newTabNoWarning.length})`)
    if (s.zoomLocked) note(area, 'viewport meta blocks pinch zoom')
    if (width === 320 && s.overflow > 0) note(area, `horizontal scroll of ${s.overflow}px at 320px (reflow)`)
    const small = await targets(p)
    if (small.length) note(area, `targets under 24x24 (WCAG 2.2 2.5.8): ${small.slice(0, 6).join(' | ')} (${small.length})`)
    if (width === 320) {
      const spacing = await textSpacing(p)
      if (spacing.overflow > 0) note(area, `horizontal overflow with WCAG text-spacing overrides: ${spacing.overflow}px`)
      if (spacing.clipped.length) console.log(`  (text-spacing clipping to review: ${spacing.clipped.slice(0, 4).join(' | ')})`)
    }
    if (logErrors.length) note(area, `page errors: ${logErrors.join(' / ')}`)
    await ctx.close()
  }
}

console.log('\n=== axe "needs review" (manual) ===')
for (const [k, v] of incomplete) console.log(`${k}  [${v.screens.size} screens] e.g. ${[...v.samples].slice(0, 3).join(' | ')}`)

await browser.close()
console.log(`\n${problems.length} problems`)
for (const x of problems) console.log(' -', x)
process.exit(problems.length ? 1 : 0)
