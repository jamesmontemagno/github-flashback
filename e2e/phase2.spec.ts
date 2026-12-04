import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { mockNetwork } from './qa-mock.mjs'

// Phase 2 features. Everything runs from demo data or mocked network: no request leaves the machine.

test.describe('phase 2 (demo data)', () => {
  test('boost demo shows the exact-numbers chapter', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.goto('./#/demo?variant=boost')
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
    const badge = page.locator('#section-badge')
    await expect(badge).toBeAttached({ timeout: 30_000 })
    await badge.scrollIntoViewIfNeeded()
    const download = page.waitForEvent('download')
    await badge.getByRole('button', { name: /^Download (dark|light) SVG$/ }).first().click()
    const file = await download
    expect(file.suggestedFilename()).toMatch(/^github-wrapped-\d{4}-(dark|light)\.svg$/)
    await expect(badge.getByText('<picture>').first()).toBeVisible()
  })

  test('copilot CLI importer shows made-up data from the example button', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.goto('./#/demo')
    const cli = page.locator('#section-copilot-cli')
    await expect(cli).toBeAttached({ timeout: 30_000 })
    await cli.scrollIntoViewIfNeeded()
    await cli.getByRole('button', { name: 'Try an example' }).click()
    await expect(cli.getByRole('heading', { name: 'Your Copilot year' })).toBeVisible()
    await expect(cli.getByText(/made-up example/i).first()).toBeVisible()
  })

  test('compare demo renders both people with a verdict and makes no network calls', async ({ page }) => {
    const calls: string[] = []
    page.on('request', (r) => {
      if (/api\.github\.com|jogruber/.test(r.url())) calls.push(r.url())
    })
    await mockNetwork(page, 'ok')
    await page.goto('./#/compare/octocat/hubot?year=2024&demo=1')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('@octocat').first()).toBeVisible()
    await expect(page.getByText('@hubot').first()).toBeVisible()
    await expect(page.getByText(/rounds won/i)).toBeVisible()
    expect(calls).toEqual([])
  })

  test('repo demo renders a Repo Wrapped and makes no network calls', async ({ page }) => {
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

  test('compare and repo entry forms render, each with an optional PAT entry', async ({ page }) => {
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
    await expect(page.getByRole('button', { name: /vs: swap the two usernames/i })).toBeVisible()
    await page.getByRole('button', { name: /Add a GitHub PAT for faster comparisons/i }).click()
    await expect(page.getByLabel('Personal access token (PAT)')).toBeVisible()
    await expect(page.getByRole('checkbox', { name: /Include private contributions/i })).toBeVisible()
    await settle()
    expect((await new AxeBuilder({ page }).withTags(tags).analyze()).violations).toEqual([])

    await page.goto('./#/repo')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await page.getByRole('button', { name: /Add a GitHub PAT for a higher limit/i }).click()
    await expect(page.getByLabel('Personal access token (PAT)')).toBeVisible()
    await expect(page.getByText(/Private repositories are\s+never read/)).toBeVisible()
    await expect(page.getByRole('checkbox')).toHaveCount(0)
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
  test('the token field never ends up in the URL or storage', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.goto('./')
    const token = 'ghp_abcdefghijklmnopqrstuvwxyz0123456789'
    await page.getByRole('button', { name: /Add a GitHub PAT for more stats/i }).click()
    await expect(page.getByText(/Exact contribution calendar/)).toBeVisible()
    await expect(page.getByLabel('Personal access token (PAT)')).toBeVisible()
    await expect(page.getByText(/classic repo scope can grant write access/).first()).toBeVisible()
    const field = page.getByLabel(/token/i).first()
    await field.fill(token)
    expect(page.url()).not.toContain(token)
    const stored = await page.evaluate(async () => {
      const dump: string[] = []
      for (const store of [localStorage, sessionStorage]) for (let i = 0; i < store.length; i++) dump.push(`${store.key(i)}=${store.getItem(store.key(i)!)}`)
      return dump.join('\n')
    })
    expect(stored).not.toContain(token)
  })
})
