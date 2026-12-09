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
    expect(file.suggestedFilename()).toMatch(/^github-unwrapped-\d{4}-(dark|light)\.svg$/)
    await expect(badge.getByText('<picture>').first()).toBeVisible()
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

  test('compare demo renders both people with a verdict and makes no network calls', async ({ page }) => {
    const calls: string[] = []
    page.on('request', (r) => {
      if (/api\.github\.com/.test(r.url())) calls.push(r.url())
    })
    await mockNetwork(page, 'ok')
    await page.goto('./#/compare/octocat/hubot?year=2024&demo=1')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('@octocat').first()).toBeVisible()
    await expect(page.getByText('@hubot').first()).toBeVisible()
    await expect(page.getByText(/rounds won/i)).toBeVisible()
    expect(calls).toEqual([])
  })

  test('compare share offers a tall All stats card', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.goto('./#/compare/octocat/hubot?year=2024&demo=1')
    const share = page.getByTestId('compare-share')
    await expect(share).toBeAttached({ timeout: 30_000 })
    await share.scrollIntoViewIfNeeded()
    await share.getByRole('radio', { name: /All stats/ }).click()
    const frame = share.getByTestId('compare-share-frame')
    await expect(frame).toHaveAttribute('data-size', 'all-stats')
    await expect(frame.locator('canvas')).toBeVisible({ timeout: 30_000 })
    await expect(share.getByText(/1080×\d{4} PNG/)).toBeVisible()
    const download = page.waitForEvent('download')
    await share.getByRole('button', { name: 'Download PNG' }).click()
    expect((await download).suggestedFilename()).toBe('github-unwrapped-2024-octocat-vs-hubot-all-stats.png')
  })

  test('repo demo renders a Repo Unwrapped and makes no network calls', async ({ page }) => {
    const calls: string[] = []
    page.on('request', (r) => {
      if (/api\.github\.com/.test(r.url())) calls.push(r.url())
    })
    await mockNetwork(page, 'ok')
    await page.goto('./#/repo/octocat/Hello-World?year=2024&demo=1')
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Hello-World', { timeout: 30_000 })
    await expect(page.getByText(/made-up/i).first()).toBeVisible()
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
    await expect(page.getByRole('button', { name: 'Unwrap this repo', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Try the demo', exact: true })).toHaveCount(0)
    await expect(page.getByLabel('Personal access token (PAT)')).toHaveCount(0)
    await expect(page.getByRole('checkbox', { name: /Include private contributions/i })).toHaveCount(0)
    await expect(page.getByRole('checkbox', { name: 'Hide bots/agents from contributors' })).not.toBeChecked()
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
    await expect(page.getByText('You found the Konami code. Merge conflict resolved.').first()).toBeAttached({ timeout: 10_000 })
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

test.describe('compare new challenger', () => {
  test('keeps one person, brings in someone new and reuses people already loaded', async ({ page }) => {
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
    const toggle = page.getByRole('button', { name: 'New challenger' })
    const monaProfileHits = () => log.filter((path) => path.toLowerCase() === '/users/monalisa').length
    // Run the fake clock forward through search pacing while keeping it aligned with the mock's response headers.
    await page.clock.install()
    const waitForView = async (a: string, b: string) => {
      const title = `@${a} vs @${b} · 2024 · GitHub Unwrapped`
      // Fetches and IndexedDB still take real time, so pause briefly between fake-clock jumps.
      for (let i = 0; i < 600 && (await page.title()) !== title; i++) {
        await page.clock.runFor(2_000)
        await new Promise((resolve) => setTimeout(resolve, 25))
      }
      await expect(page).toHaveTitle(title)
      await expect(toggle).toBeVisible()
    }

    await page.goto('./#/compare/monalisa/hubot?year=2024')
    await waitForView('monalisa', 'hubot')
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await toggle.click()
    await expect(page.getByRole('heading', { name: 'Bring in a new challenger' })).toBeVisible()
    await expect(page.getByLabel('Challenger for @monalisa')).toBeFocused()
    await expect(page.locator('.wr-cmp-loaded__chip')).toHaveCount(0)

    await page.getByLabel('Challenger for @monalisa').fill('octocat')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/#\/compare\/monalisa\/octocat\?year=2024$/)
    await waitForView('monalisa', 'octocat')
    expect(fetchedProfiles).toEqual(['hubot', 'octocat'])
    expect(monaProfileHits()).toBe(1)

    await toggle.click()
    const chip = page.getByRole('button', { name: 'Bring in @hubot' })
    await expect(chip).toBeVisible()
    await page.getByRole('radio', { name: 'Keep @octocat' }).check()
    await expect(page.getByLabel('Challenger for @octocat')).toBeVisible()
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((a) => Number.isFinite(Number(a.effect?.getComputedTiming().endTime)))
          .map((a) => a.finished.catch(() => null)),
      ),
    )
    const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
    expect((await new AxeBuilder({ page }).include('#wr-cmp-challenger').withTags(tags).analyze()).violations).toEqual([])

    const callsBefore = log.length
    await chip.click()
    await expect(page).toHaveURL(/#\/compare\/hubot\/octocat\?year=2024$/)
    await waitForView('hubot', 'octocat')
    expect(log.length).toBe(callsBefore)
    expect(fetchedProfiles).toEqual(['hubot', 'octocat'])
  })
})
