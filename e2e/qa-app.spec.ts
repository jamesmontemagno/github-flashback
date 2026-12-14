import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { mockNetwork, showChapter, waitForMockedReport } from './qa-mock.mjs'

// All network traffic is mocked (api.github.com, avatars). Set LIVE=1 to also run the live smoke test.

test('one entry point switches report types without overflow', async ({ page }) => {
  await mockNetwork(page)
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('./#/')
  const kinds = page.getByRole('radiogroup', { name: '1. Choose a Flashback' })
  await expect(kinds.getByRole('radio', { name: 'Developer profile' })).toBeInViewport()
  await kinds.getByRole('radio', { name: 'Head to head' }).click()
  await expect(page.getByRole('heading', { name: 'Two devs. One tape.' })).toBeVisible()
  await kinds.getByRole('radio', { name: 'Repository' }).click()
  await expect(page.getByRole('heading', { name: 'Your repo on replay.' })).toBeVisible()
  await kinds.getByRole('radio', { name: 'AI usage' }).click()
  await expect(page.getByRole('heading', { name: 'AI usage on rewind.' })).toBeVisible()
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
})

for (const path of ['u/monalisa', 'repo/acme/widgets']) {
  test(`mobile loading grid matches the progress bar for ${path}`, async ({ page }) => {
    // Hold the first API request so the loader stays on screen across viewports.
    await page.route('https://api.github.com/**', () => {})
    await page.route('https://github.com/*.png*', (route) => route.abort())
    await page.setViewportSize({ width: 320, height: 640 })
    await page.goto(`./#/${path}?year=2025`)
    const grid = page.locator('.wr-fill')
    const bar = page.getByRole('progressbar', { name: 'Loading progress' })
    await expect(bar).toBeVisible()
    for (const width of [320, 390, 640]) {
      await page.setViewportSize({ width, height: 844 })
      const frame = await grid.boundingBox()
      const track = await bar.boundingBox()
      const cell = await grid.locator('i').first().boundingBox()
      expect(Math.abs(frame!.x - track!.x)).toBeLessThanOrEqual(1)
      expect(Math.abs(frame!.width - track!.width)).toBeLessThanOrEqual(1)
      expect(Math.abs(cell!.width - cell!.height)).toBeLessThanOrEqual(1)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    }
    await page.setViewportSize({ width: 1280, height: 800 })
    const cell = await grid.locator('i').first().boundingBox()
    expect(cell!.width).toBeGreaterThan(0)
    expect(Math.abs(cell!.width - cell!.height)).toBeLessThanOrEqual(1)
  })
}

test.describe('lookup flows (mocked)', () => {
  test('happy path: form -> loading -> ready -> video -> dashboard with every section', async ({ page }, testInfo) => {
    const calls: string[] = []
    await mockNetwork(page, 'ok', { delay: 150, log: calls })
    await page.clock.install()
    await page.goto('./')
    await page.getByRole('textbox', { name: 'GitHub username' }).first().fill('monalisa')
    await expect(page.getByTestId('landing-copilot')).toHaveCount(0)
    await page.getByRole('button', { name: /start my flashback/i }).first().click()
    await expect(page.locator('#loading-title')).toBeVisible()
    await expect(page.getByRole('progressbar', { name: 'Loading progress' })).toBeVisible()
    await expect(page).toHaveURL(/#\/u\/monalisa/)

    test.setTimeout(150_000)
    await waitForMockedReport(page, '[data-testid="report-ready"]')
    const ready = page.getByTestId('report-ready')
    await expect(ready.getByRole('heading', { name: 'Your Flashback is ready.' })).toBeFocused()
    await expect(page.locator('#section-numbers')).toHaveCount(0)
    await expect(page.getByTestId('video-theater')).toHaveCount(0)
    await expect(ready).toContainText(/@monalisa/i)
    await page.screenshot({ path: testInfo.outputPath('profile-ready-desktop.png'), animations: 'disabled' })
    await expect(ready.getByRole('button', { name: 'Press play', exact: true })).toBeInViewport({ ratio: 1 })
    await page.keyboard.press('Tab')
    await expect(ready.getByRole('button', { name: 'Press play', exact: true })).toBeFocused()
    expect((await new AxeBuilder({ page }).include('[data-testid="report-ready"]').analyze()).violations).toEqual([])
    await page.keyboard.press('Enter')
    const theater = page.getByTestId('video-theater')
    await expect(theater.getByRole('button', { name: /Play my/ })).toBeVisible()
    await expect(theater.getByRole('button', { name: 'Pause', exact: true })).toHaveCount(0)
    await page.screenshot({ path: testInfo.outputPath('profile-reveal-video.png') })
    await theater.getByRole('button', { name: /Play my/ }).click()
    await expect(theater.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
    await theater.getByRole('slider', { name: 'Seek video' }).focus()
    await page.keyboard.press('End')
    await expect(theater.getByRole('button')).toHaveText(['Go to stats', /^Download (MP4|WebM)$/])
    await expect(theater.getByRole('button', { name: 'Go to stats' })).toBeFocused()
    await page.screenshot({ path: testInfo.outputPath('profile-reveal-done.png') })
    await theater.getByRole('button', { name: 'Go to stats' }).click()
    await expect(theater).toHaveCount(0)
    await expect(page.locator('#dash-title')).toBeFocused()
    await expect(page.locator('main h1').first()).toBeVisible()
    const chapters = [
      ['Overview', ['numbers']],
      ['Activity', ['calendar', 'rhythm']],
      ['Work', ['work', 'voice', 'boost']],
      ['AI', ['copilot']],
      ['Persona', ['you']],
      ['Video', ['video']],
      ['Share', ['cards', 'badge']],
    ] as const
    for (const [label, ids] of chapters) {
      await showChapter(page, label)
      for (const id of ids) await expect(page.locator(`#section-${id}`), `section ${id}`).toBeAttached()
      if (label === 'AI') await expect(page.locator('#section-copilot-cli')).toHaveCount(0)
    }
    await showChapter(page, 'Video')
    await expect(page.getByRole('heading', { name: 'Your year as a video' })).toBeAttached()
    expect(await page.getByText(/undefined|NaN|\[object Object\]/).count()).toBe(0)

    // An explicit second lookup still gets a reveal even when the report is cached.
    const before = calls.length
    await page.getByRole('navigation', { name: 'Breadcrumbs' }).getByRole('link', { name: 'GitHub Flashback' }).click()
    await page.setViewportSize({ width: 390, height: 844 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.getByRole('textbox', { name: 'GitHub username' }).fill('monalisa')
    await page.getByRole('button', { name: 'Start my flashback' }).click()
    const saved = page.getByRole('dialog', { name: 'Use the saved copy?' })
    await expect(saved.getByRole('radio', { name: 'Use saved copy' })).toBeChecked()
    await saved.getByRole('button', { name: 'Continue' }).click()
    await expect(ready).toBeVisible()
    await expect(ready.getByRole('heading')).toBeFocused()
    await expect(ready.locator('.fb-tape')).toContainText('DEVELOPER PROFILE')
    expect(await ready.evaluate((el) => el.getAnimations({ subtree: true }).some((a) => Number(a.effect?.getComputedTiming().endTime) > 50))).toBe(false)
    await page.screenshot({ path: testInfo.outputPath('profile-ready-mobile.png') })
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
      await expect(ready.getByRole('button', { name: 'View stats instead' })).toBeInViewport({ ratio: 1 })
    }
    expect((await new AxeBuilder({ page }).include('[data-testid="report-ready"]').analyze()).violations).toEqual([])
    await ready.getByRole('button', { name: 'View stats instead' }).click()
    await expect(page.locator('#dash-title')).toBeFocused()
    await expect(theater).toHaveCount(0)
    expect(calls.length).toBe(before)
    await page.reload()
    await expect(page.locator('#section-numbers')).toBeVisible()
    await expect(ready).toHaveCount(0)
    await expect(theater).toHaveCount(0)
    await page.goBack()
    await expect(page.getByRole('textbox', { name: 'GitHub username' })).toBeVisible()
    await page.goForward()
    await expect(page.locator('#section-numbers')).toBeVisible()
    await expect(ready).toHaveCount(0)
    await expect(theater).toHaveCount(0)
  })

  test('a failed explicit lookup still offers the reveal after a successful retry', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await mockNetwork(page, 'ratelimit')
    await page.clock.install()
    await page.goto('./')
    await page.getByRole('textbox', { name: 'GitHub username' }).fill('monalisa')
    await page.getByRole('button', { name: 'Start my flashback' }).click()
    await expect(page.getByRole('heading', { name: 'GitHub needs a breather.' })).toBeVisible()
    await expect(page.getByTestId('report-ready')).toHaveCount(0)
    await mockNetwork(page, 'ok')
    await page.getByRole('button', { name: 'Try again', exact: true }).click()
    await waitForMockedReport(page, '[data-testid="report-ready"]')
    await page.getByRole('button', { name: 'View stats instead' }).click()
    await expect(page.locator('#section-numbers')).toBeVisible()
    await expect(page.getByTestId('video-theater')).toHaveCount(0)
  })

  test('deep link and year param load the matching year without the form', async ({ page }) => {
    const log: string[] = []
    await mockNetwork(page, 'ok', { log })
    await page.clock.install()
    test.setTimeout(150_000)
    await page.goto('./#/u/monalisa?year=2024')
    await waitForMockedReport(page)
    await expect(page.getByTestId('report-ready')).toHaveCount(0)
    await expect(page.getByTestId('video-theater')).toHaveCount(0)
    await expect(page.locator('main h1').first()).toContainText('2024')
    // Official-first: an anonymous run never contacts the third-party calendar host unless the user opts in.
    expect(log).not.toContain('calendar')
    await expect(page).toHaveURL(/year=2024/)

    // The year is fixed on the results page; Start over returns to the form to pick settings again.
    await expect(page.locator('#dash-year')).toHaveCount(0)
    await showChapter(page, 'Activity')
    await expect(page.locator('#section-years a[href*="year="]')).toHaveCount(0)
    await page.getByRole('navigation', { name: 'Breadcrumbs' }).getByRole('link', { name: 'GitHub Flashback' }).click()
    await expect(page).toHaveURL(/#\/$/)
    await expect(page.getByRole('textbox', { name: 'GitHub username' }).first()).toBeVisible()
  })

  test('unknown user shows the not-found screen with a working form', async ({ page }) => {
    await mockNetwork(page, 'notfound')
    await page.goto('./#/u/ghost-user-1?year=2025')
    await expect(page.getByText('Profile not found')).toBeVisible({ timeout: 20_000 })
    await expect(page.getByRole('heading', { name: /couldn.t find @ghost-user-1/i })).toBeVisible()
    await expect(page.getByRole('textbox', { name: 'GitHub username' })).toBeVisible()
  })

  test('rate limit shows a countdown and offers a demo', async ({ page }) => {
    await mockNetwork(page, 'ratelimit')
    await page.goto('./#/u/monalisa?year=2025')
    await expect(page.getByRole('heading', { name: 'GitHub needs a breather.' })).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText(/You can try again in/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'See a demo' })).toBeVisible()
  })

  test('network failure shows the connection screen', async ({ page }) => {
    await mockNetwork(page, 'offline')
    await page.goto('./#/u/monalisa?year=2025')
    await expect(page.getByRole('heading', { name: /can.t reach GitHub/i })).toBeVisible({ timeout: 30_000 })
  })
})

test.describe('dashboard interactions (demo data)', () => {
  test('no-Copilot reports keep the getting-started chapter without a video beat or card', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.goto('./#/demo?variant=no-copilot')
    await showChapter(page, 'AI')
    const copilot = page.locator('#section-copilot')
    await expect(copilot).toContainText('No Copilot activity showed up')
    await expect(copilot.getByRole('link', { name: /Meet Copilot/ })).toHaveAttribute('href', 'https://github.com/features/copilot')

    await showChapter(page, 'Video')
    await page.locator('#section-video').scrollIntoViewIfNeeded()
    const video = page.getByTestId('video-panel')
    await expect(video).toBeVisible({ timeout: 30_000 })
    await expect(video.getByText('Copilot', { exact: true })).toHaveCount(0)

    await showChapter(page, 'Share')
    await page.locator('#section-cards').scrollIntoViewIfNeeded()
    const gallery = page.getByTestId('cards-gallery')
    await expect(gallery).toBeVisible({ timeout: 30_000 })
    await expect(gallery.getByText('More options', { exact: true })).toHaveCount(0)
    await expect(gallery.getByTestId('copilot-zip')).toHaveCount(0)

    await page.getByRole('button', { name: 'Power user', exact: true }).click()
    await showChapter(page, 'AI')
    await expect(page.locator('#section-copilot')).toContainText('Copilot style')

    await page.getByRole('button', { name: 'No Copilot', exact: true }).click()
    await showChapter(page, 'AI')
    await expect(copilot).toContainText('No Copilot activity showed up')
  })

  test('cards gallery: inline preview and compact options update', async ({ page }, testInfo) => {
    await mockNetwork(page, 'ok')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 1440, height: 1000 })
    await page.goto('./#/demo')
    await showChapter(page, 'Share')
    await page.locator('#section-cards').scrollIntoViewIfNeeded()
    const gallery = page.getByTestId('cards-gallery')
    await expect(gallery).toBeVisible({ timeout: 30_000 })
    const canvas = gallery.locator('canvas.cg-canvas')
    await expect(canvas).toBeVisible({ timeout: 30_000 })
    await expect(gallery.getByRole('heading', { name: 'Shareable card: Summary', exact: true })).toBeVisible()
    const actions = gallery.locator('.cg-actions')
    const separation = await actions.evaluate((el) => {
      const style = getComputedStyle(el)
      return { border: parseFloat(style.borderTopWidth), padding: parseFloat(style.paddingTop), margin: parseFloat(style.marginTop) }
    })
    expect(separation.border).toBeGreaterThanOrEqual(1)
    expect(separation.padding).toBeGreaterThanOrEqual(24)
    expect(separation.margin).toBeGreaterThanOrEqual(8)
    await page.locator('#section-cards').screenshot({
      path: testInfo.outputPath('share-cards-desktop.png'),
      style: '.wr-header, .wr-chapter-progress { visibility: hidden !important; }',
    })
    const before = await canvas.getAttribute('aria-label')
    await expect(gallery.getByRole('button', { name: 'Copy alt text' })).toHaveCount(0)
    await expect(gallery.getByRole('group', { name: 'Share' }).locator('.cg-net')).toHaveCount(4)
    await gallery.getByRole('radio', { name: 'Light' }).check()
    await gallery.getByRole('radio', { name: 'Square' }).check()
    await expect.poll(() => canvas.evaluate((el: HTMLCanvasElement) => el.width / el.height)).toBeCloseTo(1, 2)
    await expect.poll(() => canvas.getAttribute('aria-label')).toBe(before)
    await gallery.getByRole('button', { name: 'Next card' }).click()
    await expect(gallery.getByRole('group', { name: /2 of/ })).toBeVisible()
    await expect(gallery.getByRole('heading', { name: 'Shareable card: Busiest day', exact: true })).toBeVisible()
    await page.setViewportSize({ width: 390, height: 844 })
    await page.locator('#section-cards').screenshot({
      path: testInfo.outputPath('share-cards-mobile.png'),
      style: '.wr-header, .wr-chapter-progress { visibility: hidden !important; }',
    })
    await page.setViewportSize({ width: 320, height: 780 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    expect((await new AxeBuilder({ page }).include('[data-testid="cards-gallery"]').analyze()).violations).toEqual([])
  })

  test('video options use wrapping pills and retain keyboard selection', async ({ page }, testInfo) => {
    await mockNetwork(page)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 1440, height: 1000 })
    await page.goto('./#/demo')
    await showChapter(page, 'Video')
    const panel = page.getByTestId('video-panel')
    await expect(panel.getByRole('button', { name: 'Next slide' })).toBeEnabled()
    const formats = panel.getByRole('radiogroup', { name: 'Video format' })
    const widescreen = formats.getByRole('radio', { name: '16:9', exact: true })
    await expect(widescreen).toHaveAttribute('aria-checked', 'true')
    await widescreen.focus()
    await page.keyboard.press('ArrowLeft')
    await expect(formats.getByRole('radio', { name: '1:1', exact: true })).toHaveAttribute('aria-checked', 'true')
    await expect(panel.locator('.vp-stage')).toHaveAttribute('data-aspect', 'square')
    await page.keyboard.press('End')
    await expect(widescreen).toHaveAttribute('aria-checked', 'true')
    await panel.getByRole('tab', { name: 'Slides', exact: true }).focus()
    await page.keyboard.press('ArrowLeft')
    await expect(panel.getByRole('tab', { name: 'Video', exact: true })).toHaveAttribute('aria-selected', 'true')
    const play = panel.getByRole('button', { name: 'Play video', exact: true })
    await expect(play.locator('svg')).toHaveCount(1)
    for (const pill of await panel.locator('.vp-head .vp-chip').all()) {
      const box = await pill.evaluate((el) => ({ radius: parseFloat(getComputedStyle(el).borderRadius), height: el.getBoundingClientRect().height }))
      expect(box.radius).toBeGreaterThanOrEqual(22)
      expect(box.height).toBeGreaterThanOrEqual(44)
    }
    await panel.locator('.vp-local-badge').click()
    await page.locator('#section-video').screenshot({
      path: testInfo.outputPath('video-pills-desktop.png'),
      style: '.wr-header, .wr-chapter-progress { visibility: hidden !important; }',
    })
    await page.setViewportSize({ width: 390, height: 844 })
    await panel.locator('.vp-export').scrollIntoViewIfNeeded()
    await page.locator('#section-video').screenshot({
      path: testInfo.outputPath('video-pills-mobile.png'),
      style: '.wr-header, .wr-chapter-progress { visibility: hidden !important; }',
    })
    await page.setViewportSize({ width: 320, height: 780 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    for (const pill of await panel.locator('.vp-head .vp-chip').all()) {
      const bounds = await pill.boundingBox()
      expect(bounds!.x).toBeGreaterThanOrEqual(0)
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(320)
    }
    expect((await new AxeBuilder({ page }).include('[data-testid="video-panel"]').analyze()).violations).toEqual([])
  })

  test('offline backup controls are absent while card downloads remain available', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.goto('./#/demo')
    await showChapter(page, 'Overview')
    await expect(page.getByTestId('offline-save')).toHaveCount(0)
    await showChapter(page, 'Share')
    await expect(page.getByTestId('offline-save')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'All cards (ZIP)' })).toBeVisible()
  })

  test.describe('reduced motion', () => {
    test.use({ contextOptions: { reducedMotion: 'reduce' } })

    test('video panel defaults to slides and clicks through every scene', async ({ page }) => {
      await mockNetwork(page, 'ok')
      await page.goto('./#/demo')
      await showChapter(page, 'Video')
      await page.locator('#section-video').scrollIntoViewIfNeeded()
      const panel = page.getByTestId('video-panel')
      await expect(panel).toBeVisible({ timeout: 30_000 })
      const slides = panel.getByRole('tab', { name: 'Slides' })
      await expect(slides).toHaveAttribute('aria-selected', 'true')
      const next = panel.getByRole('button', { name: 'Next slide' })
      const prev = panel.getByRole('button', { name: 'Previous slide' })
      await expect(next).toBeEnabled({ timeout: 30_000 })
      await expect(prev).toBeDisabled()
      const seen = new Set<string>()
      for (let i = 0; i < 40 && (await next.isEnabled()); i++) {
        seen.add((await panel.getByTestId('video-canvas').getAttribute('aria-label')) ?? '')
        await next.click()
      }
      expect(seen.size).toBeGreaterThan(5)
      await expect(prev).toBeEnabled()
      await expect(panel.getByRole('button', { name: 'Play' })).toHaveCount(0)
    })
  })
})

test.describe('live smoke (opt-in)', () => {
  test.skip(!process.env.LIVE, 'set LIVE=1 to hit the real GitHub API')

  test('octocat renders a dashboard with plausible numbers', async ({ page }) => {
    test.setTimeout(240_000)
    const started = Date.now()
    const statuses: Record<string, number> = {}
    page.on('response', (r) => {
      const u = r.url()
      if (u.startsWith('https://api.github.com/')) {
        const k = `${new URL(u).host} ${r.status()}`
        statuses[k] = (statuses[k] ?? 0) + 1
      }
    })
    await page.goto('./#/u/octocat?year=2024')
    const rate = page.getByRole('heading', { name: 'GitHub needs a breather.' })
    const ok = page.locator('#section-numbers')
    await expect(ok.or(rate)).toBeAttached({ timeout: 200_000 })
    console.log(`live: ${Date.now() - started}ms`, JSON.stringify(statuses))
    test.skip(await rate.isVisible(), 'rate limited by real GitHub; try again later')
    await expect(page.locator('main h1').first()).toContainText(/octocat|The Octocat/i)
    const text = await page.locator('#section-numbers').innerText()
    expect(text).not.toMatch(/NaN|undefined/)
    expect(text).toMatch(/\d/)
  })
})
