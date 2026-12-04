import { chromium } from '@playwright/test'
import { writeFileSync } from 'node:fs'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? `${process.env.LOCALAPPDATA}/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-win64/chrome-headless-shell.exe` })
const page = await browser.newPage()
page.on('pageerror', (e) => console.log('pageerror:', e.message))
await page.goto('http://localhost:5206/wrapped/harness/cards.html?test=blob&kind=summary')
await page.waitForFunction('window.__testResult !== undefined', null, { timeout: 300000 })
console.log(JSON.stringify(await page.evaluate(() => window.__testResult)))
const b64 = await page.evaluate(async () => {
  const buf = new Uint8Array(await window.__zipBlob.arrayBuffer())
  let s = ''
  for (let i = 0; i < buf.length; i += 8192) s += String.fromCharCode(...buf.subarray(i, i + 8192))
  return btoa(s)
})
writeFileSync('_shots/test.zip', Buffer.from(b64, 'base64'))
await browser.close()
