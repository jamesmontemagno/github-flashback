import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { buildExampleExport } from '../src/copilotCli/fixture.ts'
import { mockNetwork } from './qa-mock.mjs'

const TOKEN = 'ghp_abcdefghijklmnopqrstuvwxyz0123456789'
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Want a fuller Wrapped?' })
const submit = (page: Page) => page.locator('.wr-form').getByRole('button', { name: 'Wrap up my year' }).click()
const exportFile = (year: number) => ({
  name: 'copilot-usage.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(buildExampleExport(year))),
})

async function fillForm(page: Page, year = '2024') {
  await page.getByRole('textbox', { name: 'GitHub username' }).fill('monalisa')
  await page.getByRole('combobox', { name: 'Year', exact: true }).selectOption(year)
}

test('validates first, offers both missing extras, and looks up only after continuing', async ({ page }) => {
  const calls: string[] = []
  await mockNetwork(page, 'ratelimit', { log: calls })
  await page.goto('./')
  await submit(page)
  await expect(page.getByRole('textbox', { name: 'GitHub username' })).toHaveAttribute('aria-invalid', 'true')
  await expect(dialog(page)).toHaveCount(0)
  await fillForm(page)
  await page.getByRole('textbox', { name: 'GitHub username' }).fill('https://github.com/monalisa')
  await submit(page)
  await expect(dialog(page).getByRole('button', { name: 'Add PAT', exact: true })).toBeVisible()
  await expect(dialog(page).getByRole('button', { name: 'Add AI usage' })).toBeVisible()
  expect(calls).toEqual([])

  await dialog(page).getByRole('button', { name: 'Close and return to setup' }).click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.getByRole('textbox', { name: 'GitHub username' })).toHaveValue('https://github.com/monalisa')
  await expect(page.getByRole('combobox', { name: 'Year', exact: true })).toHaveValue('2024')
  await expect(page.locator('.wr-form').getByRole('button', { name: 'Wrap up my year' })).toBeFocused()
  expect(calls).toEqual([])
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('')

  await submit(page)
  await dialog(page).getByRole('button', { name: 'Okay, continue' }).click()
  await expect(page).toHaveURL(/#\/u\/monalisa\?year=2024/)
  await expect(page.getByRole('heading', { name: 'GitHub needs a breather.' })).toBeVisible()
  expect(calls.length).toBeGreaterThan(0)
  expect(calls).not.toContain('calendar')
})

test('the Copilot JSON option shows the Copilot head with its eyes drawn in', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await mockNetwork(page, 'ratelimit')
  await page.goto('./')
  await fillForm(page)
  await submit(page)
  const head = dialog(page).locator('canvas.wr-copilot-head')
  await expect(head).toBeVisible()
  await expect(dialog(page).locator('img[src*="copilot-head"]')).toHaveCount(0)
  await expect.poll(() => head.evaluate((canvas: HTMLCanvasElement) => {
    // Sprite geometry from src/render/copilotHead.ts: 330x264 sprite, 21x38 eyes centred at x 132/196, y 173.5,
    // drawn at 94% of the canvas width. The blank sprite is deep blue there; the drawn eyes are light cyan.
    const ctx = canvas.getContext('2d')
    if (!ctx) return 'no context'
    const w = canvas.width * 0.94
    const k = w / 330
    const left = (canvas.width - w) / 2
    const top = (canvas.height - 264 * k) / 2
    return [132, 196].map((x) => {
      const ex = Math.floor(left + (x - 10.5) * k)
      const ey = Math.floor(top + (173.5 - 19) * k)
      const { data } = ctx.getImageData(ex, ey, Math.ceil(21 * k) + 1, Math.ceil(38 * k) + 1)
      let lit = 0
      for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 200 && data[i + 1] > 170 && data[i + 2] > 220) lit++
      return lit >= 3 ? 'eye' : `blank(${lit})`
    }).join(' ')
  })).toBe('eye eye')
})

test('Add actions reveal and focus setup; both extras skip the popup without losing the form', async ({ page }) => {
  const calls: string[] = []
  await mockNetwork(page, 'ratelimit', { log: calls })
  await page.goto('./')
  await fillForm(page)
  await submit(page)
  await dialog(page).getByRole('button', { name: 'Add PAT', exact: true }).click()
  const token = page.getByLabel('Personal access token (PAT)', { exact: true })
  await expect(token).toBeFocused()
  await expect(page.locator('.wr-boostbar__toggle')).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByRole('textbox', { name: 'GitHub username' })).toHaveValue('monalisa')
  await expect(page.getByRole('combobox', { name: 'Year', exact: true })).toHaveValue('2024')
  await expect(page.getByRole('checkbox', { name: /Include private contributions/ })).not.toBeChecked()
  await token.fill(TOKEN)
  await page.locator('.wr-token').getByRole('button', { name: 'Add PAT', exact: true }).click()

  await submit(page)
  await expect(dialog(page).getByRole('button', { name: 'Add PAT', exact: true })).toHaveCount(0)
  await expect(dialog(page).getByRole('button', { name: 'Add AI usage' })).toBeVisible()
  let pickerOpened = false
  page.on('filechooser', () => { pickerOpened = true })
  await dialog(page).getByRole('button', { name: 'Add AI usage' }).click()
  const landing = page.getByTestId('landing-copilot')
  await expect(landing.getByTestId('landing-copilot-drop')).toBeFocused()
  await expect(landing.locator('.wr-copbar__toggle')).toHaveAttribute('aria-expanded', 'true')
  expect(pickerOpened).toBe(false)
  await landing.getByText('How do I make the file?', { exact: true }).click()
  await expect(landing.locator('pre').first()).toContainText('--year 2024')
  expect(calls).toEqual([])
  await landing.locator('input[type="file"]').setInputFiles(exportFile(2024))
  await expect(landing).toContainText('Copilot usage added.')
  await expect(page.getByRole('textbox', { name: 'GitHub username' })).toHaveValue('monalisa')
  await submit(page)
  await expect(page).toHaveURL(/#\/u\/monalisa\?year=2024/)
  await expect(dialog(page)).toHaveCount(0)
})

test('a saved matching-year JSON counts as added, including after reload', async ({ page }) => {
  await mockNetwork(page, 'ratelimit')
  await page.goto('./')
  const landing = page.getByTestId('landing-copilot')
  await landing.locator('input[type="file"]').setInputFiles(exportFile(2024))
  await expect(landing).toContainText('Copilot usage added.')
  await landing.getByRole('checkbox', { name: 'Remember on this device' }).check()
  await page.reload()
  await expect(page.getByRole('combobox', { name: 'Year', exact: true })).toHaveValue('2024')
  await page.getByRole('textbox', { name: 'GitHub username' }).fill('monalisa')
  await submit(page)
  await expect(dialog(page).getByRole('button', { name: 'Add PAT', exact: true })).toBeVisible()
  await expect(dialog(page).getByRole('button', { name: 'Add AI usage' })).toHaveCount(0)
})

test('a different-year JSON explains the mismatch and focuses its replacement control', async ({ page }) => {
  const calls: string[] = []
  await mockNetwork(page, 'ratelimit', { log: calls })
  await page.goto('./')
  const landing = page.getByTestId('landing-copilot')
  await landing.locator('input[type="file"]').setInputFiles(exportFile(2024))
  await expect(landing).toContainText('Copilot usage added.')
  await fillForm(page, '2025')
  await submit(page)
  await expect(dialog(page)).toContainText('Your current export covers 2024. Add a 2025 export')
  await dialog(page).getByRole('button', { name: 'Add AI usage' }).click()
  await expect(landing.getByRole('button', { name: 'Choose another file' })).toBeFocused()
  await expect(page.getByRole('combobox', { name: 'Year', exact: true })).toHaveValue('2025')
  await expect(landing).toContainText('Copilot usage added.')

  // Reveal must also work again after the user collapses the same panel.
  await landing.locator('.wr-copbar__toggle').click()
  await submit(page)
  await dialog(page).getByRole('button', { name: 'Add AI usage' }).click()
  await expect(landing.getByRole('button', { name: 'Choose another file' })).toBeFocused()
  expect(calls).toEqual([])
})

for (const valid of [true, false]) {
  test(`dropping ${valid ? 'valid' : 'invalid'} JSON on the popup reveals the import result`, async ({ page }) => {
    const calls: string[] = []
    await mockNetwork(page, 'ratelimit', { log: calls })
    await page.goto('./')
    await fillForm(page, '2025')
    await submit(page)
    const transfer = await page.evaluateHandle((contents) => {
      const data = new DataTransfer()
      data.items.add(new File([contents], 'copilot-usage.json', { type: 'application/json' }))
      return data
    }, valid ? JSON.stringify(buildExampleExport(2024)) : '{"not":"a Copilot export"}')
    await dialog(page).dispatchEvent('drop', { dataTransfer: transfer })
    await transfer.dispose()
    await expect(dialog(page)).toHaveCount(0)
    const landing = page.getByTestId('landing-copilot')
    await expect(landing.locator('.wr-copbar__toggle')).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByRole('textbox', { name: 'GitHub username' })).toHaveValue('monalisa')
    if (valid) {
      await expect(landing).toContainText('Copilot usage added.')
      await expect(page.getByRole('combobox', { name: 'Year', exact: true })).toHaveValue('2024')
      await submit(page)
      await expect(dialog(page).getByRole('button', { name: 'Add AI usage' })).toHaveCount(0)
      await expect(dialog(page)).toContainText('Before we wrap 2024')
    } else {
      await expect(landing.getByRole('alert')).toContainText('That file didn\u2019t work')
      await expect(page.getByRole('combobox', { name: 'Year', exact: true })).toHaveValue('2025')
    }
    expect(calls).toEqual([])
  })
}

test('the demo bypasses the popup and its sample export does not count as a personal JSON', async ({ page }) => {
  await mockNetwork(page, 'ok')
  await page.goto('./')
  await page.getByRole('link', { name: 'See a demo', exact: true }).click()
  await expect(dialog(page)).toHaveCount(0)
  const heading = page.locator('main h1').first()
  await expect(heading).toContainText(/\b20\d{2}\b/)
  const year = (await heading.innerText()).match(/\b20\d{2}\b/)?.[0]
  if (!year) throw new Error('Demo heading must identify its year')
  const cli = page.locator('#section-copilot-cli')
  await cli.getByRole('button', { name: 'Try an example' }).click()
  await expect(cli.getByText(/made-up example/i).first()).toBeVisible()
  await page.evaluate(() => { window.location.hash = '#/' })
  await fillForm(page, year)
  await submit(page)
  await expect(dialog(page).getByRole('button', { name: 'Add AI usage' })).toBeVisible()
  await expect(dialog(page)).not.toContainText('Your current export covers')
})

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }, { width: 320, height: 640 }]) {
  const phone = viewport.width < 768
  test(`popup is accessible, keeps the background inert and fits at ${viewport.width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize(viewport)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await mockNetwork(page, 'ratelimit')
    await page.goto('./')
    await fillForm(page)
    await submit(page)
    const modal = dialog(page)
    await expect(modal).toBeVisible()
    // Phones cannot run the export script, so AI usage is a desktop note rather than an action.
    await expect(modal.getByRole('button', { name: 'Add AI usage' })).toHaveCount(phone ? 0 : 1)
    await expect(modal.getByText('Open GitHub Wrapped on your desktop to add it.', { exact: false })).toHaveCount(phone ? 1 : 0)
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
    await expect(modal.getByRole('button', { name: 'Okay, continue' })).toBeInViewport({ ratio: 1 })
    const a11y = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
    expect(a11y.violations).toEqual([])
    await page.screenshot({ path: testInfo.outputPath('optional-stats.png') })

    const close = modal.getByRole('button', { name: 'Close and return to setup' })
    await close.focus()
    await page.locator('.wr-form input[name="username"]').evaluate((el: HTMLInputElement) => el.focus())
    await expect(close).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(modal.getByRole('button', { name: 'Add PAT', exact: true })).toBeFocused()
    if (!phone) {
      await page.keyboard.press('Tab')
      await expect(modal.getByRole('button', { name: 'Add AI usage' })).toBeFocused()
    }
    await page.keyboard.press('Tab')
    await expect(modal.getByRole('button', { name: 'Okay, continue' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(modal).toHaveCount(0)
    await expect(page.locator('.wr-form').getByRole('button', { name: 'Wrap up my year' })).toBeFocused()
    await expect(page.getByRole('textbox', { name: 'GitHub username' })).toHaveValue('monalisa')
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('')
  })
}
