import { BASE, launch } from './polish-util.mjs'
import { mockNetwork } from './polish-mock.mjs'
const browser = await launch()
const route = process.argv[2] ?? '#/demo'
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
const p = await ctx.newPage()
await mockNetwork(p, 'ok')
await p.goto(BASE + route)
await p.reload()
await p.waitForTimeout(1500)
for (let i = 0; i < 30; i++) {
  await p.mouse.wheel(0, 700)
  await p.waitForTimeout(100)
}
await p.waitForTimeout(1500)
const r = await p.evaluate(() => {
  const out = []
  for (const e of document.querySelectorAll('a, button, input, select, summary, [role=radio], [role=button]')) {
    const b = e.getBoundingClientRect()
    const cs = getComputedStyle(e)
    if (!b.width || cs.visibility === 'hidden' || e.closest('[aria-hidden=true],[hidden]')) continue
    if (b.width >= 44 && b.height >= 44) continue
    if (cs.display === 'inline' && e.closest('p, li, small, span.sp-note')) continue
    out.push(`${e.closest('[data-testid]')?.dataset.testid ?? e.closest('header,footer,nav,main')?.tagName} .${[...e.classList].join('.')} "${(e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 20)}" ${Math.round(b.width)}x${Math.round(b.height)}`)
  }
  return out
})
console.log(r.join('\n'))
await browser.close()
