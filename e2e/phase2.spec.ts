import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { mockNetwork, showChapter } from './qa-mock.mjs'

// Phase 2 features. Everything runs from demo data or mocked network: no request leaves the machine.

test.describe('phase 2 (demo data)', () => {
  test('boost demo shows the exact-numbers chapter', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.goto('./#/demo?variant=boost')
    await showChapter(page, 'Work')
    const boost = page.locator('#section-boost')
    await expect(boost).toBeAttached({ timeout: 30_000 })
    await boost.scrollIntoViewIfNeeded()
    await expect(boost.locator('.wr-tile__label', { hasText: 'Private contributions' })).toBeVisible()
    await expect(boost.getByText('Biggest pull request').first()).toBeVisible()
    await expect(boost.getByText(/Sample boost/i).first()).toBeVisible()
  })

  test('years chapter lists every year and can be read as a table', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.goto('./#/demo')
    await showChapter(page, 'Activity')
    const years = page.locator('#section-years')
    await expect(years).toBeAttached({ timeout: 30_000 })
    await years.scrollIntoViewIfNeeded()
    await expect(years.getByText('Your biggest year')).toBeVisible()
    await years.getByText('View as a table').click()
    await expect(years.getByRole('table')).toBeVisible()
  })

  test('badge chapter offers light and dark SVG downloads', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.goto('./#/demo')
    await showChapter(page, 'Share')
    const badge = page.locator('#section-badge')
    await expect(badge).toBeAttached({ timeout: 30_000 })
    await badge.scrollIntoViewIfNeeded()
    const download = page.waitForEvent('download')
    await badge.getByRole('button', { name: /^Download (dark|light) SVG$/ }).first().click()
    const file = await download
    expect(file.suggestedFilename()).toMatch(/^github-flashback-\d{4}-(dark|light)\.svg$/)
    const snippet = badge.getByRole('region', { name: 'HTML picture snippet' })
    const site = await page.locator('link[rel="canonical"]').getAttribute('href')
    await expect(snippet).toContainText(`<a href="${site}#/u/octocat?year=`)
    await badge.getByRole('checkbox', { name: 'Link the badge to my Flashback page' }).uncheck()
    await expect(snippet).toContainText('<picture>')
    await expect(snippet).not.toContainText('<a href=')
  })

  test('themed badges preview and download the same SVG on either README background', async ({ page }) => {
    await mockNetwork(page)
    await page.goto('./#/demo?year=2026')
    await showChapter(page, 'Share')
    const badge = page.locator('#section-badge')
    const previews = badge.getByRole('img')
    const snippet = badge.getByRole('region', { name: 'Markdown snippet' })
    for (const [design, layout, suffix] of [
      ['Sunset', 'Card', 'sunset'],
      ['VHS tape', 'Wide', 'wide-vhs'],
      ['Polaroid', 'Pill', 'pill-polaroid'],
    ]) {
      await badge.getByRole('radio', { name: design, exact: true }).check()
      await badge.getByRole('radio', { name: layout, exact: true }).check()
      const filename = `github-flashback-2026-${suffix}.svg`
      await expect(snippet).toContainText(`](./${filename})`)
      await expect(badge.getByRole('button', { name: /Download both/ })).toHaveCount(0)
      await expect(previews).toHaveCount(2)
      const [dark, light] = await previews.evaluateAll((images: HTMLImageElement[]) => images.map((img) => img.src))
      expect(dark).toBe(light)
      const download = page.waitForEvent('download')
      await badge.getByRole('button', { name: /^Download .* SVG$/ }).click()
      const file = await download
      expect(file.suggestedFilename()).toBe(filename)
      expect(decodeURIComponent(dark)).toContain(readFileSync(await file.path(), 'utf8'))
    }
    await expect(badge.getByRole('checkbox', { name: 'Shimmer' })).toHaveCount(0)
    await badge.getByRole('radio', { name: 'Classic' }).check()
    await expect(badge.getByRole('region', { name: 'HTML picture snippet' })).toContainText('<picture>')
  })

  test('reduced motion pauses the badge preview without changing the selected SVG download', async ({ page }) => {
    await mockNetwork(page)
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.goto('./#/demo')
    await showChapter(page, 'Share')
    const badge = page.locator('#section-badge')
    const preview = badge.getByRole('figure', { name: 'Dark mode README' }).getByRole('img')
    const source = () => preview.evaluate((img: HTMLImageElement) => img.src)
    const original = await source()
    await badge.getByRole('checkbox', { name: 'Shimmer' }).check()
    await expect(preview).toHaveAttribute('src', /keyframes/)
    const selected = await source()

    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect(badge.getByText(/Reduced motion is on/)).toBeVisible()
    await expect(preview).toHaveAttribute('src', original)
    const download = page.waitForEvent('download')
    await badge.getByRole('button', { name: 'Download dark SVG' }).click()
    const file = await download
    expect(decodeURIComponent(selected)).toContain(readFileSync(await file.path(), 'utf8'))
  })

  test('Copilot CLI importer does not preload demo data as personal usage', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.goto('./#/demo')
    await showChapter(page, 'AI')
    const cli = page.locator('#section-copilot-cli')
    await expect(cli).toBeAttached({ timeout: 30_000 })
    await cli.scrollIntoViewIfNeeded()
    await expect(cli.getByRole('button', { name: 'Choose usage files' })).toBeVisible()
    await expect(cli).not.toContainText('usage added')
  })

  test('compare demo puts profiles first with a compact accessible header and no network calls', async ({ page }) => {
    const calls: string[] = []
    page.on('request', (r) => {
      if (/api\.github\.com/.test(r.url())) calls.push(r.url())
    })
    await mockNetwork(page, 'ok')
    await page.goto('./#/compare/octocat/hubot?year=2024&demo=1')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('The Octocat vs Hubot · 2024', { timeout: 30_000 })
    await expect(page.getByRole('heading', { level: 1 })).toHaveClass('wr-sr-only')
    const toolbar = page.getByRole('navigation', { name: 'Comparison options' })
    await expect(toolbar.getByRole('link')).toHaveCount(1)
    await expect(toolbar.getByRole('link', { name: 'New comparison' })).toBeVisible()
    await expect(toolbar.getByRole('button')).toHaveCount(0)
    await expect(page.locator('.wr-cmp-head, .wr-cmp-more, .wr-cmp > .wr-container > .wr-cmp-public-note')).toHaveCount(0)
    await expect(page.getByText('@octocat').first()).toBeVisible()
    await expect(page.getByText('@hubot').first()).toBeVisible()
    await expect(page.getByText(/rounds won/i)).toBeVisible()
    const faceoff = page.locator('.wr-cmp-faceoff')
    const headerHeight = async () => (await faceoff.boundingBox())!.y - (await page.locator('.wr-cmp').boundingBox())!.y
    expect(await headerHeight()).toBeLessThan(110)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    expect((await new AxeBuilder({ page }).include('.wr-cmp').analyze()).violations).toEqual([])
    await page.setViewportSize({ width: 320, height: 844 })
    expect(await headerHeight()).toBeLessThan(110)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    expect(calls).toEqual([])
    await toolbar.getByRole('link', { name: 'New comparison' }).click()
    await expect(page).toHaveURL(/#\/compare\?year=2024$/)
    await expect(page.getByRole('textbox', { name: 'First username' })).toHaveValue('')
    await expect(page.getByRole('textbox', { name: 'Second username' })).toHaveValue('')
  })

  test('compare share offers a tall All stats card', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.goto('./#/compare/octocat/hubot?year=2024&demo=1')
    const share = page.getByTestId('compare-share')
    await expect(share).toBeAttached({ timeout: 30_000 })
    await share.scrollIntoViewIfNeeded()
    await expect(share.getByRole('radio', { name: 'Sunset' })).toBeChecked()
    await share.getByRole('radio', { name: /All stats/ }).click()
    const frame = share.getByTestId('compare-share-frame')
    await expect(frame).toHaveAttribute('data-size', 'all-stats')
    await expect(frame.locator('canvas')).toBeVisible({ timeout: 30_000 })
    await expect(share.getByText(/1080×\d{4} PNG/)).toBeVisible()
    const download = page.waitForEvent('download')
    await share.getByRole('button', { name: 'Download PNG' }).click()
    expect((await download).suggestedFilename()).toBe('github-flashback-2024-octocat-vs-hubot-all-stats.png')
  })

  test('the repository tape opens a labeled sample for the chosen year without GitHub requests', async ({ page }) => {
    const calls: string[] = []
    page.on('request', (r) => {
      if (/api\.github\.com/.test(r.url())) calls.push(r.url())
    })
    await mockNetwork(page, 'ok')
    await page.goto('./#/repo?year=2024')
    await expect(page.locator('.fb-tape__year')).toHaveText('2024')
    await page.getByRole('link', { name: 'View sample' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Hello-World, 2024 Flashback', { timeout: 30_000 })
    await expect(page.getByText('Demo · sample data', { exact: true })).toBeVisible()
    expect(calls).toEqual([])
  })

  test('compare and repo entry forms keep a single focused action and no raw-token field', async ({ page }) => {
    await mockNetwork(page, 'ok')
    const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
    // Let the panel's reveal finish so axe measures resting colours, not a half-faded frame.
    const settle = () =>
      page.evaluate(() =>
        Promise.all(
          document
            .getAnimations()
            .filter((a) => Number.isFinite(Number(a.effect?.getComputedTiming().endTime)))
            .map((a) => a.finished.catch(() => null)),
        ),
      )

    await page.goto('./#/compare')
    await expect(page.getByRole('textbox', { name: 'First username' })).toBeVisible()
    await expect(page.getByRole('textbox', { name: 'Second username' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Compare', exact: true })).toBeVisible()
    await expect(page.getByLabel('Personal access token (PAT)')).toHaveCount(0)
    await expect(page.getByRole('checkbox', { name: /Include private contributions/i })).toHaveCount(0)
    await settle()
    expect((await new AxeBuilder({ page }).withTags(tags).analyze()).violations).toEqual([])

    await page.goto('./#/repo')
    await expect(page.getByRole('textbox', { name: 'Repository' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Flash back on this repo', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Try the demo', exact: true })).toHaveCount(0)
    await expect(page.getByLabel('Personal access token (PAT)')).toHaveCount(0)
    await expect(page.getByRole('checkbox', { name: /Include private contributions/i })).toHaveCount(0)
    await expect(page.getByRole('checkbox', { name: 'Hide bots/agents from contributors' })).toHaveCount(0)
    await settle()
    expect((await new AxeBuilder({ page }).withTags(tags).analyze()).violations).toEqual([])
  })

  test('konami code celebrates without breaking the page', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.goto('./#/demo')
    await expect(page.locator('main')).toBeVisible()
    await page.locator('body').click({ position: { x: 4, y: 4 } })
    for (const key of ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a']) {
      await page.keyboard.press(key)
    }
    await expect(page.getByText('Rewind! You found the Konami code. Merge conflict resolved.').first()).toBeAttached({ timeout: 10_000 })
  })
})

test.describe('boost privacy', () => {
  test('Boost does not ask users to paste a raw token', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.goto('./#/demo?variant=boost')
    await showChapter(page, 'Work')
    const boost = page.locator('#section-boost')
    await expect(boost).toContainText('Sample Boost')
    await expect(boost.getByLabel('Personal access token (PAT)')).toHaveCount(0)
    await expect(boost.getByRole('button', { name: /GitHub PAT|personal access token/i })).toHaveCount(0)
  })
})

test.describe('compare cached profiles', () => {
  test('keeps the compact header while reusing people between comparison routes', async ({ page }) => {
    const log: string[] = []
    await mockNetwork(page, 'ok', { log })
    // The shared mock only knows monalisa. Serve the same made-up fixture under any other login so three people can rotate.
    const fixture = JSON.parse(readFileSync(new URL('../src/data/__fixtures__/user.json', import.meta.url), 'utf8'))
    const fetchedProfiles: string[] = []
    await page.route(/^https:\/\/api\.github\.com\/users\/(?!monalisa(?:[/?]|$))[^/?]+/i, (route) => {
      const [, login = '', rest] = /^\/users\/([^/]+)(\/.*)?$/.exec(new URL(route.request().url()).pathname) ?? []
      if (!rest) fetchedProfiles.push(login)
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: {
          'access-control-allow-origin': '*',
          'access-control-expose-headers': 'x-ratelimit-limit, x-ratelimit-remaining, x-ratelimit-reset, x-ratelimit-resource',
          'x-ratelimit-limit': '60',
          'x-ratelimit-remaining': '50',
          'x-ratelimit-resource': 'core',
          'x-ratelimit-reset': String(Math.ceil(Date.now() / 1000) + 3600),
        },
        body: JSON.stringify(rest ? [] : { ...fixture, login, name: null, id: fixture.id + login.length }),
      })
    })
    const toolbar = page.getByRole('navigation', { name: 'Comparison options' })
    const monaProfileHits = () => log.filter((path) => path.toLowerCase() === '/users/monalisa').length
    // Run the fake clock forward through search pacing while keeping it aligned with the mock's response headers.
    await page.clock.install()
    const waitForView = async (a: string, b: string) => {
      const title = `@${a} vs @${b} · 2024 · GitHub Flashback`
      // Fetches and IndexedDB still take real time, so pause briefly between fake-clock jumps.
      for (let i = 0; i < 600 && (await page.title()) !== title; i++) {
        await page.clock.runFor(2_000)
        await new Promise((resolve) => setTimeout(resolve, 25))
      }
      await expect(page).toHaveTitle(title)
      await expect(toolbar).toHaveText('New comparison')
    }

    await page.goto('./#/compare/monalisa/hubot?year=2024')
    await waitForView('monalisa', 'hubot')
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
    await page.goto('./#/compare/monalisa/octocat?year=2024')
    await expect(page).toHaveURL(/#\/compare\/monalisa\/octocat\?year=2024$/)
    await waitForView('monalisa', 'octocat')
    expect(fetchedProfiles).toEqual(['hubot', 'octocat'])
    expect(monaProfileHits()).toBe(1)

    const callsBefore = log.length
    await page.goto('./#/compare/hubot/octocat?year=2024')
    await expect(page).toHaveURL(/#\/compare\/hubot\/octocat\?year=2024$/)
    await waitForView('hubot', 'octocat')
    expect(log.length).toBe(callsBefore)
    expect(fetchedProfiles).toEqual(['hubot', 'octocat'])
  })
})
