// Perf sanity on the production preview. Usage: node e2e/polish-perf.mjs
import { BASE, launch } from './polish-util.mjs'
import { mockNetwork } from './polish-mock.mjs'

const browser = await launch()
const mb = (n) => (n / 1048576).toFixed(1) + ' MB'
const kb = (n) => (n / 1024).toFixed(0) + ' KB'

async function measure(label, hash, { play = false, scroll = false, throttle = 1 } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const p = await ctx.newPage()
  await mockNetwork(p, 'ok')
  const cdp = await ctx.newCDPSession(p)
  await cdp.send('Performance.enable')
  if (throttle > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle })
  await p.addInitScript(() => {
    window.__m = { lcp: 0, cls: 0, longTasks: [] }
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__m.lcp = e.startTime }).observe({ type: 'largest-contentful-paint', buffered: true })
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__m.cls += e.value }).observe({ type: 'layout-shift', buffered: true })
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__m.longTasks.push([Math.round(e.startTime), Math.round(e.duration)]) }).observe({ type: 'longtask', buffered: true })
  })
  await p.goto(BASE + hash)
  if (hash.includes('demo')) await p.waitForSelector('[data-testid="video-panel"]', { timeout: 30000 })
  await p.waitForTimeout(2500)
  if (scroll) {
    for (let i = 0; i < 30; i++) { await p.mouse.wheel(0, 700); await p.waitForTimeout(120) }
    await p.waitForTimeout(2500)
    await p.evaluate(() => scrollTo(0, 0))
  }
  if (play) {
    await p.locator('[data-testid="video-panel"]').scrollIntoViewIfNeeded()
    await p.getByRole('button', { name: 'Play video' }).click()
    await p.waitForTimeout(8000)
  }
  const m = await p.evaluate(() => {
    const res = performance.getEntriesByType('resource').filter((r) => r.initiatorType !== 'fetch' || true)
    const js = res.filter((r) => /\.js(\?|$)/.test(r.name))
    const sum = (a, k) => a.reduce((s, r) => s + (r[k] || 0), 0)
    const nav = performance.getEntriesByType('navigation')[0]
    return {
      ...window.__m,
      jsFiles: js.length,
      jsRaw: sum(js, 'decodedBodySize'),
      fonts: res.filter((r) => /\.woff2/.test(r.name)).map((r) => r.name.split('/').pop() + ':' + Math.round(r.encodedBodySize / 1024) + 'KB'),
      dcl: Math.round(nav.domContentLoadedEventEnd),
      load: Math.round(nav.loadEventEnd),
      js: js.map((r) => r.name.split('/').pop()),
    }
  })
  const metrics = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]))
  const tbt = m.longTasks.reduce((s, [, d]) => s + Math.max(0, d - 50), 0)
  console.log(`\n${label}${throttle > 1 ? ` (CPU ${throttle}x slower)` : ''}`)
  console.log(`  LCP ${Math.round(m.lcp)} ms | CLS ${m.cls.toFixed(3)} | DCL ${m.dcl} ms | load ${m.load} ms`)
  console.log(`  long tasks ${m.longTasks.length} (TBT-ish ${Math.round(tbt)} ms) ${JSON.stringify(m.longTasks.slice(0, 6))}`)
  console.log(`  JS files ${m.jsFiles}, decoded ${kb(m.jsRaw)}; fonts ${m.fonts.join(', ')}`)
  console.log(`  JS heap used ${mb(metrics.JSHeapUsedSize)} / total ${mb(metrics.JSHeapTotalSize)}; DOM nodes ${metrics.Nodes}`)
  await ctx.close()
}

await measure('landing', '')
await measure('landing', '', { throttle: 4 })
await measure('#/demo (dashboard idle, top of page)', '#/demo')
await measure('#/demo scrolled through all sections', '#/demo', { scroll: true })
await measure('#/demo + video preview playing 8s', '#/demo', { scroll: true, play: true })
await browser.close()
