import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { unzipSync } from 'fflate'
import { buildExampleExport } from '../src/copilotCli/fixture.ts'
import { mockNetwork } from './qa-mock.mjs'

// The Copilot export (app + CLI + VS Code): landing drop zone, blending, and the Copilot-only downloads. The export is
// generated in the test and every network call is mocked or blocked, so nothing leaves the machine.

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes)

const exportFile = (year: number) => ({
  name: 'copilot-usage.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(buildExampleExport(year))),
})

test.describe('copilot export', () => {
  test.describe.configure({ timeout: 240_000 })

  test('shows export instructions as soon as the landing panel opens', async ({ page }) => {
    await mockNetwork(page, 'ok')
    await page.goto('./')

    const landing = page.getByTestId('landing-copilot')
    const toggle = landing.getByRole('button', { name: /Use Copilot, Claude Code/ })
    const instructions = landing.getByRole('region', { name: 'How do I make the file?' })
    await expect(instructions).toBeHidden()
    await toggle.click()
    await expect(instructions).toBeVisible()
    await expect(instructions.locator('details')).toHaveCount(0)
    await expect(instructions.getByRole('region', { name: 'Export command' })).toBeVisible()
    await instructions.getByRole('button', { name: 'Windows PowerShell' }).click()
    await expect(instructions.getByRole('region', { name: 'Export command' })).toContainText('irm ')
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 900 })
      await expect(instructions).toBeVisible()
      expect(await instructions.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    }
    await toggle.click()
    await expect(instructions).toBeHidden()
  })

  test('landing drop zone blends the export into the dashboard and unlocks the Copilot downloads', async ({ page }, testInfo) => {
    const uploads: string[] = []
    page.on('request', (r) => {
      if (r.method() !== 'GET' && r.method() !== 'HEAD') uploads.push(`${r.method()} ${r.url()}`)
    })
    await mockNetwork(page, 'ok')
    await page.goto('./')

    const landing = page.getByTestId('landing-copilot')
    await expect(landing).toContainText('Use Copilot, Claude Code, Codex or another agent?')
    await landing.getByRole('button', { name: /Use Copilot, Claude Code/ }).click()
    await landing.locator('input[type="file"]').setInputFiles(exportFile(2024))
    await expect(landing).toContainText('Copilot usage added', { timeout: 15_000 })
    await expect(landing).toContainText('It stays in this tab')

    await page.getByRole('textbox', { name: 'GitHub username' }).first().fill('monalisa')
    await page.getByRole('button', { name: /unwrap my year/i }).first().click()
    const extras = page.getByRole('dialog', { name: 'Want a fuller Wrapped?' })
    await expect(extras.getByRole('button', { name: 'Add PAT', exact: true })).toBeVisible()
    await expect(extras.getByRole('button', { name: 'Add AI usage' })).toHaveCount(0)
    await extras.getByRole('button', { name: 'Okay, continue' }).click()
    await expect(page).toHaveURL(/#\/u\/monalisa\?.*year=2024/, { timeout: 30_000 })
    await expect(page.locator('#section-numbers')).toBeAttached({ timeout: 90_000 })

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
