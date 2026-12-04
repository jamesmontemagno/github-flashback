import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, test } from '@playwright/test'
import { unzipSync } from 'fflate'

// "Save for offline" and "Open a saved Wrapped". Everything runs from the demo profile, so no request leaves the machine.

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes)

interface Saved {
  zipPath: string
  siteDir: string
  entries: Record<string, Uint8Array>
}

test.describe('save for offline and open a saved Wrapped', () => {
  test.describe.configure({ mode: 'serial', timeout: 240_000 })

  let saved: Saved

  test('demo dashboard saves a ZIP with the page, data and every card', async ({ page }, testInfo) => {
    await page.goto('./#/demo')
    const section = page.locator('#section-share')
    await expect(section).toBeAttached({ timeout: 30_000 })
    await section.scrollIntoViewIfNeeded()

    const button = page.getByTestId('offline-save-button')
    await expect(button).toBeVisible({ timeout: 30_000 })
    // The privacy note is on screen before anything is downloaded, and no video is in play yet.
    await expect(page.getByTestId('offline-save')).toContainText('share it carefully')
    await expect(page.getByTestId('offline-save')).toContainText('Render the video first')

    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 180_000 }), button.click()])
    expect(download.suggestedFilename()).toMatch(/^github-wrapped-\d{4}-[a-z0-9-]+-offline\.zip$/i)
    await expect(page.getByTestId('offline-status')).toContainText('Saved github-wrapped-')
    await expect(page.getByTestId('offline-error')).toHaveCount(0)

    const zipPath = testInfo.outputPath('bundle', download.suggestedFilename())
    mkdirSync(dirname(zipPath), { recursive: true })
    await download.saveAs(zipPath)
    const entries = unzipSync(new Uint8Array(readFileSync(zipPath)))
    const names = Object.keys(entries)

    expect(names).toEqual(expect.arrayContaining(['index.html', 'wrapped.json', 'README.txt']))
    expect(names.some((n) => n.startsWith('video.'))).toBe(false)
    for (const size of ['landscape', 'square', 'portrait', 'story']) {
      expect(names.filter((n) => new RegExp(`^images/${size}-\\d{2}-[a-z-]+\\.png$`).test(n)).length).toBeGreaterThan(3)
    }
    expect(names.some((n) => n === 'images/landscape-01-summary.png' || /^images\/landscape-01-/.test(n))).toBe(true)
    for (const name of names.filter((n) => n.endsWith('.png'))) {
      expect(Array.from(entries[name]!.slice(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47])
    }

    const envelope = JSON.parse(text(entries['wrapped.json']!)) as {
      app: string
      format: number
      savedAt: string
      siteUrl: string
      stats: { username: string; year: number; profile: { name: string | null; login: string } }
    }
    expect(envelope.app).toBe('github-wrapped')
    expect(envelope.format).toBe(1)
    expect(Number.isNaN(Date.parse(envelope.savedAt))).toBe(false)
    expect(envelope.siteUrl).toMatch(/^https?:\/\//)
    expect(JSON.stringify(envelope)).not.toMatch(/ghp_|github_pat_|"token"/)

    const siteDir = testInfo.outputPath('site')
    for (const [name, bytes] of Object.entries(entries)) {
      const target = join(siteDir, ...name.split('/'))
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, bytes)
    }
    saved = { zipPath, siteDir, entries }
  })

  test('the saved ZIP opens the interactive dashboard with a saved banner and no network', async ({ page }, testInfo) => {
    const api: string[] = []
    await page.route(/^https:\/\/(api\.github\.com|github-contributions-api\.jogruber\.de)\//, (route) => {
      api.push(route.request().url())
      return route.abort()
    })
    const envelope = JSON.parse(text(saved.entries['wrapped.json']!)) as { stats: { username: string; year: number } }

    await page.goto('./')
    await expect(page.getByTestId('open-saved-button')).toBeVisible({ timeout: 30_000 })
    await page.getByTestId('open-saved-input').setInputFiles(saved.zipPath)

    await expect(page).toHaveURL(/#\/saved$/)
    const banner = page.getByTestId('saved-banner')
    await expect(banner).toBeVisible({ timeout: 30_000 })
    await expect(banner).toContainText('Saved copy from')
    await expect(page.getByRole('heading', { level: 1 })).toContainText(String(envelope.stats.year))
    await expect(page.locator('#section-calendar')).toBeAttached()
    // A saved copy has no live controls: no year picker, no token panel.
    await expect(page.locator('#dash-year')).toHaveCount(0)
    await expect(page.getByText('Try it with my token')).toHaveCount(0)
    await page.screenshot({ path: testInfo.outputPath('saved-dashboard.png'), fullPage: false })

    // It can be saved again from the saved copy (the share panel loads once scrolled into view).
    await page.locator('#section-share').scrollIntoViewIfNeeded()
    await expect(page.getByTestId('offline-save-button')).toBeVisible({ timeout: 30_000 })

    // Nothing was written to the shared Wrapped cache for the imported copy.
    const cached = await page.evaluate(() => {
      const keys: string[] = []
      for (let i = 0; i < localStorage.length; i += 1) keys.push(localStorage.key(i) ?? '')
      return keys.filter((k) => /wrapped/i.test(k) && /(stats|cache|result)/i.test(k))
    })
    expect(cached).toEqual([])

    // Reloading forgets the file and asks for it again instead of showing an error.
    await page.reload()
    await expect(page.getByTestId('saved-empty')).toBeVisible({ timeout: 30_000 })
    await expect(page.getByTestId('saved-empty')).toContainText('Open your saved file again')
    await page.getByTestId('open-saved-input').setInputFiles(saved.zipPath)
    await expect(page.getByTestId('saved-banner')).toBeVisible({ timeout: 30_000 })

    expect(api).toEqual([])
  })

  test('a wrapped.json on its own opens too, and a file that is not a Wrapped is refused kindly', async ({ page }, testInfo) => {
    const jsonPath = testInfo.outputPath('wrapped.json')
    writeFileSync(jsonPath, saved.entries['wrapped.json']!)
    const wrongPath = testInfo.outputPath('not-wrapped.json')
    writeFileSync(wrongPath, JSON.stringify({ hello: 'world' }))

    await page.goto('./')
    const input = page.getByTestId('open-saved-input')
    await input.setInputFiles(wrongPath)
    await expect(page.getByTestId('open-saved-error')).toContainText('does not look like a GitHub Wrapped')
    await expect(page).not.toHaveURL(/#\/saved/)

    await input.setInputFiles(jsonPath)
    await expect(page).toHaveURL(/#\/saved$/)
    await expect(page.getByTestId('saved-banner')).toBeVisible({ timeout: 30_000 })
  })

  test('index.html works straight from disk: renders, makes no requests and logs no errors', async ({ page }, testInfo) => {
    const requests: string[] = []
    const problems: string[] = []
    page.on('request', (request) => requests.push(request.url()))
    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning') problems.push(`${message.type()}: ${message.text()}`)
    })
    page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`))

    const envelope = JSON.parse(text(saved.entries['wrapped.json']!)) as {
      stats: { username: string; year: number; profile: { name: string | null; login: string } }
    }
    const url = pathToFileURL(join(saved.siteDir, 'index.html')).href
    await page.goto(url)

    const display = envelope.stats.profile.name?.trim() || envelope.stats.profile.login
    await expect(page.getByRole('heading', { level: 1 })).toContainText(display)
    await expect(page.getByRole('heading', { level: 1 })).toContainText(String(envelope.stats.year))
    for (const landmark of ['banner', 'main', 'contentinfo']) {
      await expect(page.getByRole(landmark as 'banner')).toHaveCount(1)
    }
    await expect(page.locator('svg#heatmap rect')).not.toHaveCount(0)
    await expect(page.getByText(/GitHub Wrapped/).last()).toBeVisible()

    // Card images load from the relative images/ folder. The gallery groups are collapsible and the
    // images are lazy, so open every group and scroll each image into view before checking it.
    await page.locator('details.gal').evaluateAll((all) => all.forEach((el) => ((el as HTMLDetailsElement).open = true)))
    const images = page.locator('main figure img')
    const count = await images.count()
    expect(count).toBeGreaterThan(3)
    for (let i = 0; i < count; i += 1) {
      const image = images.nth(i)
      await image.scrollIntoViewIfNeeded()
      await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0)
    }
    const link = page.locator('main figure a[download]').first()
    await expect(link).toHaveAttribute('href', /^images\/[a-z]+-\d{2}-[a-z-]+\.png$/)

    expect(requests.filter((r) => !/^(file|data|blob):/.test(r))).toEqual([])
    expect(problems).toEqual([])
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: testInfo.outputPath('offline-viewer.png'), fullPage: true })
  })
})
