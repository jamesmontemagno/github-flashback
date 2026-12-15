import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { buildExampleExport } from '../src/copilotCli/fixture.ts'
import { mockNetwork, waitForMockedReport } from './qa-mock.mjs'

const dialog = (page: Page) => page.getByRole('dialog', { name: /Add AI usage\?|Add more to your Flashback\?|Include private contributions\?/ })
const submit = (page: Page) => page.locator('.wr-form').getByRole('button', { name: 'Start my flashback' }).click()
const exportFile = (year: number) => ({
  name: 'copilot-usage.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(buildExampleExport(year))),
})

async function fillForm(page: Page, year = '2024') {
  await page.getByRole('textbox', { name: 'GitHub username' }).fill('monalisa')
  await page.getByRole('combobox', { name: 'Year', exact: true }).selectOption(year)
}

test('explains organization access limits at both private activity choices on desktop and mobile', async ({ page }) => {
  await mockNetwork(page)
  const limits = /organization policies.*GitHub Enterprise/i
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('./harness/signed-in.html')
    const checkbox = page.getByRole('checkbox', { name: 'Include private contributions', exact: true })
    await expect(checkbox).toHaveAccessibleDescription(limits)
    await checkbox.uncheck()
    await submit(page)
    const toggle = dialog(page).getByRole('button', { name: 'Include private activity' })
    await expect(toggle).toHaveAccessibleDescription(limits)
    await toggle.click()
    await expect(dialog(page).getByRole('button', { name: 'Continue', exact: true })).toBeVisible()
  }
})

test('validates before offering local AI usage and waits to look up until continuing', async ({ page }) => {
  const calls: string[] = []
  await mockNetwork(page, 'ratelimit', { log: calls })
  await page.goto('./harness/signed-in.html')
  await page.getByRole('textbox', { name: 'GitHub username' }).clear()
  await expect(page.getByTestId('landing-copilot')).toHaveCount(0)
  await submit(page)
  await expect(page.getByRole('textbox', { name: 'GitHub username' })).toHaveAttribute('aria-invalid', 'true')
  await expect(dialog(page)).toHaveCount(0)
  await fillForm(page)
  await page.getByRole('textbox', { name: 'GitHub username' }).fill('https://github.com/monalisa')
  await submit(page)
  await expect(dialog(page)).toHaveAccessibleName('Add AI usage?')
  await expect(dialog(page)).toContainText('Your export is read in your browser and never uploaded.')
  await expect(dialog(page).getByRole('button', { name: 'Add AI usage' })).toBeVisible()
  expect(calls).toEqual([])

  await dialog(page).getByRole('button', { name: 'Close and return to setup' }).click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.getByRole('textbox', { name: 'GitHub username' })).toHaveValue('https://github.com/monalisa')
  await expect(page.getByRole('combobox', { name: 'Year', exact: true })).toHaveValue('2024')
  await expect(page.locator('.wr-form').getByRole('button', { name: 'Start my flashback' })).toBeFocused()
  expect(calls).toEqual([])
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('')

  await submit(page)
  await dialog(page).getByRole('button', { name: 'Continue without AI usage' }).click()
  await expect(page).toHaveURL(/#\/u\/monalisa\?year=2024/)
  await expect(page.getByRole('heading', { name: 'GitHub needs a breather.' })).toBeVisible()
  expect(calls.length).toBeGreaterThan(0)
  expect(calls).not.toContain('calendar')
})

test('a matching-year export stays out of another developer’s profile', async ({ page }) => {
  await mockNetwork(page, 'ok')
  await page.route('https://api.github.com/users/hubot', (route) => route.fulfill({
    json: { login: 'hubot', id: 2, type: 'User', created_at: '2011-01-01T00:00:00Z' },
  }))
  await page.clock.install()
  await page.goto('./harness/signed-in.html')
  const upload = page.getByTestId('landing-copilot')
  await upload.locator('input[type="file"]').setInputFiles(exportFile(2024))
  await expect(upload).toContainText('Copilot usage added')
  const name = page.getByRole('textbox', { name: 'GitHub username' })
  await name.fill('hubot')
  await expect(upload).toHaveCount(0)
  await submit(page)
  await expect(page).toHaveURL(/#\/u\/hubot\?year=2024/)
  await waitForMockedReport(page, '[data-testid="report-ready"]')
  await page.getByRole('button', { name: 'View stats instead' }).click()
  await page.getByRole('button', { name: 'Show AI chapter' }).click()
  await expect(page.locator('#section-copilot')).toBeVisible()
  await expect(page.locator('#section-copilot-cli')).toHaveCount(0)
  await expect(page.getByTestId('copilot-surface-list')).toHaveCount(0)
  await page.getByRole('button', { name: 'Show Video chapter' }).click()
  await expect(page.getByTestId('video-panel')).toBeVisible()
  await expect(page.getByRole('radio', { name: 'AI usage only' })).toHaveCount(0)
})

test('the AI usage prompt explains local handling and keeps the decision simple', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await mockNetwork(page, 'ratelimit')
  await page.goto('./harness/signed-in.html')
  await fillForm(page)
  await submit(page)
  await expect(dialog(page)).toContainText('Your export is read in your browser and never uploaded.')
  await expect(dialog(page).getByRole('button')).toHaveCount(3)
  await expect(dialog(page).getByRole('button', { name: 'Add AI usage' })).toBeVisible()
  await expect(dialog(page).getByRole('button', { name: 'Continue without AI usage' })).toBeVisible()
})

test('typing past the owner login does not reopen the import or steal focus', async ({ page }) => {
  await mockNetwork(page)
  await page.goto('./harness/signed-in.html')
  await submit(page)
  await dialog(page).getByRole('button', { name: 'Add AI usage' }).click()
  await expect(page.getByTestId('landing-copilot-drop')).toBeFocused()
  const name = page.getByRole('textbox', { name: 'GitHub username' })
  await name.fill('monalis')
  await page.keyboard.type('ax')
  await expect(name).toHaveValue('monalisax')
  await expect(page.getByTestId('landing-copilot')).toHaveCount(0)
  await name.press('Backspace')
  await expect(name).toBeFocused()
  await expect(page.getByTestId('landing-copilot').locator('summary')).toBeVisible()
  await expect(page.getByTestId('landing-copilot-drop')).toBeHidden()
})

test('adding AI usage opens the import without losing the profile form', async ({ page }) => {
  const calls: string[] = []
  await mockNetwork(page, 'ratelimit', { log: calls })
  await page.goto('./harness/signed-in.html')
  await fillForm(page)
  await submit(page)
  await dialog(page).getByRole('button', { name: 'Add AI usage' }).click()
  const landing = page.getByTestId('landing-copilot')
  await expect(landing.getByTestId('landing-copilot-drop')).toBeFocused()
  await expect(page.getByRole('textbox', { name: 'GitHub username' })).toHaveValue('monalisa')
  await expect(page.getByRole('combobox', { name: 'Year', exact: true })).toHaveValue('2024')
  let pickerOpened = false
  page.on('filechooser', () => { pickerOpened = true })
  expect(pickerOpened).toBe(false)
  await landing.getByText('How do I make the file?', { exact: true }).click()
  await expect(landing.locator('pre').first()).toContainText('--year 2024')
  expect(calls).toEqual([])
  await landing.locator('input[type="file"]').setInputFiles(exportFile(2024))
  await expect(landing).toContainText('Copilot usage added')
  await expect(page.getByRole('textbox', { name: 'GitHub username' })).toHaveValue('monalisa')
  await submit(page)
  await expect(page).toHaveURL(/#\/u\/monalisa\?year=2024/)
  await expect(dialog(page)).toHaveCount(0)
})

test('a saved matching-year JSON counts as added when the owner signs back in', async ({ page }) => {
  await mockNetwork(page, 'ratelimit')
  await page.goto('./harness/signed-in.html')
  await fillForm(page)
  await submit(page)
  await dialog(page).getByRole('button', { name: 'Add AI usage' }).click()
  const landing = page.getByTestId('landing-copilot')
  await landing.locator('input[type="file"]').setInputFiles(exportFile(2024))
  await expect(landing).toContainText('Copilot usage added')
  await landing.getByRole('checkbox', { name: 'Remember on this device' }).check()
  await page.goto('./')
  await page.getByRole('textbox', { name: 'GitHub username' }).fill('monalisa')
  await expect(landing).toHaveCount(0)
  await page.goto('./harness/signed-in.html')
  await expect(landing).toContainText('Copilot usage added')
  await expect(page.getByRole('combobox', { name: 'Year', exact: true })).toHaveValue('2024')
  await page.getByRole('textbox', { name: 'GitHub username' }).fill('monalisa')
  await submit(page)
  await expect(page).toHaveURL(/#\/u\/monalisa\?year=2024/)
  await expect(dialog(page)).toHaveCount(0)
})

test('a different-year JSON explains the mismatch and focuses its replacement control', async ({ page }) => {
  const calls: string[] = []
  await mockNetwork(page, 'ratelimit', { log: calls })
  await page.goto('./harness/signed-in.html')
  await fillForm(page, '2025')
  await submit(page)
  await dialog(page).getByRole('button', { name: 'Add AI usage' }).click()
  const landing = page.getByTestId('landing-copilot')
  await landing.locator('input[type="file"]').setInputFiles(exportFile(2024))
  await expect(landing).toContainText('Copilot usage added')
  await page.getByRole('combobox', { name: 'Year', exact: true }).selectOption('2025')
  await submit(page)
  await expect(dialog(page)).toContainText('Your export is for 2024. Add a 2025 export')
  await dialog(page).getByRole('button', { name: 'Add AI usage' }).click()
  await expect(landing.getByRole('button', { name: 'Choose another file' })).toBeFocused()
  await expect(page.getByRole('combobox', { name: 'Year', exact: true })).toHaveValue('2025')
  expect(calls).toEqual([])
})

for (const valid of [true, false]) {
  test(`dropping ${valid ? 'valid' : 'invalid'} JSON on the import ${valid ? 'loads' : 'rejects'} it`, async ({ page }) => {
    const calls: string[] = []
    await mockNetwork(page, 'ratelimit', { log: calls })
    await page.goto('./harness/signed-in.html')
    await fillForm(page, valid ? '2024' : '2025')
    await submit(page)
    await dialog(page).getByRole('button', { name: 'Add AI usage' }).click()
    const landing = page.getByTestId('landing-copilot')
    const transfer = await page.evaluateHandle((contents) => {
      const data = new DataTransfer()
      data.items.add(new File([contents], 'copilot-usage.json', { type: 'application/json' }))
      return data
    }, valid ? JSON.stringify(buildExampleExport(2024)) : '{"not":"a Copilot export"}')
    await landing.dispatchEvent('drop', { dataTransfer: transfer })
    await transfer.dispose()
    await expect(dialog(page)).toHaveCount(0)
    await expect(page.getByRole('textbox', { name: 'GitHub username' })).toHaveValue('monalisa')
    if (valid) {
      await expect(landing).toContainText('usage added')
      await expect(page.getByRole('combobox', { name: 'Year', exact: true })).toHaveValue('2024')
    } else {
      await expect(landing.getByRole('alert')).toContainText('That file didn\u2019t work')
      await expect(page.getByRole('combobox', { name: 'Year', exact: true })).toHaveValue('2025')
    }
    expect(calls).toEqual([])
  })
}

test('demo AI stats are not mistaken for a personal AI usage file', async ({ page }) => {
  await mockNetwork(page, 'ok')
  await page.goto('./harness/signed-in.html#/demo')
  await page.getByRole('navigation', { name: 'Your Flashback chapters' }).getByRole('button', { name: 'Show AI chapter' }).click()
  await expect(dialog(page)).toHaveCount(0)
  const cli = page.locator('#section-copilot-cli')
  await expect(cli.getByRole('button', { name: 'Choose usage files' })).toBeVisible()
  await page.goto('./harness/signed-in.html#/')
  await fillForm(page, '2024')
  await submit(page)
  await expect(dialog(page).getByRole('button', { name: 'Add AI usage' })).toBeVisible()
  await dialog(page).getByRole('button', { name: 'Add AI usage' }).click()
  const landing = page.getByTestId('landing-copilot')
  await expect(landing.getByTestId('landing-copilot-drop')).toBeFocused()
  await expect(landing).not.toContainText('usage added')
})

test('a report saved in this browser is offered under the main button, which fetches it again', async ({ page }) => {
  test.setTimeout(150_000)
  const calls: string[] = []
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await mockNetwork(page, 'ok', { log: calls })
  await page.clock.install()
  await page.goto('./#/u/monalisa?year=2024')
  await waitForMockedReport(page)
  await page.goto('./#/')
  await fillForm(page)
  const saved = page.getByTestId('saved-copy')
  const load = saved.getByRole('button', { name: 'Load last Flashback' })
  await expect(load).toBeVisible()
  await expect(saved).toContainText(/Saved \w{3} \d{1,2}, \d{4}/)
  await expect(load).toHaveAccessibleDescription(/^Saved .+Uses no GitHub requests\.$/)
  const a11y = await new AxeBuilder({ page }).include('.wr-start-panel').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  expect(a11y.violations).toEqual([])
  await page.getByRole('combobox', { name: 'Year', exact: true }).selectOption('2023')
  await expect(saved).toHaveCount(0)
  await page.getByRole('combobox', { name: 'Year', exact: true }).selectOption('2024')
  await expect(load).toBeVisible()
  calls.length = 0
  await submit(page)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page).toHaveURL(/#\/u\/monalisa\?year=2024/)
  await expect.poll(() => calls.length).toBeGreaterThan(0)
})

test('Load last Flashback opens a saved report the freshness rules would fetch again, without GitHub', async ({ page }) => {
  test.setTimeout(150_000)
  const calls: string[] = []
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await mockNetwork(page, 'ok', { log: calls })
  await page.clock.install()
  await page.goto('./#/u/monalisa?year=2024')
  await waitForMockedReport(page)
  // A month on, the saved 2024 copy is past its 30-day freshness but still within retention.
  await page.clock.setSystemTime(Date.now() + 31 * 86_400_000)
  await page.goto('./#/')
  await fillForm(page)
  const load = page.getByTestId('saved-copy').getByRole('button', { name: 'Load last Flashback' })
  await expect(load).toBeVisible()
  calls.length = 0
  await load.click()
  await expect(page).toHaveURL(/#\/u\/monalisa\?year=2024/)
  await expect(page.locator('#section-numbers, [data-testid="report-ready"]').first()).toBeVisible()
  expect(calls).toEqual([])
})
for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }, { width: 320, height: 640 }]) {
  const phone = viewport.width < 768
  test(`optional AI flow is accessible and responsive at ${viewport.width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize(viewport)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await mockNetwork(page, 'ratelimit')
    await page.goto('./harness/signed-in.html')
    await fillForm(page)
    await expect(page.getByTestId('landing-copilot')).toHaveCount(phone ? 0 : 1)
    await submit(page)
    const modal = dialog(page)
    if (phone) {
      await expect(modal).toHaveCount(0)
      await expect(page).toHaveURL(/#\/u\/monalisa/)
      return
    }
    await expect(modal).toBeVisible()
    await expect(modal.getByRole('button', { name: 'Add AI usage' })).toHaveCount(1)
    await expect(modal.locator('.wr-extras__option--copilot').getByRole('button', { name: 'Add AI usage' })).toBeVisible()
    const bounds = await modal.evaluate((el) => {
      const { left, right, top, bottom } = el.getBoundingClientRect()
      return { left, right, top, bottom, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, animation: getComputedStyle(el).animationName }
    })
    expect(bounds.left).toBeGreaterThanOrEqual(0)
    expect(bounds.top).toBeGreaterThanOrEqual(0)
    expect(bounds.right).toBeLessThanOrEqual(viewport.width)
    expect(bounds.bottom).toBeLessThanOrEqual(viewport.height)
    expect(bounds.scrollWidth).toBeLessThanOrEqual(bounds.clientWidth)
    expect(bounds.animation).toBe('none')
    await expect(modal.getByRole('button', { name: 'Continue without AI usage' })).toBeInViewport({ ratio: 1 })
    const a11y = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
    expect(a11y.violations).toEqual([])
    await page.screenshot({ path: testInfo.outputPath('optional-stats.png') })

    const close = modal.getByRole('button', { name: 'Close and return to setup' })
    await close.focus()
    await page.locator('.wr-form input[name="username"]').evaluate((el: HTMLInputElement) => el.focus())
    await expect(close).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(modal.getByRole('button', { name: 'Add AI usage' })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(modal.getByRole('button', { name: 'Continue without AI usage' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(modal).toHaveCount(0)
    await expect(page.locator('.wr-form').getByRole('button', { name: 'Start my flashback' })).toBeFocused()
    await expect(page.getByRole('textbox', { name: 'GitHub username' })).toHaveValue('monalisa')
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('')
  })
}
