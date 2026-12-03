import { BASE, launch } from './polish-util.mjs'

const [route = '', name = 'shot', width = '1440', height = '900', full = '1'] = process.argv.slice(2)
const browser = await launch()
const page = await browser.newPage({ viewport: { width: +width, height: +height } })
page.on('console', (m) => m.type() === 'error' && console.log('console:', m.text()))
page.on('pageerror', (e) => console.log('pageerror:', e.message))
await page.goto(`${BASE}${route.startsWith('#') ? route : '#' + route}`)
await page.waitForTimeout(2500)
await page.screenshot({ path: `_shots/polish-${name}.png`, fullPage: full === '1' })
console.log(await page.title())
await browser.close()
