import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Locator } from '@playwright/test'
import { mockNetwork, showChapter, showRepoChapter } from './qa-mock.mjs'

test.use({ deviceScaleFactor: 2 })

test('soundtrack starts with the opening frame and is reused across video formats', async ({ page }) => {
  await mockNetwork(page)
  await page.addInitScript(() => {
    let release!: () => void
    const released = new Promise<void>((resolve) => { release = resolve })
    window.addEventListener('test:release-audio', () => release())
    const render = OfflineAudioContext.prototype.startRendering
    OfflineAudioContext.prototype.startRendering = async function () {
      document.documentElement.dataset.audioRenders = String(Number(document.documentElement.dataset.audioRenders ?? 0) + 1)
      const buffer = await render.call(this)
      document.documentElement.dataset.audioRendered = 'true'
      await released
      return buffer
    }
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.context instanceof AudioContext) {
        document.documentElement.dataset.audioOffset = String(args[1] ?? 0)
      }
      return Reflect.apply(start, this, args)
    }
  })
  await page.goto('./#/demo')
  await showChapter(page, 'Video')
  const panel = page.getByTestId('video-panel')
  const seek = panel.getByRole('slider', { name: 'Seek', exact: true })
  const preparing = panel.getByRole('status').filter({ hasText: 'Preparing audio…' })
  await expect(preparing).toBeHidden()
  await panel.getByRole('button', { name: 'Play video', exact: true }).click()
  await expect(panel.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  await expect(preparing).toBeVisible()
  const card = preparing.getByText('Preparing audio…')
  expect(await card.evaluate((el) => {
    const stage = el.closest('.vp-stage')!.getBoundingClientRect()
    const box = el.getBoundingClientRect()
    return Math.hypot(stage.x + stage.width / 2 - box.x - box.width / 2, stage.y + stage.height / 2 - box.y - box.height / 2)
  })).toBeLessThan(1)
  await expect(preparing.locator('[aria-hidden="true"]')).toHaveCSS('animation-name', 'vp-audio-spin')
  await expect(page.locator('html')).toHaveAttribute('data-audio-rendered', 'true')
  await expect(seek).toHaveValue('0')
  await expect(page.locator('html')).not.toHaveAttribute('data-audio-offset')
  await page.evaluate(() => window.dispatchEvent(new Event('test:release-audio')))
  await expect(preparing).toBeHidden()
  await expect(page.locator('html')).toHaveAttribute('data-audio-offset', '0')
  await expect.poll(async () => Number(await seek.inputValue())).toBeGreaterThan(0)
  await panel.getByRole('button', { name: 'Pause', exact: true }).click()
  await panel.getByRole('radio', { name: '1:1', exact: true }).click()
  await panel.getByRole('button', { name: 'Play video', exact: true }).click()
  await expect.poll(async () => Number(await seek.inputValue())).toBeGreaterThan(0)
  await expect(page.locator('html')).toHaveAttribute('data-audio-renders', '1')
})

async function expectSharpCanvas(canvas: Locator, source = { width: 1920, height: 1080 }) {
  await expect.poll(() => canvas.evaluate((el: HTMLCanvasElement, size) => {
    const box = el.getBoundingClientRect()
    const scale = Math.min(1, box.width * devicePixelRatio / size.width, box.height * devicePixelRatio / size.height)
    return Math.max(Math.abs(el.width - Math.round(size.width * scale)), Math.abs(el.height - Math.round(size.height * scale)))
  }, source)).toBeLessThanOrEqual(1)
  expect(await canvas.evaluate((el: HTMLCanvasElement) => {
    const pixels = el.getContext('2d')!.getImageData(0, 0, el.width, el.height).data
    return new Set(pixels).size
  })).toBeGreaterThan(10)
}

test('studio renders sharp previews for desktop, mobile, and every aspect', async ({ page, context }, testInfo) => {
  await mockNetwork(page)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('./#/demo')
  await showChapter(page, 'Video')
  const panel = page.getByTestId('video-panel')
  await expect(panel.getByRole('button', { name: 'Play video', exact: true })).toBeVisible()
  const canvas = panel.getByTestId('video-canvas')
  await expectSharpCanvas(canvas)
  await panel.screenshot({
    path: testInfo.outputPath('studio-resolution.png'),
    style: '.wr-header, .wr-chapter-progress { visibility: hidden !important; }',
  })
  const display = await context.newCDPSession(page)
  await display.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false })
  await expectSharpCanvas(canvas)
  await display.send('Emulation.clearDeviceMetricsOverride')
  await display.detach()
  await page.setViewportSize({ width: 390, height: 844 })
  for (const [label, size] of [
    ['16:9', { width: 1920, height: 1080 }],
    ['1:1', { width: 1080, height: 1080 }],
    ['9:16', { width: 1080, height: 1920 }],
  ] as const) {
    await panel.getByRole('radio', { name: label, exact: true }).click()
    await expectSharpCanvas(canvas, size)
  }
  await panel.locator('.vp-controls').scrollIntoViewIfNeeded()
  await panel.screenshot({
    path: testInfo.outputPath('studio-mobile.png'),
    style: '.wr-header, .wr-chapter-progress { visibility: hidden !important; }',
  })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('fullscreen keeps playback, pause, mute, and the current frame intact', async ({ page }, testInfo) => {
  await mockNetwork(page)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('./#/demo')
  await showChapter(page, 'Video')
  const panel = page.getByTestId('video-panel')
  const canvas = panel.getByTestId('video-canvas')
  const player = panel.getByRole('tabpanel')
  const seek = panel.getByRole('slider', { name: 'Seek', exact: true })
  await panel.getByRole('button', { name: 'Play video', exact: true }).click()
  await expect.poll(() => seek.inputValue()).not.toBe('0')
  await panel.getByRole('button', { name: 'Mute', exact: true }).click()
  await panel.getByRole('button', { name: 'Enter fullscreen', exact: true }).click()
  await expect.poll(() => player.evaluate((el) => document.fullscreenElement === el)).toBe(true)
  await expect(panel.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Unmute', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(async () => Number(await seek.inputValue())).toBeGreaterThan(2.3)
  await panel.getByRole('button', { name: 'Pause', exact: true }).click()
  const pausedTime = await seek.inputValue()
  expect(Number(pausedTime)).toBeGreaterThan(0)
  await expectSharpCanvas(canvas)
  await player.screenshot({ path: testInfo.outputPath('studio-fullscreen.png') })
  expect((await new AxeBuilder({ page }).include('#vp-mode-panel').analyze()).violations).toEqual([])
  await panel.getByRole('button', { name: 'Exit fullscreen', exact: true }).click()
  await expect.poll(() => page.evaluate(() => document.fullscreenElement === null)).toBe(true)
  await expect(seek).toHaveValue(pausedTime)
  await expect(panel.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Enter fullscreen', exact: true })).toBeFocused()
  await expectSharpCanvas(canvas)
  await panel.getByRole('button', { name: 'Enter fullscreen', exact: true }).click()
  await expect.poll(() => player.evaluate((el) => document.fullscreenElement === el)).toBe(true)
  // The browser can leave fullscreen independently of the player's button (e.g. Escape).
  await page.evaluate(() => document.exitFullscreen())
  await expect(panel.getByRole('button', { name: 'Enter fullscreen', exact: true })).toBeVisible()
  await expect(seek).toHaveValue(pausedTime)
  await panel.getByRole('button', { name: 'Enter fullscreen', exact: true }).click()
  await expect.poll(() => player.evaluate((el) => document.fullscreenElement === el)).toBe(true)
  await page.evaluate(() => { location.hash = '/' })
  await expect(panel).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => document.fullscreenElement === null)).toBe(true)
})

test('repository slides keep the selected cut, aspect, and slide in fullscreen', async ({ page }) => {
  await mockNetwork(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('./#/repo/octocat/Hello-World?year=2024&demo=1')
  await showRepoChapter(page, 'Video')
  const panel = page.getByTestId('video-panel')
  await panel.getByRole('radio', { name: 'Contributor thanks', exact: true }).click()
  await panel.getByRole('radio', { name: '9:16', exact: true }).click()
  await panel.getByRole('button', { name: 'Next slide', exact: true }).click()
  const canvas = panel.getByTestId('video-canvas')
  const scene = await canvas.getAttribute('aria-label')
  await panel.getByRole('button', { name: 'Enter fullscreen', exact: true }).click()
  await expect.poll(() => panel.getByRole('tabpanel').evaluate((el) => document.fullscreenElement === el)).toBe(true)
  await expectSharpCanvas(canvas, { width: 1080, height: 1920 })
  await expect(canvas).toHaveAttribute('aria-label', scene!)
  await expect(panel.getByRole('button', { name: 'Next slide', exact: true })).toBeInViewport({ ratio: 1 })
  await expect(panel.getByRole('button', { name: 'Exit fullscreen', exact: true })).toBeInViewport({ ratio: 1 })
  await panel.getByRole('button', { name: 'Exit fullscreen', exact: true }).click()
  await expect(canvas).toHaveAttribute('aria-label', scene!)
  await expect(panel.getByRole('radio', { name: 'Contributor thanks', exact: true })).toHaveAttribute('aria-checked', 'true')
  await expect(panel.getByRole('radio', { name: '9:16', exact: true })).toHaveAttribute('aria-checked', 'true')
})

for (const failure of ['unsupported', 'blocked'] as const) {
  test(`fullscreen reports when ${failure} without disrupting the player`, async ({ page }) => {
    await mockNetwork(page)
    await page.addInitScript((kind) => {
      if (kind === 'unsupported') {
        Object.defineProperty(document, 'fullscreenEnabled', { value: false })
      } else {
        HTMLElement.prototype.requestFullscreen = () => Promise.reject(new Error('Fullscreen was blocked.'))
      }
    }, failure)
    await page.goto('./#/demo')
    await showChapter(page, 'Video')
    const panel = page.getByTestId('video-panel')
    await panel.getByRole('button', { name: 'Enter fullscreen', exact: true }).click()
    await expect(panel.getByRole('alert')).toContainText(failure === 'unsupported' ? 'not available' : 'Fullscreen was blocked.')
    await expect(panel.getByRole('button', { name: 'Play video', exact: true })).toBeVisible()
  })
}
