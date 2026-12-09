import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { PNG } from 'pngjs'
import { mockNetwork } from './qa-mock.mjs'

test('a cold contributor endpoint recovers a yearly lower bound, then Refresh picks up finished statistics', async ({ page }) => {
  await mockNetwork(page)
  await page.addInitScript(() => localStorage.setItem('wrapped:theater', 'on'))
  await page.clock.install({ time: new Date('2026-02-10T12:00:00Z') })
  let ready = false
  let metadataCalls = 0
  const authors = ['zora', 'alex']
  await page.route('https://api.github.com/**', async (route) => {
    const url = new URL(route.request().url())
    const p = url.pathname
    let data: unknown = []
    let status = 200
    if (p === '/repos/acme/widgets') {
      metadataCalls++
      data = {
        name: 'widgets', owner: { login: 'acme', avatar_url: null }, created_at: '2020-01-01T00:00:00Z',
        size: 42, stargazers_count: 0, forks_count: 0, description: 'A synthetic repository', language: 'TypeScript',
      }
    } else if (p.endsWith('/stats/contributors')) {
      status = ready ? 200 : 202
      data = ready ? [...authors, 'pat'].map((login) => ({
        author: { login, type: 'User', avatar_url: null },
        weeks: [{ w: Date.parse('2026-01-04T00:00:00Z') / 1000, c: 10 }],
      })) : {}
    } else if (p.endsWith('/stats/commit_activity')) {
      status = 204
    } else if (p === '/repos/acme/widgets/commits') {
      expect(url.searchParams.get('since')).toBe('2026-01-01T00:00:00Z')
      expect(url.searchParams.get('until')).toBe('2026-02-10T23:59:59Z')
      data = [...authors, 'helper[bot]'].map((login, i) => ({
        sha: `commit-${i}`, commit: { committer: { date: '2026-01-10T12:00:00Z' } },
        author: { login, type: login.endsWith('[bot]') ? 'Bot' : 'User', avatar_url: null },
      }))
    } else if (p === '/repos/acme/widgets/languages') {
      data = { TypeScript: 1000, CSS: 250 }
    } else if (p.startsWith('/search/')) {
      const copilot = /copilot/i.test(url.searchParams.get('q') ?? '')
      data = { total_count: copilot ? 0 : p === '/search/commits' ? 40 : 6, incomplete_results: false, items: [] }
    }
    await route.fulfill({
      status, contentType: 'application/json', body: status === 204 ? '' : JSON.stringify(data),
      headers: { 'access-control-allow-origin': '*', 'x-ratelimit-remaining': '50' },
    })
  })
  await page.goto('./#/repo?year=2026')
  await page.getByRole('textbox', { name: 'GitHub repository' }).fill('acme/widgets')
  await page.getByRole('button', { name: 'Wrap this repo' }).click()
  const contributors = page.locator('.wr-tile').filter({ has: page.locator('.wr-tile__label', { hasText: /^Contributors$/ }) })
  const waitForContributors = async (count: string) => {
    await expect.poll(async () => {
      await page.clock.runFor(7_000)
      return contributors.locator('.wr-sr-only').allTextContents()
    }, { timeout: 45_000, intervals: [100] }).toEqual([count])
    await page.clock.resume()
  }
  await waitForContributors('2+')
  await page.getByRole('button', { name: 'Skip to repo stats' }).click()
  await expect(page.getByRole('button', { name: 'Contributors: at least', exact: true })).toBeVisible()
  await expect(page.locator('.rp-wall__name')).toHaveText(['alex', 'zora'])
  await page.getByRole('button', { name: 'Browse cards' }).click()
  const cards = page.getByRole('radiogroup', { name: 'Card design' })
  await expect(cards.getByRole('radio', { name: 'Ship Log' })).toBeVisible()
  await expect(cards.getByRole('radio', { name: 'Pace' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Video studio' }).click()
  const video = page.getByTestId('video-panel')
  await expect(video.getByRole('radio', { name: 'Contributor thanks' })).toBeVisible()
  await expect(page.locator('#section-video')).toContainText('2026 identified contributors (partial list)')

  ready = true
  await page.getByRole('button', { name: 'Refresh this report from GitHub' }).click()
  await waitForContributors('3')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Contributors: Exact', exact: true })).toBeVisible()
  expect(metadataCalls).toBe(2)
})

test('repository videos offer both cuts and every format, with accessible reduced-motion credits on mobile', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const apiCalls: string[] = []
  page.on('request', (r) => { if (r.url().startsWith('https://api.github.com')) apiCalls.push(r.url()) })
  await mockNetwork(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('./#/repo/octocat/Hello-World?year=2024&demo=1')
  await page.getByRole('button', { name: 'Video studio' }).click()
  const panel = page.getByTestId('video-panel')
  await expect(panel.getByRole('button', { name: 'Next slide' })).toBeVisible()
  await expect(panel.getByRole('radio', { name: 'Repo recap' })).toHaveAttribute('aria-checked', 'true')
  await panel.getByRole('radio', { name: 'Contributor thanks' }).click()
  await expect(panel.getByTestId('video-canvas')).toHaveAccessibleName(/scene octocat\/Hello-World · 2024 Wrapped/)
  await panel.getByRole('button', { name: 'Next slide' }).click()
  await expect(panel.getByTestId('video-canvas')).toHaveAccessibleName(/scene Contributors by commits · 1 of 2/)
  await panel.getByRole('button', { name: 'Next slide' }).click()
  await panel.getByRole('button', { name: 'Next slide' }).click()
  await expect(panel.getByTestId('video-canvas')).toHaveAccessibleName(/scene ≈25 contributors in total/)
  const credits = page.locator('#section-video details')
  await credits.locator('summary').click()
  const ranks = credits.getByRole('listitem')
  await expect(ranks.nth(0)).toHaveText('GitHub Copilot')
  await expect(ranks.nth(1)).toHaveText('@octocat')
  await expect(ranks.nth(1)).toHaveAttribute('value', '2')
  await expect(credits).not.toContainText('[bot]')
  for (const [label, aspect] of [['1:1', 'square'], ['16:9', 'landscape'], ['9:16', 'vertical']]) {
    await panel.getByRole('radio', { name: label!, exact: true }).click()
    await expect(panel.locator('.vp-stage')).toHaveAttribute('data-aspect', aspect!)
  }
  await page.setViewportSize({ width: 320, height: 780 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  const accessibility = await new AxeBuilder({ page }).include('#section-video').include('#section-copilot').include('#section-people').analyze()
  expect(accessibility.violations).toEqual([])
  await expect(page.locator('#section-copilot')).toContainText('Copilot in Hello-World.')
  await expect(page.locator('.rp-wall__name').first()).toHaveText('GitHub Copilot')
  const monthLabels = await page.locator('.rp-chart__axis span').allTextContents()
  expect(new Set(monthLabels).size).toBe(monthLabels.length)
  expect(errors).toEqual([])
  expect(apiCalls).toEqual([])
})

test('only an explicit wrap opens the recap, with a skip and replay path', async ({ page }) => {
  await mockNetwork(page)
  await page.addInitScript(() => localStorage.setItem('wrapped:theater', 'on'))
  await page.goto('./#/repo?year=2024')
  await page.getByRole('button', { name: 'Try the demo' }).click()
  const dialog = page.getByRole('dialog', { name: /Repo Wrapped recap/ })
  await expect(dialog.getByRole('button', { name: 'Play recap' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Skip to repo stats' }).click()
  const watch = page.getByRole('button', { name: 'Watch recap' })
  await expect(watch).toBeFocused()
  await watch.click()
  await dialog.getByRole('button', { name: 'Play recap' }).click()
  await expect(dialog.getByRole('button', { name: 'Pause' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await page.reload()
  await expect(watch).toBeVisible()
  await expect(dialog).toHaveCount(0)
  await page.getByRole('combobox', { name: 'Year' }).selectOption('2023')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('2023')
  await expect(dialog).toHaveCount(0)
  await page.goBack()
  await expect(page.getByRole('button', { name: 'Try the demo' })).toBeVisible()
  await page.goForward()
  await expect(watch).toBeVisible()
  await expect(dialog).toHaveCount(0)
})

test('browses six designs and downloads the selected design and size', async ({ page }) => {
  await mockNetwork(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('./#/repo/octocat/Hello-World?year=2024&demo=1')
  await page.getByRole('button', { name: 'Browse cards' }).click()
  const share = page.getByTestId('repo-share')
  const designs = share.getByRole('radiogroup', { name: 'Card design' }).getByRole('radio')
  await expect(designs).toHaveCount(6)
  await share.getByRole('button', { name: 'Turn the card to the next design' }).click()
  await expect(share.getByRole('img', { name: /^Ship Log card/ })).toBeVisible()
  const checkPng = async (filename: RegExp, width: number, height: number) => {
    const pending = page.waitForEvent('download')
    await share.getByRole('button', { name: 'Download PNG of the card' }).click()
    const download = await pending
    expect(download.suggestedFilename()).toMatch(filename)
    const png = PNG.sync.read(await readFile((await download.path())!))
    expect([png.width, png.height]).toEqual([width, height])
  }
  await checkPng(/ship-landscape\.png$/, 1200, 630)
  await share.getByRole('radio', { name: 'Ship Log' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(share.getByRole('radio', { name: 'Pulse' })).toBeChecked()
  await share.getByRole('radio', { name: 'Square' }).click()
  await expect(share.getByRole('img', { name: /^Pulse card/ })).toBeVisible()
  await checkPng(/pulse-square\.png$/, 1080, 1080)
  await page.setViewportSize({ width: 320, height: 780 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  expect((await new AxeBuilder({ page }).include('[data-testid=repo-share]').analyze()).violations).toEqual([])
})
