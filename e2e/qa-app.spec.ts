import { expect, test } from '@playwright/test'
import { mockNetwork, waitForMockedReport } from './qa-mock.mjs'

// All network traffic is mocked (api.github.com, avatars). Set LIVE=1 to also run the live smoke test.
const sections = ['numbers', 'calendar', 'rhythm', 'work', 'voice', 'copilot', 'you', 'video', 'cards', 'share']

test('mobile navigation fits, dismisses, and switches back to inline links on desktop', async ({ page }) => {
  await mockNetwork(page)
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('./#/about')
  // Primer's SubdomainNavBar renders the small-screen menu in the element the toggle controls.
  const toggle = page.getByTestId('SubdomainNavBar-menuButton')
  const menu = page.locator(`[id="${await toggle.getAttribute('aria-controls')}"]`)
  const primary = page.getByRole('navigation', { name: 'Wrapped' })
  await expect(toggle).toHaveAccessibleName('Menu')
  await expect(toggle).toBeInViewport({ ratio: 1 })
  await expect(menu.getByRole('link', { name: 'Compare' })).toBeHidden()

  await toggle.focus()
  await page.keyboard.press('Enter')
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await expect(toggle).toHaveAccessibleName('Close')
  await expect(menu.getByRole('link')).toHaveText(['Compare', 'Repo', 'AI Usage', 'Demo', 'About'])
  await expect(menu.getByRole('link', { name: 'About' })).toHaveAttribute('aria-current', 'page')
  await page.keyboard.press('Tab')
  await expect(menu.getByRole('link', { name: 'Compare' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(menu.getByRole('link', { name: 'Compare' })).toBeHidden()

  await toggle.click()
  await menu.getByRole('link', { name: 'Repo' }).click()
  await expect(page).toHaveURL(/#\/repo$/)
  await page.setViewportSize({ width: 1100, height: 640 })
  await expect(toggle).toBeHidden()
  await expect(primary.getByRole('link', { name: 'Repo' })).toBeInViewport({ ratio: 1 })
  await expect(primary.getByRole('link', { name: 'Repo' })).toHaveAttribute('aria-current', 'page')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(toggle).toBeVisible()
  await expect(menu.getByRole('link', { name: 'Compare' })).toBeHidden()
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
    expect((await grid.locator('i').first().boundingBox())!.width).toBe(18)
  })
}

test.describe('lookup flows (mocked)', () => {
  test('happy path: form -> loading -> dashboard with every section', async ({ page }) => {
    await mockNetwork(page, 'ok', { delay: 150 })
    await page.clock.install()
    await page.goto('./')
    await page.getByRole('textbox', { name: 'GitHub username' }).first().fill('monalisa')
    await page.getByRole('button', { name: /wrap up my year/i }).first().click()
    await page.getByRole('dialog').getByRole('button', { name: 'Okay, continue' }).click()
    await expect(page.getByRole('heading', { name: /^wrapping your year/i })).toBeVisible()
    await expect(page.getByRole('progressbar', { name: 'Loading progress' })).toBeVisible()
    await expect(page).toHaveURL(/#\/u\/monalisa/)

    test.setTimeout(150_000)
    await waitForMockedReport(page)
    await expect(page.locator('main h1').first()).toBeVisible()
    for (const id of sections) await expect(page.locator(`#section-${id}`), `section ${id}`).toBeAttached()
    await expect(page.getByRole('heading', { name: 'Your year, as a video.' })).toBeAttached()
    expect(await page.getByText(/undefined|NaN|\[object Object\]/).count()).toBe(0)
  })

  test('deep link and year param load the matching year without the form', async ({ page }) => {
    const log: string[] = []
    await mockNetwork(page, 'ok', { log })
    await page.clock.install()
    test.setTimeout(150_000)
    await page.goto('./#/u/monalisa?year=2024')
    await waitForMockedReport(page)
    await expect(page.locator('main h1').first()).toContainText('2024')
    // Official-first: an anonymous run never contacts the third-party calendar host unless the user opts in.
    expect(log).not.toContain('calendar')
    await expect(page).toHaveURL(/year=2024/)

    // The year is fixed on the results page; Start over returns to the form to pick settings again.
    await expect(page.locator('#dash-year')).toHaveCount(0)
    await expect(page.locator('#section-years a[href*="year="]')).toHaveCount(0)
    await page.getByRole('button', { name: 'Start over' }).click()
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
    const copilot = page.locator('#section-copilot')
    await expect(copilot).toContainText('Copilot is waiting for you')
    await expect(copilot.getByRole('link', { name: /Meet Copilot/ })).toHaveAttribute('href', 'https://github.com/features/copilot')
    await expect(page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Copilot', exact: true })).toHaveCount(1)

    await page.locator('#section-video').scrollIntoViewIfNeeded()
    const video = page.getByTestId('video-panel')
    await expect(video).toBeVisible({ timeout: 30_000 })
    await expect(video.getByText('Copilot', { exact: true })).toHaveCount(0)

    await page.locator('#section-cards').scrollIntoViewIfNeeded()
    const gallery = page.getByTestId('cards-gallery')
    await expect(gallery).toBeVisible({ timeout: 30_000 })
    await expect(gallery.getByRole('button', { name: /Open Copilot card preview/i })).toHaveCount(0)

    await page.getByRole('button', { name: 'Power user', exact: true }).click()
    await expect(page.locator('#section-copilot')).toHaveCount(1)
    await page.locator('#section-share').scrollIntoViewIfNeeded()
    const share = page.getByTestId('share-panel')
    await expect(share).toBeVisible({ timeout: 30_000 })
    await share.getByTestId('share-kind').selectOption('copilot')
    await expect(share.getByTestId('share-kind')).toHaveValue('copilot')

    await page.getByRole('button', { name: 'No Copilot', exact: true }).click()
    await expect(copilot).toContainText('Copilot is waiting for you')
    await expect(share.getByTestId('share-kind')).toHaveValue('summary')
    await expect(share.getByTestId('share-kind').locator('option[value="copilot"]')).toHaveCount(0)
    await expect(share.locator('.sp-meta')).toContainText('Summary')
  })

  test('cards gallery: theme/size radios, preview dialog and stepping', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.goto('./#/demo')
    await page.locator('#section-cards').scrollIntoViewIfNeeded()
    const gallery = page.getByTestId('cards-gallery')
    await expect(gallery).toBeVisible({ timeout: 30_000 })
    await gallery.getByRole('radio', { name: 'Light' }).click()
    await expect(gallery.getByRole('radio', { name: 'Light' })).toHaveAttribute('aria-checked', 'true')
    const sizeRadios = gallery.getByRole('radiogroup', { name: 'Size' }).getByRole('radio')
    await sizeRadios.nth(1).click()
    await expect(sizeRadios.nth(1)).toHaveAttribute('aria-checked', 'true')

    await gallery.getByRole('button', { name: /^Open .* card preview/ }).first().click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    const before = await dialog.getAttribute('aria-label')
    await dialog.getByRole('button', { name: 'Next card' }).click()
    await expect.poll(() => dialog.getAttribute('aria-label')).not.toBe(before)
    await dialog.getByRole('button', { name: 'Close preview' }).click()
    await expect(dialog).toBeHidden()
  })

  test('share panel: kind select works; post text and link are populated', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.goto('./#/demo')
    await page.locator('#section-share').scrollIntoViewIfNeeded()
    const panel = page.getByTestId('share-panel')
    await expect(panel).toBeVisible({ timeout: 30_000 })
    const text = panel.getByTestId('share-text')
    await expect(text).not.toBeEmpty()
    await expect(text).toHaveValue(/#GitHubWrapped/)
    const options = await panel.getByTestId('share-kind').locator('option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value))
    expect(options.length).toBeGreaterThan(3)
    await panel.getByTestId('share-kind').selectOption(options[2]!)
    await expect(panel.getByTestId('share-kind')).toHaveValue(options[2]!)
    await expect(panel.getByTestId('share-link')).toHaveAttribute('readonly', '')
    await expect(panel.getByTestId('share-link')).toHaveValue(/year=\d{4}/)
  })

  test.describe('reduced motion', () => {
    test.use({ contextOptions: { reducedMotion: 'reduce' } })

    test('video panel defaults to slides and clicks through every scene', async ({ page }) => {
      await mockNetwork(page, 'ok')
      await page.goto('./#/demo')
      await page.locator('#section-video').scrollIntoViewIfNeeded()
      const panel = page.getByTestId('video-panel')
      await expect(panel).toBeVisible({ timeout: 30_000 })
      const slides = panel.getByRole('button', { name: /slides/i })
      await expect(slides).toHaveAttribute('aria-pressed', 'true')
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
