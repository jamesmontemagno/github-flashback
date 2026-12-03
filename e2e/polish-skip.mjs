import { BASE, launch } from './polish-util.mjs'
const browser = await launch()
const p = await (await browser.newContext({ viewport: { width: 1440, height: 500 } })).newPage()
await p.goto(BASE)
await p.waitForTimeout(800)
await p.keyboard.press('Tab'); await p.waitForTimeout(600)
console.log(JSON.stringify(await p.evaluate(() => { const r = document.activeElement.getBoundingClientRect(); return { t: document.activeElement.textContent, top: r.top, left: r.left, w: r.width, h: r.height } })))
await p.screenshot({ path: '_shots/polish-skiplink.png', clip: { x: 0, y: 0, width: 1440, height: 160 } })
await browser.close()

