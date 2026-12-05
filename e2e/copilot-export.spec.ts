import AxeBuilder from '@axe-core/playwright'
import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { unzipSync } from 'fflate'
import { buildExampleExport } from '../src/copilotCli/fixture.ts'
import { mockNetwork, waitForMockedReport } from './qa-mock.mjs'

// The Copilot export (app + CLI + VS Code): landing drop zone, blending, and the Copilot-only downloads. The export is
// generated in the test and every network call is mocked or blocked, so nothing leaves the machine.

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes)

const exportFile = (year: number) => ({
  name: 'copilot-usage.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(buildExampleExport(year))),
})

const agentFile = (harness: string, year: number) => ({
  name: `agent-usage.${harness}.jsonl`,
  mimeType: 'application/json',
  buffer: Buffer.from([
    JSON.stringify({ type: 'header', schema: 'github-wrapped.agent-usage/1', year, generatedAt: `${year}-12-01T00:00:00Z`, harness }),
    JSON.stringify({ type: 'session', session: 1, start: `${year}-03-04T09:12`, minutes: 20, prompts: 4 }),
  ].join('\n')),
})

test.describe('copilot export', () => {
  test.describe.configure({ timeout: 240_000 })

  test('shows export instructions as soon as the landing panel opens', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async (value: string) => { (window as Window & { copiedText?: string }).copiedText = value } },
      })
    })
    await page.goto('./')

    const landing = page.getByTestId('landing-copilot')
    const hero = page.locator('.wr-hero')
    await expect(hero.getByRole('button', { name: 'See a demo', exact: true })).toHaveCount(0)
    await expect(hero.getByRole('button', { name: 'Open a saved Wrapped', exact: true })).toHaveCount(0)
    await expect(page.locator('.wr-ways').getByRole('button', { name: 'Open a saved Wrapped', exact: true })).toBeVisible()
    const toggle = landing.getByRole('button', { name: /Add Local AI Usage/ })
    const instructions = landing.getByRole('region', { name: 'How do I make the file?' })
    await expect(instructions).toBeHidden()
    await toggle.click()
    await page.getByRole('combobox', { name: 'Year', exact: true }).selectOption('2024')
    await expect(instructions).toBeVisible()
    await expect(instructions.locator('details')).toHaveCount(0)
    const methods = instructions.getByRole('group', { name: 'Export method' })
    await expect(methods.getByRole('button')).toHaveText(['PowerShell', 'Bash', 'Prompt'])
    await expect(methods.getByRole('button', { name: 'PowerShell' })).toHaveAttribute('aria-pressed', 'true')
    await expect(instructions.getByRole('region', { name: 'Export command' })).toContainText('Invoke-WebRequest')
    await expect(instructions.getByRole('region', { name: 'Export command' })).toContainText('--year 2024')
    await methods.getByRole('button', { name: 'Bash' }).click()
    await expect(instructions.getByRole('region', { name: 'Export command' })).toContainText('curl -fsSLO')
    await methods.getByRole('button', { name: 'Prompt' }).click()
    await expect(instructions.getByText(/paste it into the agent's chat/i)).toBeVisible()
    await expect(instructions.getByText(/cannot be combined with agent JSONL files/i)).toBeVisible()
    await instructions.getByRole('button', { name: 'Copy prompt' }).click()
    const copied = await page.evaluate(() => (window as Window & { copiedText?: string }).copiedText)
    expect(copied).toContain('Summarise calendar year **2024**')
    expect(copied).toContain('github-wrapped.agent-usage/1')
    expect(copied).not.toContain('## Merge prompt')
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 900 })
      await expect(instructions).toBeVisible()
      expect(await instructions.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    }
    await toggle.click()
    await expect(instructions).toBeHidden()
  })

  test('keeps the desktop hero artwork in place when local AI usage expands', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('./')
    await page.evaluate(() => document.fonts.ready)

    const toggle = page.getByTestId('landing-copilot').getByRole('button', { name: /Add Local AI Usage/ })
    const visual = page.locator('.wr-hero__visual')
    const visualTop = () => visual.evaluate((element) => element.getBoundingClientRect().top + window.scrollY)

    for (const width of [1024, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      const before = await visualTop()
      await toggle.click()
      await expect(toggle).toHaveAttribute('aria-expanded', 'true')
      expect(Math.abs((await visualTop()) - before)).toBeLessThan(1)
      await toggle.click()
      await expect(toggle).toHaveAttribute('aria-expanded', 'false')
      expect(Math.abs((await visualTop()) - before)).toBeLessThan(1)
    }

    await page.setViewportSize({ width: 390, height: 900 })
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    const stacked = await page.evaluate(() => {
      const copy = document.querySelector('.wr-hero__copy')!.getBoundingClientRect()
      const visual = document.querySelector('.wr-hero__visual')!.getBoundingClientRect()
      return visual.top >= copy.bottom
    })
    expect(stacked).toBe(true)
  })

  test('AI Usage page supports choosing a year and importing multiple agent files', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('./')
    const primary = page.getByRole('navigation', { name: 'Primary' })
    await primary.getByRole('link', { name: 'AI Usage' }).click()
    await expect(page).toHaveURL(/#\/copilot$/)
    await expect(primary.getByRole('link', { name: 'AI Usage' })).toHaveAttribute('aria-current', 'page')
    await expect(page.getByRole('navigation', { name: 'Footer' }).getByRole('link', { name: 'AI Usage' })).toBeAttached()
    await page.getByRole('combobox', { name: 'Year', exact: true }).selectOption('2024')
    await expect(page.locator('.cp-hero .wr-eyebrow')).toHaveText('AI Wrapped · 2024')

    await page.getByRole('button', { name: 'Add my AI usage' }).click()
    const section = page.locator('#section-copilot-cli')
    await section.getByRole('button', { name: 'Show me how' }).click()
    await expect(section.getByRole('region', { name: 'Export command' })).toContainText('--year 2024')
    await section.getByRole('button', { name: 'Prompt', exact: true }).click()
    await expect(section.getByText(/paste it into the agent's chat/i)).toBeVisible()
    await expect(section.getByText(/Copilot app and CLI share history/i)).toBeVisible()
    await expect(section.getByText(/agent-usage\.\*\.jsonl/i).first()).toBeVisible()
    await expect(section.locator('.wr-cli-prompt__steps')).toHaveCSS('list-style-type', 'decimal')
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 900 })
      expect(await section.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      await expect(section.getByRole('button', { name: 'Copy prompt' })).toBeVisible()
    }
    const accessibility = await new AxeBuilder({ page })
      .include('#section-copilot-cli')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze()
    expect(accessibility.violations).toEqual([])

    await section.locator('input[type="file"]').first().setInputFiles([agentFile('claude-code', 2025), agentFile('codex', 2025)])
    const surfaces = section.getByTestId('copilot-surfaces')
    await expect(surfaces).toContainText('Claude Code')
    await expect(surfaces).toContainText('Codex')
    await expect(page.locator('.cp-hero .wr-eyebrow')).toHaveText('AI Wrapped · 2025')
    await expect(page).toHaveTitle('AI Wrapped 2025 · GitHub Wrapped')

    await section.locator('input[type="file"]').setInputFiles([exportFile(2025), agentFile('codex', 2025)])
    await expect(section.getByRole('alert')).toContainText('Load copilot-usage.json on its own')
    await expect(surfaces).toContainText('Claude Code')
  })

  test('dashboard navigation distinguishes Copilot from AI Usage', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.goto('./#/demo')
    const navigation = page.getByRole('navigation', { name: 'Sections' })
    await expect(navigation.getByRole('button', { name: 'Copilot', exact: true })).toBeVisible()
    await navigation.getByRole('button', { name: 'AI Usage', exact: true }).click()
    await expect(page.locator('#section-copilot-cli')).toBeFocused()
  })

  test('the completed report highlights local video creation without AI', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.goto('./#/demo')
    const studio = page.getByTestId('video-panel')
    await expect(studio.locator('.vp-local-badge')).toBeVisible()
    await expect(studio.locator('.vp-local-badge')).toHaveText('No AI used to create this video. Rendered locally in your browser.')
    await page.setViewportSize({ width: 320, height: 900 })
    await expect(studio.locator('.vp-local-badge')).toBeVisible()
    expect(await studio.locator('.vp-local-badge').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  })

  test('landing drop zone blends the export into the dashboard and unlocks the Copilot downloads', async ({ page }, testInfo) => {
    const uploads: string[] = []
    page.on('request', (r) => {
      if (r.method() !== 'GET' && r.method() !== 'HEAD') uploads.push(`${r.method()} ${r.url()}`)
    })
    await mockNetwork(page, 'ok')
    await page.clock.install()
    await page.goto('./')

    const landing = page.getByTestId('landing-copilot')
    await expect(landing).toContainText('Add Local AI Usage')
    await landing.getByRole('button', { name: /Add Local AI Usage/ }).click()
    await landing.locator('input[type="file"]').setInputFiles(exportFile(2024))
    await expect(landing).toContainText('Copilot usage added', { timeout: 15_000 })
    await expect(landing).toContainText('It stays in this tab')

    await page.getByRole('textbox', { name: 'GitHub username' }).first().fill('monalisa')
    await page.getByRole('button', { name: /wrap up my year/i }).first().click()
    const extras = page.getByRole('dialog', { name: 'Want a fuller Wrapped?' })
    await expect(extras.getByRole('button', { name: 'Add PAT', exact: true })).toBeVisible()
    await expect(extras.getByRole('button', { name: 'Add AI usage' })).toHaveCount(0)
    await extras.getByRole('button', { name: 'Okay, continue' }).click()
    await expect(page).toHaveURL(/#\/u\/monalisa\?.*year=2024/, { timeout: 30_000 })
    await waitForMockedReport(page)

    // The dashboard chapter shows the per-surface split from the file.
    const section = page.locator('#section-copilot-cli')
    await section.scrollIntoViewIfNeeded()
    await expect(section.getByTestId('copilot-surfaces')).toBeVisible()

    // The video offers a Copilot-only cut.
    const video = page.locator('#section-video')
    await video.scrollIntoViewIfNeeded()
    const kinds = video.getByTestId('video-kind')
    await expect(kinds).toBeVisible()
    await expect(kinds.getByRole('radio', { name: 'Full year' })).toHaveAttribute('aria-checked', 'true')
    await kinds.getByRole('radio', { name: 'AI usage only' }).click()
    await expect(kinds.getByRole('radio', { name: 'AI usage only' })).toHaveAttribute('aria-checked', 'true')

    // The cards add a Copilot group with its own ZIP.
    const cards = page.locator('#section-cards')
    await cards.scrollIntoViewIfNeeded()
    const group = cards.getByTestId('copilot-cards')
    await expect(group).toBeVisible({ timeout: 30_000 })
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 180_000 }), group.getByTestId('copilot-zip').click()])
    expect(download.suggestedFilename()).toMatch(/^github-wrapped-2024-monalisa-copilot\.zip$/i)
    const zipPath = testInfo.outputPath(download.suggestedFilename())
    await download.saveAs(zipPath)
    const names = Object.keys(unzipSync(new Uint8Array(readFileSync(zipPath)))).map((n) => n.toLowerCase())
    for (const kind of ['copilot', 'copilot-models', 'copilot-cli']) {
      for (const size of ['landscape', 'square', 'portrait', 'story']) {
        expect(names, `${kind} ${size}`).toContain(`github-wrapped-2024-monalisa-${kind}-${size}-pearl.png`)
      }
    }
    expect(names.every((n) => n.endsWith('.png'))).toBe(true)
    expect(uploads).toEqual([])
  })

  test('the offline save never contains the Copilot export', async ({ page }, testInfo) => {
    await mockNetwork(page, 'ok')
    await page.goto('./#/demo')
    const section = page.locator('#section-copilot-cli')
    await expect(section).toBeAttached({ timeout: 30_000 })
    await section.scrollIntoViewIfNeeded()
    await section.getByRole('button', { name: 'Try an example' }).click()
    await expect(section.getByTestId('copilot-surfaces')).toBeVisible()

    const share = page.locator('#section-share')
    await share.scrollIntoViewIfNeeded()
    const button = page.getByTestId('offline-save-button')
    await expect(button).toBeVisible({ timeout: 30_000 })
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 180_000 }), button.click()])
    const zipPath = testInfo.outputPath(download.suggestedFilename())
    await download.saveAs(zipPath)

    const entries = unzipSync(new Uint8Array(readFileSync(zipPath)))
    const names = Object.keys(entries)
    expect(names).toContain('wrapped.json')
    expect(names.some((n) => /copilot-(models|app|cli|vscode)|copilot-usage/.test(n))).toBe(false)
    const wrapped = text(entries['wrapped.json']!)
    expect(wrapped).not.toContain('localCopilot')
    expect(wrapped).not.toContain('github-wrapped.copilot')
  })
})
