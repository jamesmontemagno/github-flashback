import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { PNG } from 'pngjs'
import { unzipSync } from 'fflate'
import { mockNetwork, showRepoChapter } from './qa-mock.mjs'

test('repository chapters share the sticky bar and keep every section on the page', async ({ page }, testInfo) => {
  await mockNetwork(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('./#/repo/octocat/Hello-World?year=2024&demo=1')
  const nav = page.getByRole('navigation', { name: 'Repository Flashback chapters' })
  const report = page.getByRole('region', { name: 'Your repository Flashback story' })
  const chapter = (label: string) => report.locator('.wr-story__chapter').and(report.getByRole('group', { name: label, exact: true }))
  const labels = ['Overview', 'Timeline', 'Contributors', 'Releases', 'Video', 'Share']
  await expect(nav.locator('.wr-chapter-progress__label')).toHaveText(labels)
  await expect(nav.getByRole('button', { name: 'Show Overview chapter' })).toHaveAttribute('aria-controls', 'repo-chapters-0')
  await expect(chapter('Overview')).toBeInViewport()
  await expect(report.locator('#section-numbers')).toBeVisible()
  await expect(report.locator('#section-stack')).toBeAttached()
  await expect(report.locator('#section-personality')).toBeAttached()
  await page.screenshot({ path: testInfo.outputPath('repo-chapters-desktop.png'), animations: 'disabled' })

  const sections = ['numbers', 'rhythm', 'people', 'releases', 'video', 'share']
  for (const [index, label] of labels.entries()) {
    await showRepoChapter(page, label)
    await expect(chapter(label)).toBeInViewport()
    await expect(chapter(label).locator(`#section-${sections[index]}`)).toBeVisible()
    await expect(nav.getByRole('button', { name: `Show ${label} chapter` })).toHaveAttribute('aria-current', 'step')
    await expect(nav.locator('[data-filled="true"]')).toHaveCount(index + 1)
  }
  await showRepoChapter(page, 'Timeline')
  await expect(report.locator('#section-speed')).toBeAttached()
  await expect(report.locator('#section-numbers')).toBeAttached()
  await showRepoChapter(page, 'Contributors')
  await expect(report.locator('#section-copilot')).toBeAttached()
  expect((await new AxeBuilder({ page }).include('.wr-story').analyze()).violations).toEqual([])
  await showRepoChapter(page, 'Releases')
  const releases = report.locator('#section-releases')
  const months = releases.getByRole('list', { name: 'Monthly release counts' })
  await expect(months.getByRole('listitem')).toHaveCount(12)
  await expect(months.getByText('May: 0 stable releases, 1 pre-release.')).toBeAttached()
  await expect(months.getByText('July: 0 stable releases, 0 pre-releases.')).toBeAttached()
  await expect(releases.getByRole('link', { name: /Hello, again/ })).toHaveAttribute('href', /\/releases\/tag\/v2\.0\.0$/)
  await showRepoChapter(page, 'Contributors')

  await page.setViewportSize({ width: 390, height: 844 })
  await showRepoChapter(page, 'Contributors')
  await page.screenshot({ path: testInfo.outputPath('repo-chapters-mobile.png'), animations: 'disabled' })
  await page.evaluate(() => window.scrollBy(0, 650))
  const contributors = nav.getByRole('button', { name: 'Show Contributors chapter' })
  await contributors.click()
  const gap = (label: string) => chapter(label).evaluate((el) => el.getBoundingClientRect().top - document.querySelector('.wr-chapter-progress')!.getBoundingClientRect().bottom)
  expect(Math.abs(await gap('Contributors'))).toBeLessThanOrEqual(1)
  await contributors.press('ArrowRight')
  await expect(nav.getByRole('button', { name: 'Show Releases chapter' })).toBeFocused()
  await expect(chapter('Releases')).toBeInViewport()
  expect(Math.abs(await gap('Releases'))).toBeLessThanOrEqual(1)
  await page.keyboard.press('End')
  await expect(nav.getByRole('button', { name: 'Show Share chapter' })).toBeFocused()
  await page.keyboard.press('Home')
  await expect(nav.getByRole('button', { name: 'Show Overview chapter' })).toBeFocused()
  await page.setViewportSize({ width: 320, height: 780 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await showRepoChapter(page, 'Releases')
  await page.getByRole('combobox', { name: 'Year' }).selectOption('2023')
  await expect(chapter('Overview')).toBeInViewport()
  await expect(nav.getByRole('button', { name: 'Show Overview chapter' })).toHaveAttribute('aria-current', 'step')
})

test('a jump to Share stays aligned when the earlier video studio finishes loading', async ({ page }) => {
  await mockNetwork(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  let releaseVideo!: () => void
  const videoReady = new Promise<void>((resolve) => { releaseVideo = resolve })
  await page.route('**/assets/RepoVideoPanel-*.js', async (route) => {
    await videoReady
    await route.continue()
  })
  try {
    await page.goto('./#/repo/octocat/Hello-World?year=2024&demo=1')
    await showRepoChapter(page, 'Share')
    await expect(page.getByTestId('repo-share')).toBeVisible()
    await expect(page.getByTestId('video-panel')).toHaveCount(0)
    releaseVideo()
    await expect(page.getByTestId('video-panel')).toBeAttached()
    await expect.poll(() => page.locator('#repo-chapters-5').evaluate((chapter) =>
      Math.abs(chapter.getBoundingClientRect().top - document.querySelector('.wr-chapter-progress')!.getBoundingClientRect().bottom)
    )).toBeLessThanOrEqual(1)
    await expect(page.getByRole('button', { name: 'Show Share chapter' })).toHaveAttribute('aria-current', 'step')
  } finally {
    releaseVideo()
  }
})

test('a cold contributor endpoint recovers a yearly lower bound, then Refresh picks up finished statistics', async ({ page }) => {
  test.setTimeout(210_000)
  await mockNetwork(page)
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
      data = ready ? [...authors, 'pat', 'helper[bot]'].map((login) => ({
        author: { login, type: login.endsWith('[bot]') ? 'Bot' : 'User', avatar_url: null },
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
  await expect(filter).toHaveCount(0)
  await page.getByRole('button', { name: 'Flash back on this repo' }).click()
  await expect(page.getByRole('heading', { name: 'Your Flashback is ready.' })).toBeVisible({ timeout: 90_000 })
  await page.getByRole('button', { name: 'Press play', exact: true }).click()
  const contributors = page.locator('.wr-tile').filter({ has: page.locator('.wr-tile__label', { hasText: /^Contributors$/ }) })
  const waitForContributors = async (count: string) => {
    await expect(contributors.locator('.rp-count .wr-sr-only')).toHaveText(count, { timeout: 90_000 })
    await page.clock.resume()
  }
  await waitForContributors('3+')
  await page.getByRole('button', { name: 'Skip to repo stats' }).click()
  await expect(contributors.locator('.wr-tile__top .wr-sr-only')).toContainText('Contributors: A lower bound:')
  await expect(page.getByRole('list', { name: 'Report warnings' })).toBeVisible()
  const methodology = page.locator('#repo-methodology')
  await methodology.locator('summary').click()
  await expect(methodology.getByText(/This report used \d+ of GitHub's API requests/)).toBeVisible()
  await showRepoChapter(page, 'Contributors')
  await expect(page.locator('.rp-wall__name')).toHaveCount(3)
  expect((await page.locator('.rp-wall__name').allTextContents()).sort()).toEqual(['alex', 'cursoragent', 'zora'])
  await expect(page.locator('.rp-wall__count')).toHaveCount(0)
  await showRepoChapter(page, 'Releases')
  await expect(page.getByText('No releases were published in 2026.')).toBeVisible()
  await expect(page.getByRole('figure', { name: 'Releases by month' })).toHaveCount(0)
  await showRepoChapter(page, 'Share')
  const cards = page.getByTestId('repo-share')
  const titles: string[] = []
  await expect(cards.getByRole('heading', { name: 'Shareable card: Yearbook' })).toBeVisible()
  const count = await cards.getByRole('button', { name: /^Card \d+ of \d+$/ }).count()
  expect(count).toBeGreaterThan(1)
  for (let i = 0; i < count; i++) {
    titles.push(await cards.getByRole('heading', { level: 3 }).innerText())
    await cards.getByRole('button', { name: 'Next card', exact: true }).click()
  }
  expect(titles).toContain('Shareable card: Ship Log')
  expect(titles).not.toContain('Shareable card: Pace')
  await showRepoChapter(page, 'Video')
  const video = page.getByTestId('video-panel')
  await expect(video.getByRole('radio', { name: 'Contributor thanks' })).toBeVisible()
  await expect(page.locator('#section-video')).toContainText('2026 identified contributors (partial list)')

  ready = true
  await page.getByRole('button', { name: 'Refresh this report from GitHub' }).click()
  await waitForContributors('3')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(contributors.locator('.wr-tile__top .wr-sr-only')).toContainText('Contributors: Straight from GitHub')
  await showRepoChapter(page, 'Contributors')
  await expect(page.locator('.rp-wall__count')).toHaveCount(3)
  await expect(page.locator('.rp-wall__link').first()).toHaveAccessibleName(/alex\s*, 10 commits/)
  await showRepoChapter(page, 'Video')
  await page.locator('#section-video details summary').click()
  const ranked = page.getByRole('list', { name: 'Contributors ranked by recorded commits' })
  await expect(ranked.getByRole('listitem').nth(1)).toHaveAttribute('value', '1')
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
  await showRepoChapter(page, 'Video')
  const panel = page.getByTestId('video-panel')
  await expect(panel.getByRole('button', { name: 'Next slide' })).toBeVisible()
  await expect(panel.getByRole('radio', { name: 'Repo recap' })).toHaveAttribute('aria-checked', 'true')
  for (let i = 0; i < 4; i++) await panel.getByRole('button', { name: 'Next slide' }).click()
  await expect(panel.getByTestId('video-canvas')).toHaveAccessibleName(/scene Star history.*2024 stars gained.*Stars since creation/)
  await panel.getByRole('radio', { name: 'Contributor thanks' }).click()
  await expect(panel.getByTestId('video-canvas')).toHaveAccessibleName(/scene octocat\/Hello-World · 2024 Flashback/)
  await panel.getByRole('button', { name: 'Next slide' }).click()
  await expect(panel.getByTestId('video-canvas')).toHaveAccessibleName(/scene Contributors · 1 of 2/)
  await panel.getByRole('button', { name: 'Next slide' }).click()
  await panel.getByRole('button', { name: 'Next slide' }).click()
  await expect(panel.getByTestId('video-canvas')).toHaveAccessibleName(/scene ≈25 contributors in total/)
  const credits = page.locator('#section-video details')
  await credits.locator('summary').click()
  const names = credits.getByRole('list', { name: 'Contributors in random order' })
  await expect(names.getByRole('listitem')).toHaveCount(25)
  const order = (await names.getByRole('listitem').allTextContents()).map((name) => name.replace(/^@/, ''))
  await expect(names.locator('li[value]')).toHaveCount(0)
  await expect(names.getByRole('listitem').first()).toHaveCSS('list-style-type', 'disc')
  await expect(credits).not.toContainText('[bot]')
  for (const [label, aspect] of [['1:1', 'square'], ['16:9', 'landscape'], ['9:16', 'vertical']]) {
    await panel.getByRole('radio', { name: label!, exact: true }).click()
    await expect(panel.locator('.vp-stage')).toHaveAttribute('data-aspect', aspect!)
  }
  await page.setViewportSize({ width: 320, height: 780 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  const accessibility = await new AxeBuilder({ page }).include('#section-video').analyze()
  expect(accessibility.violations).toEqual([])
  await showRepoChapter(page, 'Contributors')
  expect((await new AxeBuilder({ page }).include('#section-copilot').include('#section-people').analyze()).violations).toEqual([])
  await expect(page.locator('#section-copilot')).toContainText('Copilot in Hello-World.')
  await expect(page.locator('.rp-wall__name')).toHaveText(order)
  await expect(page.locator('.rp-wall__link').first()).not.toHaveAccessibleName(/commits?/)
  await showRepoChapter(page, 'Timeline')
  const monthLabels = await page.locator('.rp-chart__axis span').allTextContents()
  expect(new Set(monthLabels).size).toBe(monthLabels.length)
  expect(errors).toEqual([])
  expect(apiCalls).toEqual([])
})

test('only an explicit flashback offers the reveal, with a skip and replay path', async ({ page }, testInfo) => {
  await mockNetwork(page, 'ratelimit')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('./#/repo/acme/limited?year=2024')
  // The design keeps the demo as a recovery action, not a second submit button.
  await page.getByRole('button', { name: 'Try the demo' }).click()
  const ready = page.getByTestId('report-ready')
  await expect(ready.getByRole('heading', { name: 'Your Flashback is ready.' })).toBeFocused()
  await expect(ready).toContainText('octocat/Hello-World')
  await expect(page.getByTestId('video-theater')).toHaveCount(0)
  await expect(ready.getByRole('button', { name: 'Press play', exact: true })).toBeInViewport({ ratio: 1 })
  await expect(ready.getByRole('button', { name: 'View stats instead' })).toBeInViewport({ ratio: 1 })
  await page.screenshot({ path: testInfo.outputPath('repo-ready-desktop.png'), animations: 'disabled' })
  await ready.getByRole('button', { name: 'Press play', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: /Repo Flashback recap/ })
  await expect(dialog.getByRole('button', { name: 'Play recap' })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Pause', exact: true })).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Skip to repo stats' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
  await showRepoChapter(page, 'Video')
  const watch = page.locator('#section-video').getByRole('button', { name: 'Play recap full screen' })
  await watch.click()
  await dialog.getByRole('button', { name: 'Play recap' }).click()
  await expect(dialog.getByRole('button', { name: 'Pause' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(watch).toBeFocused()
  await page.reload()
  await showRepoChapter(page, 'Video')
  await expect(watch).toBeVisible()
  await expect(dialog).toHaveCount(0)
  await page.getByRole('combobox', { name: 'Year' }).selectOption('2023')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('2023')
  await expect(dialog).toHaveCount(0)
  await page.goBack()
  await expect(page.getByRole('button', { name: 'Try the demo' })).toBeVisible()
  await page.goForward()
  await showRepoChapter(page, 'Video')
  await expect(watch).toBeVisible()
  await expect(dialog).toHaveCount(0)
})

test('old bot-filter links show the standard report, cards, and video credits', async ({ page }) => {
  await mockNetwork(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const apiCalls: string[] = []
  page.on('request', (req) => { if (req.url().startsWith('https://api.github.com/')) apiCalls.push(req.url()) })
  await page.goto('./#/repo/octocat/Hello-World?year=2024&demo=1&hideBots=1')
  const filter = page.getByRole('checkbox', { name: 'Hide bots/agents from contributors', exact: true })
  await expect(page.locator('.rp-trait').filter({ hasText: 'First-time contributors' }).locator('.rp-trait__value')).toHaveText('13')
  await expect(filter).toHaveCount(0)
  await showRepoChapter(page, 'Contributors')
  const people = page.locator('#section-people')
  await expect(people.locator('.rp-wall__name')).toHaveCount(25)
  await expect(people.locator('.rp-wall__name').filter({ hasText: 'GitHub Copilot' })).toHaveCount(1)
  await expect(people.locator('.rp-wall__name').filter({ hasText: /^hubot$/ })).toHaveCount(1)
  await expect(people.locator('.rp-welcome p')).toHaveText(/^≈13 people made a first commit/)
  await expect(page.locator('#section-copilot')).toContainText('Copilot in Hello-World')

  await showRepoChapter(page, 'Share')
  const share = page.getByTestId('repo-share')
  await share.getByRole('button', { name: 'Card 4 of 7', exact: true }).click()
  await expect(share.getByRole('img', { name: /Crew card.*≈25 contributors.*≈13 first-time contributors.*25 identified profiles/ })).toBeVisible()
  await expect(share.getByRole('link', { name: 'Share on LinkedIn (opens in a new tab)' })).toHaveAttribute('href', /year%3D2024$/)

  await showRepoChapter(page, 'Video')
  const video = page.getByTestId('video-panel')
  await video.getByRole('radio', { name: 'Contributor thanks' }).click()
  const credits = page.locator('#section-video details')
  await credits.locator('summary').click()
  await expect(credits.getByRole('listitem').filter({ hasText: 'GitHub Copilot' })).toHaveCount(1)
  await expect(credits.locator('li[value]')).toHaveCount(0)
  for (let i = 0; i < 3; i++) await video.getByRole('button', { name: 'Next slide' }).click()
  await expect(video.getByTestId('video-canvas')).toHaveAccessibleName(/scene ≈25 contributors in total/)

  await page.reload()
  await showRepoChapter(page, 'Share')
  await expect(filter).toHaveCount(0)
  await share.getByRole('button', { name: 'Card 4 of 7', exact: true }).click()
  await expect(share.getByRole('img', { name: /Crew card.*≈25 contributors.*≈13 first-time contributors.*25 identified profiles/ })).toBeVisible()
  expect(apiCalls).toEqual([])
})

const highDensity = test.extend({ deviceScaleFactor: 2 })
highDensity('browses seven designs and downloads the selected theme, design, and size', async ({ page }, testInfo) => {
  await mockNetwork(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('./#/repo/octocat/Hello-World?year=2024&demo=1')
  await showRepoChapter(page, 'Share')
  const share = page.getByTestId('repo-share')
  const designs = share.getByRole('button', { name: /^Card \d+ of \d+$/ })
  const themes = share.getByRole('group', { name: 'Theme', exact: true })
  const sizes = share.getByRole('group', { name: 'Size', exact: true })
  await expect(designs).toHaveCount(7)
  await expect(themes).toBeVisible()
  await expect(sizes).toBeVisible()
  await expect(share.locator('.cg-actions button')).toHaveText(['Download PNG', 'Copy image', 'Download all'])
  await expect(share.locator('.sp-hint, .sp-privacy, .sp-linkrow')).toHaveCount(0)
  await expect(share.getByText('More options', { exact: true })).toHaveCount(0)
  await expect(share.getByRole('group', { name: 'Shareable repository cards', exact: true }).first()).toHaveAttribute('aria-roledescription', 'carousel')
  await expect(share.locator('.rp-card-turn')).toHaveCount(0)
  await share.getByRole('button', { name: 'Next card', exact: true }).click()
  await expect(share.getByRole('img', { name: /^Ship Log card/ })).toBeVisible()
  await share.getByRole('button', { name: 'Previous card', exact: true }).click()
  await expect(share.getByRole('img', { name: /^Yearbook card/ })).toBeVisible()
  await share.getByRole('button', { name: 'Previous card', exact: true }).click()
  await expect(share.getByRole('heading', { name: 'Shareable card: Star History' })).toBeVisible()
  await share.getByRole('button', { name: 'Next card', exact: true }).click()
  await expect(share.getByRole('heading', { name: 'Shareable card: Yearbook' })).toBeVisible()
  await share.getByRole('button', { name: 'Next card', exact: true }).click()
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
  await expect(themes.getByRole('radio')).toHaveCount(6)
  const sunset = themes.getByRole('radio', { name: 'Sunset', exact: true })
  await expect(sunset).toBeChecked()
  expect(await checkPng(/ship-landscape-sunset\.png$/, 1200, 630)).toBeLessThan(80)
  await sunset.press('ArrowRight')
  const dark = themes.getByRole('radio', { name: 'Dark', exact: true })
  await expect(dark).toBeChecked()
  expect(await checkPng(/ship-landscape\.png$/, 1200, 630)).toBeLessThan(80)
  await dark.press('ArrowRight')
  await expect(themes.getByRole('radio', { name: 'Light', exact: true })).toBeChecked()
  const corner = () => share.locator('canvas').evaluate((c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(0, 0, 1, 1).data[0])
  await expect.poll(corner).toBeGreaterThan(200)
  expect(await checkPng(/ship-landscape-light\.png$/, 1200, 630)).toBeGreaterThan(200)
  await themes.getByRole('radio', { name: 'High contrast', exact: true }).check()
  await expect.poll(corner).toBe(0)
  expect(await checkPng(/ship-landscape-high-contrast\.png$/, 1200, 630)).toBe(0)
  await themes.getByRole('radio', { name: 'VHS', exact: true }).check()
  expect(await checkPng(/ship-landscape-vhs\.png$/, 1200, 630)).toBeLessThan(80)
  await themes.getByRole('radio', { name: 'Polaroid', exact: true }).check()
  expect(await checkPng(/ship-landscape-polaroid\.png$/, 1200, 630)).toBeGreaterThan(200)
  await themes.getByRole('radio', { name: 'Light', exact: true }).check()
  await share.getByRole('button', { name: 'Next card', exact: true }).focus()
  await page.keyboard.press('Enter')
  await expect(share.getByRole('heading', { name: 'Shareable card: Pulse' })).toBeVisible()
  for (const [label, size, height] of [['Square', 'square', 1080], ['Portrait', 'portrait', 1350]] as const) {
    await sizes.getByRole('radio', { name: label }).check()
    await expect(share.getByRole('img', { name: /^Pulse card/ })).toBeVisible()
    await expect(share.locator('.sp-meta')).toHaveText(`1080×${height} PNG`)
    const previewRatio = await share.locator('canvas').evaluate((c: HTMLCanvasElement) => c.width / c.height)
    expect(previewRatio).toBeCloseTo(1080 / height, 2)
    expect(await checkPng(new RegExp(`pulse-${size}-light\\.png$`), 1080, height)).toBeGreaterThan(200)
    const pendingZip = page.waitForEvent('download')
    await share.getByRole('button', { name: 'Download all', exact: true }).click()
    const archive = await pendingZip
    expect(archive.suggestedFilename()).toBe(`github-flashback-repo-2024-octocat-hello-world-all-${size}-light.zip`)
    const files = unzipSync(await readFile((await archive.path())!))
    expect(Object.keys(files).sort()).toEqual(['crew', 'pace', 'pulse', 'ship', 'stack', 'stars', 'yearbook'].map((design) =>
      `github-flashback-repo-2024-octocat-hello-world-${design}-${size}-light.png`))
    for (const [name, bytes] of Object.entries(files)) {
      const png = PNG.sync.read(Buffer.from(bytes))
      expect([png.width, png.height]).toEqual([1080, height])
      expect(png.data[0]).toBeGreaterThan(200)
      if (size === 'portrait') await testInfo.attach(name, { body: Buffer.from(bytes), contentType: 'image/png' })
    }
  }
  await expect(share.getByRole('heading', { name: 'Shareable card: Pulse' })).toBeVisible()
  await expect(share.getByTestId('repo-share-status')).toHaveText('ZIP download started.')
  await page.setViewportSize({ width: 320, height: 780 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  expect((await new AxeBuilder({ page }).include('[data-testid=repo-share]').analyze()).violations).toEqual([])
})
