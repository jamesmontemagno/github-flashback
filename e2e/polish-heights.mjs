import { BASE, launch } from './polish-util.mjs'
import { mockNetwork } from './polish-mock.mjs'
const browser = await launch()
for (const w of [1440, 390]) {
  const p = await (await browser.newContext({ viewport: { width: w, height: 900 } })).newPage()
  await mockNetwork(p, 'ok')
  await p.goto(BASE + '#/demo')
  await p.waitForSelector('[data-testid="video-panel"]')
  for (let i = 0; i < 30; i++) { await p.mouse.wheel(0, 700); await p.waitForTimeout(120) }
  await p.waitForTimeout(3000)
  console.log(w, JSON.stringify(await p.evaluate(() => Object.fromEntries(['video-panel', 'cards-gallery', 'share-panel'].map((t) => [t, Math.round(document.querySelector(`[data-testid=${t}]`)?.getBoundingClientRect().height ?? -1)])))))
}
await browser.close()
