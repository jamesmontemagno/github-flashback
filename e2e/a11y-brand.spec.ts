import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { mockBusyCommits, mockNetwork, showChapter, showRepoChapter, waitForMockedReport } from './qa-mock.mjs'

// Every primary Flashback surface stays free of WCAG 2.2 AA violations.
const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

const pages: Array<[name: string, path: string]> = [
  ['landing', './'],
  ['about', './#/about'],
  ['snapshot link unavailable', './#/share/octocat?year=2025'],
  ['demo dashboard', './#/demo'],
  ['head-to-head scoreboard', './#/compare/octocat/hubot?year=2024&demo=1'],
  ['repository report', './#/repo?year=2025&demo=1'],
  ['repo start', './#/repo'],
  ['compare start', './#/compare'],
  ['AI usage start', './#/copilot'],
  ['AI usage report', './#/copilot/report?year=2025&demo=1'],
]

test.describe('brand accessibility', () => {
  test.use({ reducedMotion: 'reduce' })

  for (const [name, path] of pages) {
    test(`${name} has no axe violations`, async ({ page }) => {
      await mockNetwork(page, 'ok')
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
      // Let reveals finish so axe measures resting colours, not a half-faded frame.
      await page.evaluate(() =>
        Promise.all(
          document
            .getAnimations()
            .filter((a) => Number.isFinite(Number(a.effect?.getComputedTiming().endTime)))
            .map((a) => a.finished.catch(() => null)),
        ),
      )
      const { violations } = await new AxeBuilder({ page }).withTags(tags).analyze()
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
    })
  }

  test('profile stars show originals and collaborations at desktop and phone widths', async ({ page }) => {
    await mockNetwork(page)
    await page.goto('./#/demo?variant=heavy&year=2026')
    const summary = page.locator('#section-numbers')
    await expect(summary).toContainText('Stars on own repos')
    await expect(summary).toContainText('12,490 on collaborations')
    for (const width of [1280, 768, 320]) {
      await page.setViewportSize({ width, height: 850 })
      await summary.scrollIntoViewIfNeeded()
      expect(await summary.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      const { violations } = await new AxeBuilder({ page }).include('#section-numbers').withTags(tags).analyze()
      expect(violations.map((v) => v.id)).toEqual([])
    }
  })

  test('comparison loading fits and remains accessible with long usernames', async ({ page }) => {
    await mockNetwork(page)
    await page.route('https://api.github.com/rate_limit', () => {})
    await page.route('https://github.com/*.png*', (route) => route.abort())
    await page.goto('./#/compare/abcdefghijklmnopqrstuvwxyabcdefghijklmn/hubot?year=2024')
    const loading = page.locator('.wr-cmp-hero--load')
    await expect(loading.getByRole('list', { name: 'Loading progress' })).toBeVisible()
    await expect(loading.locator('.wr-cmp-load__avatar').first()).toHaveCSS('animation-name', 'none')
    for (const width of [1280, 390, 320]) {
      await page.setViewportSize({ width, height: 900 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
      const { violations } = await new AxeBuilder({ page }).withTags(tags).analyze()
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
    }
  })

  test('repository activity explains lower bounds at desktop and phone widths', async ({ page }) => {
    await mockNetwork(page)
    await page.goto('./#/demo?variant=heavy&year=2026')
    await showChapter(page, 'Work')
    const work = page.locator('#section-work')
    await expect(work).toContainText('Observed activity only')
    await expect(work.locator('.wr-repo__act').first()).toContainText('+')
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 })
      await work.scrollIntoViewIfNeeded()
      expect(await work.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
      const { violations } = await new AxeBuilder({ page }).include('#section-work').withTags(tags).analyze()
      expect(violations.map((violation) => violation.id)).toEqual([])
    }
  })

  test('Flashback Stats shows accessible totals without motion on a public broker build', async ({ page }) => {
    test.skip(!process.env.VITE_AUTH_BROKER_URL, 'Requires a build with VITE_AUTH_BROKER_URL')
    await mockNetwork(page)
    await page.goto('./')
    const stats = page.getByRole('region', { name: 'Flashback Stats' })
    await expect(stats.locator('dd')).toHaveText(['1,234', '20', '0'])
    await expect(stats.locator('.wr-count__live')).toHaveCount(0)
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: 900 })
      expect(await stats.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      const { violations } = await new AxeBuilder({ page }).include('.wr-activity').withTags(tags).analyze()
      expect(violations.map((v) => v.id)).toEqual([])
    }
  })

  test('featured card submissions are accessible on desktop and mobile', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.goto('./')
    const featured = page.getByRole('region', { name: 'Featured Flashbacks', exact: true })
    const submit = featured.getByRole('link', { name: 'Submit yours' })
    await expect(submit).toHaveAttribute('href', 'https://github.com/jamesmontemagno/github-flashback/issues/new?template=featured-card.yml')
    await expect(featured).toContainText('Download PNG')
    await expect(featured).toContainText('Submissions are public.')
    for (const width of [1280, 320]) {
      await page.setViewportSize({ width, height: 850 })
      await submit.scrollIntoViewIfNeeded()
      const { violations } = await new AxeBuilder({ page }).include('.wr-featured__submit').withTags(tags).analyze()
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
    }
  })

  test('featured submissions and Octocat samples use lightweight, correctly sized WebPs', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.goto('./')
    const cards = page.locator('.wr-featured__set:not([aria-hidden]) .wr-featured__card')
    await expect(cards.filter({ hasText: '@octocat' }).first()).toBeAttached()
    await expect(cards.filter({ hasText: '@rajbos' }).first()).toBeAttached()
    const images = await cards.locator('img').evaluateAll(async (nodes) => Promise.all(nodes.map(async (node) => {
      const image = node as HTMLImageElement
      const response = await fetch(image.src)
      if (!response.ok) throw new Error(`Featured image failed: ${response.status} ${image.src}`)
      const blob = await response.blob()
      const bitmap = await createImageBitmap(blob)
      const result = {
        src: image.src, type: blob.type, bytes: blob.size,
        width: bitmap.width, height: bitmap.height,
        declaredWidth: Number(image.getAttribute('width')), declaredHeight: Number(image.getAttribute('height')),
        loading: image.loading, decoding: image.decoding,
      }
      bitmap.close()
      return result
    })))
    for (const image of images) {
      expect(image.type, image.src).toBe('image/webp')
      expect(image.bytes, image.src).toBeLessThanOrEqual(80 * 1024)
      expect(image.height, image.src).toBeLessThanOrEqual(480)
      expect(image.width, image.src).toBe(image.declaredWidth)
      expect(image.height, image.src).toBe(image.declaredHeight)
      expect(image.loading).toBe('lazy')
      expect(image.decoding).toBe('async')
    }
  })

  test('a Featured Flashback opens in an accessible lightbox and returns focus on Escape', async ({ page }) => {
    await mockNetwork(page, 'ok')
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 850 })
      await page.goto('./')
      const card = page.locator('[data-testid="featured-wraps"] .wr-featured__set:not([aria-hidden]) .wr-featured__card').first()
      await card.scrollIntoViewIfNeeded()
      await card.click()
      const lightbox = page.getByRole('dialog')
      await expect(lightbox.locator('img')).toBeVisible()
      await lightbox.getByRole('button', { name: 'Next Flashback' }).click()
      await expect(lightbox.locator('.wr-lightbox__count')).toHaveText(/^2 of \d+$/)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
      const { violations } = await new AxeBuilder({ page }).include('.wr-lightbox').withTags(tags).analyze()
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
      await page.keyboard.press('Escape')
      await expect(lightbox).toHaveCount(0)
      await expect(card).toBeFocused()
    }
  })

  test('every report type block selection has no axe violations', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.goto('./')
    const kinds = page.getByRole('radiogroup', { name: '1. Choose a Flashback' })
    for (const kind of ['Developer profile', 'Head to head', 'Repository', 'AI usage']) {
      await kinds.getByRole('radio', { name: kind }).click()
      await expect(kinds.getByRole('radio', { name: kind })).toHaveAttribute('aria-checked', 'true')
      const { violations } = await new AxeBuilder({ page }).withTags(tags).analyze()
      expect(violations.map((v) => `${kind} ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
    }
  })

  test('other Flashbacks link to the selected home-page report on desktop and phone', async ({ page }) => {
    await mockNetwork(page, 'ok')
    const reports = [
      { path: './#/demo?year=2025', current: 'Developer profile' },
      { path: './#/compare/octocat/hubot?year=2025&demo=1', current: 'Head to head' },
      { path: './#/repo?year=2025&demo=1', current: 'Repository' },
      { path: './#/copilot/report?year=2025&demo=1', current: 'AI usage' },
    ]
    const kinds = ['Developer profile', 'Head to head', 'Repository', 'AI usage']
    for (const width of [1280, 320]) {
      await page.setViewportSize({ width, height: 850 })
      for (const report of reports) {
        await page.goto(report.path)
        const more = page.getByRole('region', { name: 'Explore another Flashback' })
        await expect(more.getByRole('link')).toHaveCount(3)
        await expect(more.getByRole('link', { name: report.current })).toHaveCount(0)
        await more.scrollIntoViewIfNeeded()
        expect(await more.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
        const { violations } = await new AxeBuilder({ page }).include('.fb-more').withTags(tags).analyze()
        expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
        for (const kind of kinds.filter((item) => item !== report.current)) {
          await more.getByRole('link', { name: new RegExp(`^${kind}`) }).click()
          await expect(page.getByRole('radio', { name: kind })).toHaveAttribute('aria-checked', 'true')
          await expect(page.getByLabel('Year', { exact: true }).first()).toHaveValue('2025')
          await page.goBack()
          await expect(more.getByRole('link')).toHaveCount(3)
        }
      }
    }
  })

  test('profile and comparison reports can try another year', async ({ page }) => {
    await mockNetwork(page, 'ok')
    for (const [path, expected] of [
      ['./#/demo?variant=light&year=2025', '#/demo?variant=light&year=2024'],
      ['./#/compare/octocat/hubot?year=2025&demo=1', '#/compare/octocat/hubot?year=2024&demo=1'],
    ]) {
      await page.goto(path)
      await page.getByLabel('Try another year').selectOption('2024')
      await expect.poll(() => new URL(page.url()).hash).toBe(expected)
      await expect(page.getByLabel('Try another year')).toHaveValue('2024')
    }
  })

  test('a phone can open the illustrated samples and read monthly counts without motion', async ({ page }) => {
    await mockNetwork(page)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('./')
    await page.getByRole('radio', { name: 'Head to head' }).click()
    await page.getByRole('link', { name: 'View sample' }).click()
    await expect(page.getByRole('group', { name: /^Score:/ })).toBeVisible()
    for (const [kind, measure] of [['Developer profile', 'contributions'], ['Repository', 'commits'], ['AI usage', 'prompts']]) {
      await page.goto('./')
      await page.getByRole('radio', { name: kind }).click()
      const years = page.getByRole('combobox', { name: 'Year', exact: true })
      const [year] = await years.selectOption({ index: 1 })
      await page.getByRole('link', { name: 'View sample' }).click()
      await expect(page.getByRole('heading', { level: 1 })).toContainText(`${year} Flashback`)
      const levels = page.getByRole('radiogroup', { name: `Monthly ${measure}` })
      const january = levels.getByRole('radio', { name: /^January:/ })
      await january.click()
      await expect(january).toBeChecked()
      await january.press('ArrowRight')
      await expect(levels.getByRole('radio', { name: /^February:/ })).toBeChecked()
      await expect(page.locator('.fb-mix__reading')).toContainText('February')
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
      const { violations } = await new AxeBuilder({ page }).include('.fb-mix').include('.wr-chapter-progress').withTags(tags).analyze()
      expect(violations.map((v) => `${kind}: ${v.id}`)).toEqual([])
    }
  })

  test('error and loading screens with the tape touches have no axe violations', async ({ page }) => {
    await page.route('https://github.com/*.png*', (route) => route.abort())
    for (const mode of ['notfound', 'ratelimit', 'offline'] as const) {
      await page.unrouteAll({ behavior: 'ignoreErrors' })
      await page.route('https://github.com/*.png*', (route) => route.abort())
      await mockNetwork(page, mode)
      await page.goto(`./#/u/${mode === 'notfound' ? 'nobody-here' : 'monalisa'}?year=2025`)
      await expect(page.locator('.fb-osd')).toBeVisible({ timeout: 30_000 })
      const { violations } = await new AxeBuilder({ page }).withTags(tags).analyze()
      expect(violations.map((v) => `${mode} ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
    }
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await mockNetwork(page)
    // Let the first commit page through, then hold the next search while axe reads the live status.
    await page.route('https://api.github.com/search/**', (route) => {
      if (new URL(route.request().url()).searchParams.get('q')?.includes('author-date:2024-01-01')) return route.fallback()
    })
    await page.route('https://github.com/*.png*', (route) => route.abort())
    await page.evaluate(() => localStorage.setItem('wrapped:speed', 'exact'))
    await page.goto('./#/u/monalisa?year=2024')
    await expect(page.getByTestId('rewind-counter')).toBeVisible()
    await expect(page.getByRole('status').filter({ hasText: /distinct commits? found so far/ })).toBeVisible()
    const { violations } = await new AxeBuilder({ page }).withTags(tags).analyze()
    expect(violations.map((v) => `loading ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
  })

  test('a busy profile offers to skip the exact commit count, accessibly, and finishes with an estimate', async ({ page }) => {
    await page.clock.install()
    await mockNetwork(page)
    await mockBusyCommits(page)
    await page.route('https://github.com/*.png*', (route) => route.abort())
    await page.goto('./')
    const fast = page.getByRole('radio', { name: 'Fast', exact: true })
    await expect(fast).toBeChecked()
    page.once('dialog', (dialog) => dialog.dismiss())
    await fast.press('ArrowRight')
    await expect(fast).toBeFocused()
    await expect(fast).toBeChecked()
    page.once('dialog', (dialog) => dialog.accept())
    await fast.press('ArrowRight')
    await expect(page.getByRole('radio', { name: 'Exact', exact: true })).toBeChecked()
    await page.goto('./#/u/monalisa?year=2025')
    const prompt = page.locator('.wr-count-offer')
    await expect.poll(async () => {
      await page.clock.runFor(7_000)
      return prompt.count()
    }, { timeout: 30_000, intervals: [100] }).toBeGreaterThan(0)
    await expect(prompt).toContainText('This profile has a lot of commits')
    await expect(page.locator('.wr-progress__meta')).toContainText('left')
    const { violations } = await new AxeBuilder({ page }).withTags(tags).analyze()
    expect(violations.map((v) => `skip prompt ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])

    await prompt.getByRole('button', { name: 'Skip the exact count' }).click()
    await expect(prompt.getByRole('button')).toBeDisabled()
    await expect(prompt.getByRole('button')).toBeFocused()
    await expect(prompt.getByRole('status')).toHaveText('Wrapping up with an estimate…')
    await waitForMockedReport(page)
    await expect(page.locator('#section-numbers')).toContainText('≈')
  })

  test('video audio preparation is accessible in both players with reduced motion', async ({ page }) => {
    await mockNetwork(page)
    await page.addInitScript(() => {
      OfflineAudioContext.prototype.startRendering = () => new Promise(() => {})
    })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('./#/repo/octocat/Hello-World?year=2024&demo=1')
    await showRepoChapter(page, 'Video')
    const panel = page.getByTestId('video-panel')
    await panel.getByRole('tab', { name: 'Video', exact: true }).click()
    await panel.getByRole('button', { name: 'Play video', exact: true }).click()
    const studioStatus = panel.getByRole('status').filter({ hasText: 'Preparing audio…' })
    await expect(studioStatus).toBeVisible()
    await expect(studioStatus.locator('[aria-hidden="true"]')).toHaveCSS('animation-name', 'none')
    expect((await new AxeBuilder({ page }).include('#vp-mode-panel').withTags(tags).analyze()).violations).toEqual([])
    await panel.getByRole('button', { name: 'Pause', exact: true }).click()
    await expect(studioStatus).toBeHidden()

    await page.locator('#section-video').getByRole('button', { name: 'Play recap full screen' }).click()
    const theater = page.getByTestId('video-theater')
    await theater.getByRole('button', { name: 'Play recap', exact: true }).click()
    const theaterStatus = theater.getByRole('status').filter({ hasText: 'Preparing audio…' })
    await expect(theaterStatus).toBeVisible()
    await expect(theaterStatus.locator('[aria-hidden="true"]')).toHaveCSS('animation-name', 'none')
    expect((await new AxeBuilder({ page }).include('[data-testid="video-theater"]').withTags(tags).analyze()).violations).toEqual([])
    await theater.getByRole('button', { name: 'Pause', exact: true }).click()
    await expect(theaterStatus).toBeHidden()
  })

  test('every AI usage report chapter has no axe violations', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.goto('./#/copilot/report?year=2025&demo=1')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your Copilot usage, 2025 Flashback')
    for (const chapter of ['Overview', 'Rhythm', 'Models', 'Teamwork', 'Persona']) {
      await showChapter(page, chapter, 'AI usage Flashback chapters')
      const section = page.getByRole('group', { name: chapter, exact: true })
      await expect(section).toBeInViewport()
      const { violations } = await new AxeBuilder({ page }).include(`#${await section.getAttribute('id')}`).withTags(tags).analyze()
      expect(violations.map((v) => `${chapter} ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
    }
    await expect(page.getByRole('heading', { name: 'Flash back on more' })).toBeVisible()
    const { violations } = await new AxeBuilder({ page }).include('.rp-more').withTags(tags).analyze()
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
  })

  test('AI import tracks support Escape and preserve the file and paste controls', async ({ page }) => {
    await mockNetwork(page)
    await page.goto('./harness/signed-in.html')
    const optional = page.getByTestId('landing-copilot')
    const summary = optional.locator('summary')
    await summary.press('Space')
    await expect(summary).toBeFocused()
    await expect(summary).toHaveCSS('outline-style', 'solid')
    const drop = optional.getByTestId('landing-copilot-drop')
    await expect(drop).toBeVisible()
    expect((await new AxeBuilder({ page }).include('.wr-copbar').withTags(tags).analyze()).violations).toEqual([])
    await drop.press('Escape')
    await expect(summary).toBeFocused()
    await expect(drop).toBeHidden()

    await page.getByRole('radio', { name: 'AI usage', exact: true }).click()
    await page.setViewportSize({ width: 320, height: 780 })
    const intake = page.locator('.wr-cli-intake')
    await intake.locator('summary').filter({ hasText: 'Export your usage' }).press('Enter')
    const paste = intake.locator('summary').filter({ hasText: 'Paste an export instead' })
    await paste.press('Space')
    const field = intake.getByRole('textbox', { name: 'JSON or JSONL export' })
    await field.fill('draft')
    await expect(intake.getByRole('combobox', { name: 'Export method' })).toBeVisible()
    expect(await intake.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    expect((await new AxeBuilder({ page }).include('.wr-cli-intake').withTags(tags).analyze()).violations).toEqual([])
    await field.press('Escape')
    await expect(paste).toBeFocused()
    await paste.press('Enter')
    await expect(field).toHaveValue('draft')
  })

  test('report tables keep the toggle in reach and return focus on Escape', async ({ page }) => {
    await mockNetwork(page)
    await page.setViewportSize({ width: 320, height: 780 })
    await page.goto('./#/demo')
    await showChapter(page, 'Activity')
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
    const years = page.locator('#section-years')
    const summary = years.locator('summary')
    await summary.press('Enter')
    await expect(summary).toBeInViewport({ ratio: 1 })
    const table = years.getByRole('region', { name: 'Contributions per year, newest first' })
    await expect(table.getByRole('table')).toBeVisible()
    await table.press('Escape')
    await expect(table).toBeHidden()
    await expect(summary).toBeFocused()

    await page.goto('./#/copilot/report?year=2025&demo=1')
    await showChapter(page, 'Rhythm', 'AI usage Flashback chapters')
    const rhythm = page.locator('#section-ai-rhythm')
    await rhythm.locator('summary').filter({ hasText: 'Your busiest days' }).press('Space')
    await rhythm.locator('summary').filter({ hasText: 'View as a table' }).press('Enter')
    await expect(rhythm.getByRole('table')).toBeVisible()
    await expect(rhythm.getByRole('listitem')).toHaveCount(5)
    expect((await new AxeBuilder({ page }).include('#section-ai-rhythm details').withTags(tags).analyze()).violations).toEqual([])
  })

  test('profile badge themes and shimmer controls are accessible on a phone', async ({ page }) => {
    await mockNetwork(page)
    await page.setViewportSize({ width: 320, height: 780 })
    await page.goto('./#/demo')
    await showChapter(page, 'Share')
    const badge = page.locator('#section-badge')
    const theme = badge.getByRole('group', { name: 'Theme' })
    await theme.getByRole('radio', { name: 'Classic' }).press('ArrowRight')
    await expect(theme.getByRole('radio', { name: 'Sunset' })).toBeChecked()
    await badge.getByRole('checkbox', { name: 'Shimmer' }).check()
    await expect(badge.getByText(/Reduced motion is on/)).toBeVisible()
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
    expect(await badge.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    const { violations } = await new AxeBuilder({ page }).include('#section-badge').withTags(tags).analyze()
    expect(violations.map((v) => v.id)).toEqual([])
  })

  test('FAQ tracks keep focus on the question and fit long answers on a phone', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.setViewportSize({ width: 320, height: 780 })
    await page.goto('./')
    const faq = page.getByRole('region', { name: 'Frequently asked questions' })
    const privacy = faq.locator('#wrapped-data-details')
    const question = privacy.locator('summary')
    await question.press('Space')
    await expect(question).toBeFocused()
    await expect(question).toHaveCSS('outline-style', 'solid')
    const clear = privacy.getByRole('button', { name: 'Clear cached data' })
    await expect(clear).toBeVisible()
    await clear.press('Escape')
    await expect(question).toBeFocused()
    await expect(clear).toBeHidden()

    await page.setViewportSize({ width: 390, height: 844 })
    expect(await faq.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
    const sources = faq.locator('#about-methodology')
    await sources.locator('summary').press('Enter')
    await expect(sources.locator('code').first()).toBeVisible()
    expect(await sources.locator('section').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    const { violations } = await new AxeBuilder({ page }).include('.wr-data-faq').withTags(tags).analyze()
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
  })

  test('the video end screen keeps sharing accessible at desktop and phone sizes', async ({ page }) => {
    await mockNetwork(page)
    await page.goto('./#/repo/octocat/Hello-World?year=2024&demo=1')
    await showRepoChapter(page, 'Video')
    await page.locator('#section-video').getByRole('button', { name: 'Play recap full screen' }).click()
    const theater = page.getByTestId('video-theater')
    const share = theater.getByRole('group', { name: 'Share', exact: true })
    await expect(share).toHaveCount(0)
    await theater.getByRole('button', { name: 'Play recap', exact: true }).click()
    await theater.getByRole('slider', { name: 'Seek video' }).press('End')
    const stats = theater.getByRole('button', { name: 'Go to stats' })
    const download = theater.getByRole('button', { name: /^Download (MP4|WebM)$/ })
    await expect(stats).toBeFocused()
    await expect(download).toBeEnabled()
    await expect(share.getByRole('link')).toHaveCount(4)
    for (const viewport of [{ width: 1280, height: 800 }, { width: 320, height: 568 }, { width: 568, height: 220 }]) {
      await page.setViewportSize(viewport)
      await stats.focus()
      await page.keyboard.press('Tab')
      await expect(download).toBeFocused()
      for (const network of ['X', 'LinkedIn', 'Bluesky', 'Threads']) {
        await page.keyboard.press('Tab')
        const link = share.getByRole('link', { name: `Share on ${network} (opens in a new tab)`, exact: true })
        await expect(link).toBeFocused()
        await expect(link).toBeInViewport({ ratio: 1 })
        const box = await link.boundingBox()
        expect(box?.width).toBeGreaterThanOrEqual(44)
        expect(box?.height).toBeGreaterThanOrEqual(44)
      }
      const { violations } = await new AxeBuilder({ page }).include('[data-testid="video-theater"]').withTags(tags).analyze()
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
    }
  })

  test('repo methodology opens from the footer FAQ with no axe violations', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.goto('./#/repo/octocat/Hello-World?year=2024&demo=1')
    const faq = page.locator('.wr-data-faq')
    const title = 'How these numbers were made'
    const question = faq.locator('summary').filter({ hasText: title })
    const sample = faq.getByText('Sample data: no requests were made to GitHub.')
    await expect(question).toBeVisible()
    await expect(page.getByRole('main').getByText(title)).toHaveCount(0)
    await expect(sample).not.toBeVisible()
    await expect(page.getByRole('heading', { name: 'Flash back on more' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Another year' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Another repository' })).toBeVisible()
    const { violations: moreViolations } = await new AxeBuilder({ page }).include('.rp-more').withTags(tags).analyze()
    expect(moreViolations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
    await question.press('Enter')
    await expect(sample).toBeVisible()
    await expect(faq.getByText(/marks an estimate or sample/)).toBeVisible()
    await expect(faq.getByText(/Based on a sample of/).first()).toBeVisible()
    const { violations } = await new AxeBuilder({ page }).include('.wr-data-faq').withTags(tags).analyze()
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])

    await page.getByRole('button', { name: 'Choose a repository' }).click()
    await expect(question).toHaveCount(0)
    await expect(faq.getByText('How to read the stats')).toBeVisible()
  })

  test('a signed-in repo scan can extend contributor credits from the loading screen', async ({ page }) => {
    await mockNetwork(page)
    await page.setViewportSize({ width: 390, height: 850 })
    const slug = '/repos/acme/widgets'
    const week = (date: string) => [{ w: Date.parse(date) / 1000, c: 1 }]
    type HistoryWindow = { after: string | null; since: string; until: string }
    const pages: HistoryWindow[] = []
    let interrupted = false
    const reportReads = { languages: 0, releases: 0 }
    await page.route('https://api.github.com/**', async (route) => {
      const { pathname, searchParams } = new URL(route.request().url())
      const headers = { 'access-control-allow-origin': '*' }
      let data: unknown = []
      if (pathname === slug) {
        data = {
          name: 'widgets', owner: { login: 'acme' }, created_at: '2020-01-01T00:00:00Z',
          size: 100, stargazers_count: 0, forks_count: 0,
        }
      } else if (pathname === `${slug}/stats/contributors`) {
        data = Array.from({ length: 100 }, (_, i) => ({
          author: { login: `dev-${String(i).padStart(2, '0')}` },
          weeks: week(i < 49 ? '2024-06-02' : '2023-06-04'),
        }))
      } else if (pathname === '/graphql') {
        const body = route.request().postDataJSON() as { query: string; variables: HistoryWindow }
        if (body.query.includes('ContributorHistory')) {
          const { since, until, after } = body.variables
          pages.push({ since, until, after })
          const early = since === '2024-01-01T00:00:00Z'
          if (after && !interrupted) {
            interrupted = true
            return route.abort('failed')
          }
          const count = after ? 2 : until === '2024-12-31T23:59:59Z' ? 99 : 100
          const nodes = Array.from({ length: count }, (_, i) => {
            const logins = after ? ['zz-deeper-author'] : early && i === 0 ? ['dev-00', 'co-author'] : ['dev-00']
            return {
              oid: `${since}-${after}-${i}`, committedDate: since,
              authors: { pageInfo: { hasNextPage: false }, nodes: logins.map((login) => ({ user: { login } })) },
            }
          })
          const pageInfo = { hasNextPage: early && !after, endCursor: 'next-early-page' }
          data = { data: { repository: { visibility: 'PUBLIC', defaultBranchRef: { target: { history: { nodes, pageInfo } } } } } }
        } else {
          data = { data: Object.fromEntries([...body.query.matchAll(/s\d+(?=: search)/g)]
            .map(([alias]) => [alias, { issueCount: 0, nodes: [] }])) }
        }
      } else if (pathname.startsWith('/search/')) {
        const commits = pathname === '/search/commits' && !/copilot/i.test(searchParams.get('q') ?? '')
        data = { total_count: commits ? 501 : 0, incomplete_results: false, items: [] }
      } else if (pathname === `${slug}/languages`) {
        reportReads.languages++
        data = { TypeScript: 100 }
      } else if (pathname === `${slug}/releases`) {
        reportReads.releases++
        data = [{
          tag_name: 'v1.0.0', published_at: '2024-06-03T12:00:00Z',
          html_url: 'https://github.com/acme/widgets/releases/tag/v1.0.0',
        }]
      }
      await route.fulfill({ json: data, headers })
    })
    await page.goto('./harness/signed-in.html#/repo/acme/widgets?year=2024')
    const offer = page.getByRole('group', { name: 'Look for more contributors' })
    const extend = offer.getByRole('button', { name: 'Find more contributors' })
    await expect(extend).toBeVisible()
    await expect(offer.getByRole('button', { name: 'Continue with current list' })).toBeVisible()
    await expect(page.locator('#section-people')).toHaveCount(0)
    await expect.poll(() => reportReads).toEqual({ languages: 1, releases: 1 })
    expect(pages).toHaveLength(5)
    expect(new Set(pages.map((p) => p.since)).size).toBe(5)
    expect(pages.every((p) => p.after === null)).toBe(true)
    expect(pages.at(-1)?.until).toBe('2024-12-31T23:59:59Z')
    const { violations: offerViolations } = await new AxeBuilder({ page }).include('.wr-loading').withTags(tags).analyze()
    expect(offerViolations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])

    await extend.press('Enter')
    await expect(offer.getByText('Retry from the last page, or finish with the standard list.')).toBeVisible()
    await expect(extend).toBeFocused()
    await extend.press('Enter')
    await showRepoChapter(page, 'Contributors')
    const people = page.locator('#section-people')
    const showAll = people.locator('summary').filter({ hasText: 'Show all 51 contributors' })
    await expect(people.getByRole('list', { name: 'Contributors', exact: true }).getByRole('listitem')).toHaveCount(48)
    await expect(people.getByRole('list', { name: 'More contributors' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Find more contributors' })).toHaveCount(0)
    await showAll.press('Enter')
    const extra = people.getByRole('list', { name: 'More contributors' })
    await expect(extra.getByRole('listitem')).toHaveCount(3)
    await expect(people.getByRole('link', { name: /co-author/ })).toBeVisible()
    await expect(people.getByRole('link', { name: /zz-deeper-author/ })).toBeVisible()
    await expect(people).toContainText('More active contributors are more likely to appear early')
    await expect(people).toContainText('authors and co-authors linked to GitHub profiles')
    const order = await people.locator('.rp-wall__name').allTextContents()
    expect(order).not.toEqual([...order].sort())
    await expect(people.locator('.rp-wall__count')).toHaveCount(0)
    await people.locator('summary').filter({ hasText: 'Show fewer contributors' }).press('Enter')
    await expect(extra).toHaveCount(0)
    await showAll.press('Enter')
    await expect(extra.getByRole('listitem')).toHaveCount(3)
    await expect(people.locator('.rp-wall__name')).toHaveText(order)
    expect(pages).toHaveLength(7)
    expect(pages[5]).toEqual({ ...pages[0], after: 'next-early-page' })
    expect(pages[6]).toEqual(pages[5])
    const expectedPages = [...pages]
    const { violations } = await new AxeBuilder({ page }).include('#section-people').withTags(tags).analyze()
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])

    const languages = page.getByRole('img', { name: 'Languages: TypeScript 100%.' })
    const release = page.locator('#section-releases').getByRole('link', { name: /v1\.0\.0/ })
    await showRepoChapter(page, 'Overview')
    await expect(languages).toBeVisible()
    await showRepoChapter(page, 'Releases')
    await expect(release).toBeVisible()

    await showRepoChapter(page, 'Video')
    await page.locator('#section-video summary').filter({ hasText: 'Read all 51 contributor credits' }).click()
    await expect(page.locator('.rp-video-credits li')).toHaveText(order.map((name) => `@${name}`))
    await showRepoChapter(page, 'Share')
    const cards = page.getByTestId('repo-share')
    await cards.getByRole('button', { name: 'Next card', exact: true }).click()
    await cards.getByRole('button', { name: 'Next card', exact: true }).click()
    await cards.getByRole('button', { name: 'Next card', exact: true }).click()
    await expect(cards.getByRole('img', { name: /Crew card.*51 identified profiles/ })).toBeVisible()

    await page.goto('./harness/signed-in.html#/')
    await page.reload()
    await page.getByRole('radio', { name: 'Repository', exact: true }).click()
    await page.getByRole('combobox', { name: 'Year', exact: true }).selectOption('2024')
    await page.getByRole('textbox', { name: 'Repository', exact: true }).fill('acme/widgets')
    await page.getByRole('button', { name: 'Load last Flashback' }).click()
    await page.getByRole('button', { name: 'View stats instead' }).click()
    await expect(languages).toBeVisible()
    await showRepoChapter(page, 'Releases')
    await expect(release).toBeVisible()
    await showRepoChapter(page, 'Contributors')
    await showAll.click()
    await expect(people.locator('.rp-wall__name')).toHaveText(order)
    await expect(people.locator('.rp-wall__count')).toHaveCount(0)
    expect(pages).toEqual(expectedPages)
    expect(reportReads).toEqual({ languages: 1, releases: 1 })
  })

  test('repo star history has accessible data and a share card on mobile', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('./#/repo/octocat/Hello-World?year=2024&demo=1')
    await showRepoChapter(page, 'Timeline')
    const history = page.locator('#section-star-history')
    await expect(history.getByRole('heading', { name: '2024 stars gained', exact: true })).toBeVisible()
    await expect(history.getByRole('heading', { name: 'Stars since creation', exact: true })).toBeVisible()
    const year = history.locator('[data-range=year]')
    const yearTicks = year.locator('.rp-star-chart__axis span:visible')
    const lifetimeTicks = history.locator('[data-range=lifetime] .rp-star-chart__axis span:visible')
    await expect(yearTicks).toHaveCount(12)
    await expect(year.locator('.rp-star-chart__dot')).toHaveCount(12)
    await expect(year.locator('.rp-star-chart__dot').last()).toHaveAttribute('title', 'Dec 31, 2024: 474 stars')
    await expect(lifetimeTicks.first()).toHaveText('2011')
    await expect(lifetimeTicks.last()).toHaveText('2024')

    await page.setViewportSize({ width: 320, height: 780 })
    await expect(yearTicks).toHaveText(['Jan', 'Apr', 'Jul', 'Dec'])
    await page.evaluate(() => document.fonts.ready)
    for (const ticks of [yearTicks, lifetimeTicks]) {
      expect(await ticks.evaluateAll((labels) => labels.every((label, i) =>
        i === 0 || label.getBoundingClientRect().left >= labels[i - 1]!.getBoundingClientRect().right,
      ))).toBe(true)
    }
    await history.getByText('Data: 2024 stars gained', { exact: true }).click()
    await expect(history.getByRole('table', { name: '2024 stars gained', exact: true })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    expect((await new AxeBuilder({ page }).include('#section-star-history').withTags(tags).analyze()).violations).toEqual([])

    await showRepoChapter(page, 'Share')
    const share = page.getByTestId('repo-share')
    await share.getByRole('button', { name: 'Previous card', exact: true }).click()
    await expect(share.getByRole('img', { name: /^Star History card.*2024 stars gained.*Stars since creation/ })).toBeVisible()
    expect((await new AxeBuilder({ page }).include('#section-share').withTags(tags).analyze()).violations).toEqual([])
  })

  test('repo release chart and card options have no axe violations on mobile', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.setViewportSize({ width: 320, height: 780 })
    await page.goto('./#/repo/octocat/Hello-World?year=2024&demo=1')
    await page.locator('.rp-more').scrollIntoViewIfNeeded()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    expect((await new AxeBuilder({ page }).include('.rp-more').withTags(tags).analyze()).violations).toEqual([])
    await showRepoChapter(page, 'Releases')
    const chart = page.getByRole('figure', { name: 'Releases by month' })
    await expect(chart).toBeVisible()
    expect(await chart.locator('.rp-release-chart__month').evaluateAll((labels) => labels.every((label) => {
      const plot = label.parentElement?.querySelector('.rp-release-chart__plot')
      const bar = plot?.firstElementChild
      return plot && bar && label.scrollWidth <= label.clientWidth
        && label.getBoundingClientRect().right <= plot.getBoundingClientRect().left
        && Math.abs(bar.getBoundingClientRect().left - plot.getBoundingClientRect().left - plot.clientLeft) < 1
    }))).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    expect((await new AxeBuilder({ page }).include('#section-releases').withTags(tags).analyze()).violations).toEqual([])

    await showRepoChapter(page, 'Share')
    await expect(page.locator('#heading-share')).toHaveText('Shareable cards')
    await expect(page.locator('#heading-share').locator('..')).toHaveClass('wr-sr-only')
    await expect(page.getByRole('group', { name: 'Theme', exact: true })).toBeVisible()
    await expect(page.getByRole('group', { name: 'Size', exact: true })).toBeVisible()
    await page.getByRole('group', { name: 'Size', exact: true }).getByRole('radio', { name: 'Portrait' }).check()
    await expect(page.getByTestId('repo-share').getByRole('img', { name: /^Yearbook card/ })).toBeVisible()
    await page.getByTestId('repo-share').getByRole('button', { name: 'Next card', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Shareable card: Ship Log' })).toBeVisible()
    await expect(page.getByTestId('repo-share').getByRole('img', { name: /^Ship Log card/ })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    expect((await new AxeBuilder({ page }).include('#section-share').include('.wr-chapter-progress').withTags(tags).analyze()).violations).toEqual([])
  })
})

test.describe('featured lanes with motion', () => {
  test.use({ reducedMotion: 'no-preference' })

  test('keyboard focus brings each card into view, and pointer use leaves the lanes drifting', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.setViewportSize({ width: 1280, height: 850 })
    await page.goto('./')
    const section = page.getByTestId('featured-wraps')
    await section.scrollIntoViewIfNeeded()
    const tracks = section.locator('.wr-featured__track')

    // Hovering holds the lanes still, so click whichever card sits in the middle of the first lane.
    const lane = await section.locator('.wr-featured__lane').first().boundingBox()
    await page.mouse.move(lane!.x + lane!.width / 2, lane!.y + lane!.height / 2)
    await page.mouse.down()
    await page.mouse.up()
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(section).not.toHaveClass(/is-paused|is-browsing/)
    await expect(tracks.first()).toHaveCSS('animation-play-state', 'running')
    await page.mouse.move(0, 0)

    await section.getByRole('button', { name: /Pause/ }).focus()
    let focused = 0
    for (let i = 0; i < 24; i++) {
      await page.keyboard.press('Tab')
      const onCard = await page.evaluate(() => !!document.activeElement?.classList.contains('wr-featured__card'))
      if (!onCard) break
      focused++
      await expect(section).toHaveClass(/is-browsing/)
      await expect.poll(() => page.evaluate(() => {
        const el = document.activeElement!
        const lane = el.closest('.wr-featured__lane')!.getBoundingClientRect()
        const box = el.getBoundingClientRect()
        return box.left >= lane.left - 1 && box.right <= lane.right + 1
      }), `card ${i + 1} is visible when focused`).toBe(true)
    }
    expect(focused).toBeGreaterThan(10)
  })
})
