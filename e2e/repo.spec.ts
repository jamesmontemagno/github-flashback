import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { PNG } from 'pngjs'
import { mockNetwork } from './qa-mock.mjs'

test('a cold contributor endpoint recovers a yearly lower bound, then Refresh picks up finished statistics', async ({ page }) => {
  test.setTimeout(210_000)
  await mockNetwork(page)
  await page.clock.install({ time: new Date('2026-02-10T12:00:00Z') })
  let ready = false
  let metadataCalls = 0
  let apiCalls = 0
  const authors = ['zora', 'alex']
  await page.route('https://api.github.com/**', async (route) => {
    apiCalls++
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
      data = [...authors, 'cursoragent', 'helper[bot]'].map((login, i) => ({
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
  await page.getByRole('textbox', { name: 'Repository', exact: true }).fill('acme/widgets')
  const filter = page.getByRole('checkbox', { name: 'Hide bots/agents from contributors' })
  await filter.click()
  await expect(filter).toBeChecked()
  await page.getByRole('button', { name: 'Unwrap this repo' }).click()
  await expect(page.getByRole('heading', { name: 'Your repository is ready.' })).toBeVisible({ timeout: 90_000 })
  await page.getByRole('button', { name: 'Unwrap', exact: true }).click()
  const contributors = page.locator('.wr-tile').filter({ has: page.locator('.wr-tile__label', { hasText: /^Contributors$/ }) })
  const waitForContributors = async (count: string) => {
    await expect(contributors.locator('.rp-count .wr-sr-only')).toHaveText(count, { timeout: 90_000 })
    await page.clock.resume()
  }
  await waitForContributors('2+')
  await page.getByRole('button', { name: 'Skip to repo stats' }).click()
  await expect(contributors.locator('.wr-tile__top .wr-sr-only')).toContainText('Contributors: A lower bound:')
  await expect(page.locator('.rp-wall__name')).toHaveText(['alex', 'zora'])
  const callsBeforeToggle = apiCalls
  await filter.click()
  await expect(page.locator('.rp-wall__name')).toHaveText(['alex', 'cursoragent', 'zora'])
  await waitForContributors('3+')
  await filter.click()
  await waitForContributors('2+')
  expect(apiCalls).toBe(callsBeforeToggle)
  await page.locator('#section-share').scrollIntoViewIfNeeded()
  const cards = page.getByRole('radiogroup', { name: 'Card design' })
  await expect(cards.getByRole('radio', { name: 'Ship Log' })).toBeVisible()
  await expect(cards.getByRole('radio', { name: 'Pace' })).toHaveCount(0)
  await page.locator('#section-video').scrollIntoViewIfNeeded()
  const video = page.getByTestId('video-panel')
  await expect(video.getByRole('radio', { name: 'Contributor thanks' })).toBeVisible()
  await expect(page.locator('#section-video')).toContainText('2026 identified contributors (partial list)')

  ready = true
  await page.getByRole('button', { name: 'Refresh this report from GitHub' }).click()
  await waitForContributors('3')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(contributors.locator('.wr-tile__top .wr-sr-only')).toContainText('Contributors: Straight from GitHub')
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
  await page.locator('#section-video').scrollIntoViewIfNeeded()
  const panel = page.getByTestId('video-panel')
  await expect(panel.getByRole('button', { name: 'Next slide' })).toBeVisible()
  await expect(panel.getByRole('radio', { name: 'Repo recap' })).toHaveAttribute('aria-checked', 'true')
  await panel.getByRole('radio', { name: 'Contributor thanks' }).click()
  await expect(panel.getByTestId('video-canvas')).toHaveAccessibleName(/scene octocat\/Hello-World · 2024 Unwrapped/)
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

test('only an explicit unwrap offers the reveal, with a skip and replay path', async ({ page }, testInfo) => {
  await mockNetwork(page, 'ratelimit')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('./#/repo/acme/limited?year=2024')
  // The design keeps the demo as a recovery action, not a second submit button.
  await page.getByRole('button', { name: 'Try the demo' }).click()
  const ready = page.getByTestId('report-ready')
  await expect(ready.getByRole('heading', { name: 'Your repository is ready.' })).toBeFocused()
  await expect(ready).toContainText('octocat/Hello-World')
  await expect(page.getByTestId('video-theater')).toHaveCount(0)
  await expect(ready.locator('.wr-ready__note')).toBeInViewport({ ratio: 1 })
  await page.screenshot({ path: testInfo.outputPath('repo-ready-desktop.png'), animations: 'disabled' })
  await ready.getByRole('button', { name: 'Unwrap', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: /Repo Unwrapped recap/ })
  await expect(dialog.getByRole('button', { name: 'Play recap' })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Pause', exact: true })).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Skip to repo stats' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
  const watch = page.locator('#section-video').getByRole('button', { name: 'Play recap full screen' })
  await watch.click()
  await dialog.getByRole('button', { name: 'Play recap' }).click()
  await expect(dialog.getByRole('button', { name: 'Pause' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(watch).toBeFocused()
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

test('opens a human-only demo link and can restore the original report, cards and videos', async ({ page }) => {
  await mockNetwork(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const apiCalls: string[] = []
  page.on('request', (req) => { if (req.url().startsWith('https://api.github.com/')) apiCalls.push(req.url()) })
  await page.goto('./#/repo/octocat/Hello-World?year=2024&demo=1&hideBots=1')
  const filter = page.getByRole('checkbox', { name: 'Hide bots/agents from contributors', exact: true })
  await expect(filter).toBeChecked()
  const people = page.locator('#section-people')
  await expect(people.locator('.rp-wall__name')).toHaveCount(23)
  await expect(people.getByRole('link', { name: /GitHub Copilot|^hubot,/i })).toHaveCount(0)
  await expect(people.locator('.rp-welcome p')).toHaveText(/^≈12 people made a first commit/)
  await expect(page.locator('.rp-trait').filter({ hasText: 'First-time contributors' }).locator('.rp-trait__value')).toHaveText('12')
  await expect(page.locator('#section-copilot')).toContainText('Copilot in Hello-World')

  await page.locator('#section-share').scrollIntoViewIfNeeded()
  const share = page.getByTestId('repo-share')
  await share.getByRole('radio', { name: 'Crew' }).click()
  await expect(share.getByRole('img', { name: /Crew card.*≈23 contributors.*≈12 first-time contributors.*23 identified profiles/ })).toBeVisible()
  await expect(share.getByRole('textbox', { name: /Link to this repository/ })).toHaveValue(/hideBots=1$/)

  await page.locator('#section-video').scrollIntoViewIfNeeded()
  const video = page.getByTestId('video-panel')
  await video.getByRole('radio', { name: 'Contributor thanks' }).click()
  const credits = page.locator('#section-video details')
  await credits.locator('summary').click()
  await expect(credits.getByRole('listitem').first()).toHaveText('@octocat')
  await expect(credits.getByRole('listitem').first()).toHaveAttribute('value', '1')
  for (let i = 0; i < 3; i++) await video.getByRole('button', { name: 'Next slide' }).click()
  await expect(video.getByTestId('video-canvas')).toHaveAccessibleName(/scene ≈23 contributors in total/)

  await page.reload()
  await expect(filter).toBeChecked()
  await page.locator('#section-share').scrollIntoViewIfNeeded()
  await share.getByRole('radio', { name: 'Crew' }).click()
  await expect(share.getByRole('img', { name: /Crew card.*≈23 contributors/ })).toBeVisible()
  await filter.click()
  await expect(filter).not.toBeChecked()
  await expect(people.locator('.rp-wall__name').first()).toHaveText('GitHub Copilot')
  await expect(people.locator('.rp-wall__name')).toHaveCount(25)
  await expect(page).not.toHaveURL(/hideBots/)
  await page.locator('#section-share').scrollIntoViewIfNeeded()
  await expect(share.getByRole('img', { name: /Crew card.*≈25 contributors.*≈13 first-time contributors.*25 identified profiles/ })).toBeVisible()
  expect(apiCalls).toEqual([])
})

const highDensity = test.extend({ deviceScaleFactor: 2 })
highDensity('browses six designs and downloads the selected theme, design and size', async ({ page }) => {
  await mockNetwork(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('./#/repo/octocat/Hello-World?year=2024&demo=1')
  await page.locator('#section-share').scrollIntoViewIfNeeded()
  const share = page.getByTestId('repo-share')
  const designs = share.getByRole('radiogroup', { name: 'Card design' }).getByRole('radio')
  await expect(designs).toHaveCount(6)
  const theme = share.getByRole('combobox', { name: 'Color theme' })
  await expect(theme).toBeHidden()
  await share.getByRole('button', { name: 'Turn the card to the next design' }).click()
  await expect(share.getByRole('img', { name: /^Ship Log card/ })).toBeVisible()
  await share.getByRole('button', { name: 'Previous card design' }).click()
  await expect(share.getByRole('img', { name: /^Yearbook card/ })).toBeVisible()
  await share.getByRole('button', { name: 'Next card design' }).click()
  await expect(share.getByRole('img', { name: /^Ship Log card/ })).toBeVisible()
  await expect.poll(() => share.locator('canvas').evaluate((c: HTMLCanvasElement) =>
    c.width >= Math.floor(c.getBoundingClientRect().width * devicePixelRatio))).toBe(true)
  const checkPng = async (filename: RegExp, width: number, height: number) => {
    const pending = page.waitForEvent('download')
    await share.getByRole('button', { name: 'Download PNG of the card' }).click()
    const download = await pending
    expect(download.suggestedFilename()).toMatch(filename)
    const png = PNG.sync.read(await readFile((await download.path())!))
    expect([png.width, png.height]).toEqual([width, height])
    return png.data[0]!
  }
  expect(await checkPng(/ship-landscape\.png$/, 1200, 630)).toBeLessThan(80)
  await share.getByText('More options', { exact: true }).click()
  await expect(theme.getByRole('option')).toHaveText(['Dark', 'Light', 'Spectrum', 'Mona Purple', 'High contrast'])
  await expect(theme).toHaveValue('dark')
  await theme.focus()
  await page.keyboard.press('ArrowDown')
  await expect(theme).toHaveValue('light')
  const corner = () => share.locator('canvas').evaluate((c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(0, 0, 1, 1).data[0])
  await expect.poll(corner).toBeGreaterThan(200)
  expect(await checkPng(/ship-landscape-light\.png$/, 1200, 630)).toBeGreaterThan(200)
  await share.getByRole('radio', { name: 'Ship Log' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(share.getByRole('radio', { name: 'Pulse' })).toBeChecked()
  await share.getByRole('combobox', { name: 'Image size' }).selectOption('square')
  await expect(share.getByRole('img', { name: /^Pulse card/ })).toBeVisible()
  expect(await checkPng(/pulse-square-light\.png$/, 1080, 1080)).toBeGreaterThan(200)
  await page.setViewportSize({ width: 320, height: 780 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  expect((await new AxeBuilder({ page }).include('[data-testid=repo-share]').analyze()).violations).toEqual([])
})
