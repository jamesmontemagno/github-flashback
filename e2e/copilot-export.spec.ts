import AxeBuilder from '@axe-core/playwright'
import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { unzipSync } from 'fflate'
import { buildExampleExport } from '../src/copilotCli/fixture.ts'
import { mockNetwork, showChapter, waitForMockedReport } from './qa-mock.mjs'

// The Copilot export (app + CLI + VS Code): landing drop zone, blending, and the Copilot-only downloads. The export is
// generated in the test and every network call is mocked or blocked, so nothing leaves the machine.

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

  test('the AI usage entry provides export instructions and responsive import controls', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async (value: string) => { (window as Window & { copiedText?: string }).copiedText = value } },
      })
    })
    await page.goto('./#/')
    await page.getByRole('radio', { name: 'AI usage' }).click()
    const intake = page.locator('.wr-cli-intake')
    await expect(intake.getByRole('button', { name: 'Choose usage files' })).toBeVisible()
    await intake.getByRole('heading', { name: 'Export your usage' }).click()
    const instructions = intake.locator('.wr-cli-instructions')
    await page.getByRole('combobox', { name: 'Year', exact: true }).selectOption('2024')
    await expect(instructions).toBeVisible()
    const method = instructions.getByRole('combobox', { name: 'Export method' })
    const script = 'https://raw.githubusercontent.com/jamesmontemagno/github-flashback/main/scripts/export-copilot-usage.mjs'
    const command = instructions.getByRole('region', { name: 'Export command' })
    await expect(instructions.getByRole('link', { name: /Review the export script/ })).toHaveAttribute('href', script)
    await expect(command).toContainText(`Invoke-WebRequest -Uri '${script}'`)
    await expect(command).toContainText('--year 2024')
    await method.selectOption('bash')
    await expect(command).toContainText(`curl -fsSLO ${script}`)
    await method.selectOption('prompt')
    await expect(instructions.getByRole('link', { name: /Read the prompt/ })).toHaveAttribute('href',
      'https://github.com/jamesmontemagno/github-flashback/blob/main/prompts/export-agent-usage.md')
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
  })

  test('AI usage entry supports choosing a year and opens imported agent files as their own report', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('./#/copilot?year=2024')
    await expect(page.getByRole('heading', { name: 'AI usage on rewind.' })).toBeVisible()
    const year = page.getByRole('combobox', { name: 'Year', exact: true })
    await expect(year).toHaveValue('2024')
    await year.selectOption('2025')
    const intake = page.locator('.wr-cli-intake')
    await intake.getByRole('heading', { name: 'Export your usage' }).click()
    const instructions = intake.locator('.wr-cli-instructions')
    await instructions.getByRole('combobox', { name: 'Export method' }).selectOption('prompt')
    await expect(instructions.getByText(/paste it into the agent's chat/i)).toBeVisible()
    await expect(instructions.getByText(/Copilot app and CLI share history/i)).toBeVisible()
    await expect(instructions.getByText('agent-usage.<tool>.jsonl')).toBeVisible()
    await expect(instructions.locator('.wr-cli-prompt__steps')).toHaveCSS('list-style-type', 'decimal')
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 900 })
      expect(await intake.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      await expect(instructions.getByRole('button', { name: 'Copy prompt' })).toBeVisible()
    }
    const accessibility = await new AxeBuilder({ page })
      .include('.wr-cli')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze()
    expect(accessibility.violations).toEqual([])

    await intake.locator('input[type="file"]').first().setInputFiles([agentFile('claude-code', 2025), agentFile('codex', 2025)])
    await expect(page).toHaveURL(/#\/copilot\/report\?year=2025$/)
    await expect(page.getByTestId('report-ready')).toContainText('Your Flashback is ready')
    await page.getByRole('button', { name: 'Press play', exact: true }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your AI usage, 2025 Flashback')
    await expect(page.locator('.rp-facts')).toContainText('Claude Code')
    await showChapter(page, 'Models', 'AI usage Flashback chapters')
    const surfaces = page.getByTestId('copilot-surfaces')
    await expect(surfaces).toContainText('Claude Code')
    await expect(surfaces).toContainText('Codex')
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 900 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    }

    await page.locator('.rp-more input[type="file"]').setInputFiles([exportFile(2025), agentFile('codex', 2025)])
    await expect(page.locator('.rp-more .wr-cli-errors')).toContainText('Load copilot-usage.json on its own')
    await expect(surfaces).toContainText('Claude Code')
  })

  test('the AI chapter keeps GitHub Copilot and local AI usage distinct', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.goto('./#/demo')
    await showChapter(page, 'AI')
    await expect(page.locator('#section-copilot')).toBeVisible()
    await expect(page.locator('#section-copilot-cli')).toBeVisible()
    await expect(page.locator('#section-copilot')).toContainText('Copilot')
    await expect(page.locator('#section-copilot-cli')).toContainText('usage')
  })

  test('the completed report highlights local video creation without AI', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.goto('./#/demo')
    await showChapter(page, 'Video')
    const studio = page.getByTestId('video-panel')
    await expect(studio.locator('.vp-local-badge')).toBeVisible()
    await expect(studio.locator('.vp-local-badge')).toHaveText('No AI used to create this video. Rendered locally in your browser.')
    await page.setViewportSize({ width: 320, height: 900 })
    await expect(studio.locator('.vp-local-badge')).toBeVisible()
    expect(await studio.locator('.vp-local-badge').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  })

  test('the profile flow blends a local export into the dashboard and Copilot downloads', async ({ page }, testInfo) => {
    const uploads: string[] = []
    page.on('request', (r) => {
      if (r.method() === 'GET' || r.method() === 'HEAD') return
      // Signed-in profile reads use POST for GraphQL, never for the local export.
      if (r.method() === 'POST' && r.url() === 'https://api.github.com/graphql') {
        const body = r.postDataJSON()
        if (/^query\b/.test(body.query) && !/github-wrapped\.copilot|"surfaces"|"turns"/.test(r.postData() ?? '')) return
      }
      uploads.push(`${r.method()} ${r.url()}`)
    })
    await mockNetwork(page, 'ok')
    await page.clock.install()
    await page.goto('./harness/signed-in.html')
    await page.getByRole('combobox', { name: 'Year', exact: true }).selectOption('2024')
    await page.getByRole('textbox', { name: 'GitHub username' }).fill('monalisa')
    await page.getByRole('button', { name: 'Start my flashback' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Add AI usage' }).click()
    const landing = page.getByTestId('landing-copilot')
    await landing.locator('input[type="file"]').setInputFiles(exportFile(2024))
    await expect(landing).toContainText('usage added', { timeout: 15_000 })
    await expect(landing).toContainText('Not saved anywhere')
    await page.getByRole('button', { name: 'Start my flashback' }).click()
    await expect(page).toHaveURL(/#\/u\/monalisa\?.*year=2024/, { timeout: 30_000 })
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await waitForMockedReport(page, '[data-testid="report-ready"]')
    await page.getByRole('button', { name: 'View stats instead' }).click()

    // The dashboard chapter shows the per-surface split from the file.
    await showChapter(page, 'AI')
    const section = page.locator('#section-copilot-cli')
    await section.scrollIntoViewIfNeeded()
    await expect(section.getByTestId('copilot-surfaces')).toBeVisible()

    // The video offers a Copilot-only cut.
    await showChapter(page, 'Video')
    const video = page.locator('#section-video')
    await video.scrollIntoViewIfNeeded()
    const kinds = video.getByTestId('video-kind')
    await expect(kinds).toBeVisible()
    await expect(kinds.getByRole('radio', { name: 'Full year' })).toHaveAttribute('aria-checked', 'true')
    await kinds.getByRole('radio', { name: 'AI usage only' }).click()
    await expect(kinds.getByRole('radio', { name: 'AI usage only' })).toHaveAttribute('aria-checked', 'true')

    // The cards add a Copilot group with its own ZIP.
    await showChapter(page, 'Share')
    const cards = page.locator('#section-cards')
    await cards.scrollIntoViewIfNeeded()
    const gallery = cards.getByTestId('cards-gallery')
    await expect(gallery).toBeVisible({ timeout: 30_000 })
    await expect(gallery.getByRole('radio', { name: 'Sunset' })).toBeChecked()
    const [main] = await Promise.all([page.waitForEvent('download'), gallery.getByRole('button', { name: 'Download all cards (ZIP)' }).click()])
    expect(main.suggestedFilename().toLowerCase()).toBe('github-flashback-2024-monalisa-landscape-sunset.zip')
    const mainNames = Object.keys(unzipSync(readFileSync(await main.path())))
    expect(mainNames).toContain('github-flashback-2024-monalisa-summary-landscape-sunset.png')
    expect(mainNames.some((name) => /-copilot-(app|cli|vscode|models)-/.test(name))).toBe(false)
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 180_000 }), gallery.getByTestId('copilot-zip').click()])
    expect(download.suggestedFilename()).toMatch(/^github-flashback-2024-monalisa-copilot\.zip$/i)
    const zipPath = testInfo.outputPath(download.suggestedFilename())
    await download.saveAs(zipPath)
    const names = Object.keys(unzipSync(new Uint8Array(readFileSync(zipPath)))).map((n) => n.toLowerCase())
    for (const kind of ['copilot', 'copilot-models', 'copilot-cli']) {
      for (const size of ['landscape', 'square', 'portrait', 'story']) {
        expect(names, `${kind} ${size}`).toContain(`github-flashback-2024-monalisa-${kind}-${size}-pearl.png`)
      }
    }
    expect(names.every((n) => n.endsWith('.png'))).toBe(true)
    expect(uploads).toEqual([])
  })

})
