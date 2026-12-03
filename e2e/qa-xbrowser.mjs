// Cross-browser sanity: what does the video panel report in Firefox / WebKit (export support detection)?
//   node e2e/qa-xbrowser.mjs [url]
import { firefox, webkit } from '@playwright/test'

const url = process.argv[2] ?? 'http://localhost:5213/wrapped/#/demo'
for (const [name, type] of [['firefox', firefox], ['webkit', webkit]]) {
  try {
    const browser = await type.launch()
    const page = await browser.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(url)
    const panel = page.getByTestId('video-panel')
    await panel.waitFor({ timeout: 60_000 })
    await page.waitForTimeout(4000)
    const caps = await page.evaluate(() => ({
      VideoEncoder: typeof VideoEncoder, AudioEncoder: typeof AudioEncoder, MediaRecorder: typeof MediaRecorder,
      mp4Recorder: typeof MediaRecorder === 'function' && MediaRecorder.isTypeSupported('video/mp4'),
      webmRecorder: typeof MediaRecorder === 'function' && MediaRecorder.isTypeSupported('video/webm'),
    }))
    const download = panel.getByRole('button', { name: /^Download/ })
    const note = await panel.locator('.vp-kind, .vp-note, [role=status]').allInnerTexts()
    console.log(name, browser.version(), JSON.stringify({
      caps, downloadButton: (await download.count()) ? await download.getAttribute('aria-label') : null,
      downloadEnabled: (await download.count()) ? await download.isEnabled() : null, notes: note.filter(Boolean), pageErrors: errors,
    }))
    await browser.close()
  } catch (e) {
    console.log(name, 'unavailable:', String(e.message).split('\n')[0])
  }
}
