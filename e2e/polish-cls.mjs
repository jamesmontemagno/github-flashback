import { BASE, launch } from './polish-util.mjs'
import { mockNetwork } from './polish-mock.mjs'
const browser = await launch()
const p = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
await mockNetwork(p, 'ok')
await p.addInitScript(() => {
  window.__ls = []
  new PerformanceObserver((l) => {
    for (const e of l.getEntries())
      if (!e.hadRecentInput && e.value > 0.002)
        window.__ls.push({ t: Math.round(e.startTime), v: +e.value.toFixed(3), s: e.sources.map((s) => (s.node?.className?.toString?.().slice(0, 50) || s.node?.nodeName) + ` ${Math.round(s.previousRect.height)}→${Math.round(s.currentRect.height)}h y${Math.round(s.previousRect.y)}→${Math.round(s.currentRect.y)}`) })
  }).observe({ type: 'layout-shift', buffered: true })
})
await p.goto(BASE + (process.argv[2] ?? '#/demo'))
await p.waitForSelector('[data-testid="video-panel"]')
await p.waitForTimeout(2500)
if (process.argv[3]) for (let i = 0; i < 30; i++) { await p.mouse.wheel(0, 700); await p.waitForTimeout(120) }
await p.waitForTimeout(1500)
console.log(JSON.stringify(await p.evaluate(() => window.__ls), null, 1))
await browser.close()
