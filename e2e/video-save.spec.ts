import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { mockNetwork, showRepoChapter } from './qa-mock.mjs'

// Saving a video starts with the browser's Save dialog, straight from the click, with no preview step. The dialog is a
// stand-in here (no browser can answer a real one headlessly): it records what it was asked, and `behavior` decides
// whether a file is chosen or the dialog fails at once, as it does when blocked or when there is no display for it.
const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
const demo = './#/repo/octocat/Hello-World?year=2024&demo=1'
const videoName = /^github-flashback-2024-octocat-hello-world-repo-recap-(landscape|square|vertical)\.(mp4|webm)$/

interface SaveDialog {
  asked: { suggestedName: string; startIn?: string }[]
  removed: number
}

async function stubSaveDialog(page: Page, behavior: 'choose' | 'blocked') {
  await page.addInitScript((mode) => {
    const dialog = { asked: [] as unknown[], removed: 0 }
    Object.assign(window, {
      saveDialog: dialog,
      showSaveFilePicker: async (options: { suggestedName: string }) => {
        dialog.asked.push(options)
        if (mode === 'blocked') throw new DOMException('The user aborted a request.', 'AbortError')
        return {
          name: options.suggestedName,
          getFile: async () => new File([], options.suggestedName),
          remove: async () => {
            dialog.removed++
          },
          createWritable: async () => ({ write: async () => {}, close: async () => {}, abort: async () => {} }),
        }
      },
    })
  }, behavior)
}

const saveDialog = (page: Page) => page.evaluate(() => (window as unknown as { saveDialog: SaveDialog }).saveDialog)

test.describe('saving the video', () => {
  test.use({ reducedMotion: 'reduce' })

  test('the studio opens the Save dialog from the click, shows no preview, and tidies up a cancelled save', async ({ page }) => {
    await mockNetwork(page)
    await stubSaveDialog(page, 'choose')
    await page.goto(demo)
    await showRepoChapter(page, 'Video')
    const panel = page.getByTestId('video-panel')
    const download = panel.getByRole('button', { name: /^Download (MP4|WebM)$/ })
    await expect(download).toBeEnabled()
    await download.click()
    await expect(panel.getByRole('progressbar', { name: 'Export progress' })).toBeVisible()
    const { asked } = await saveDialog(page)
    expect(asked).toHaveLength(1)
    expect(asked[0].suggestedName).toMatch(videoName)
    expect(asked[0].startIn).toBe('downloads')
    await expect(panel.locator('video, a[download]')).toHaveCount(0)
    await panel.getByRole('button', { name: 'Cancel export' }).click()
    await expect(download).toBeEnabled()
    await expect.poll(async () => (await saveDialog(page)).removed).toBe(1)
    await expect(panel.getByRole('alert')).toHaveCount(0)
  })

  test('a Save dialog that cannot open still leads to the video, as a normal download', async ({ page }) => {
    await mockNetwork(page)
    await stubSaveDialog(page, 'blocked')
    await page.goto(demo)
    await showRepoChapter(page, 'Video')
    const panel = page.getByTestId('video-panel')
    await expect(panel.getByRole('button', { name: /^Download (MP4|WebM)$/ })).toBeEnabled()
    await panel.getByRole('button', { name: /^Download (MP4|WebM)$/ }).click()
    // Rendering starts only once the dialog is known not to be coming.
    await expect(panel.getByRole('progressbar', { name: 'Export progress' })).toBeVisible()
    await panel.getByRole('button', { name: 'Cancel export' }).click()
    await expect(panel.getByRole('alert')).toHaveCount(0)
    expect((await saveDialog(page)).removed).toBe(0)
  })

  test('the full-screen video ends with a download, which opens the Save dialog and passes axe while it renders', async ({ page }) => {
    await mockNetwork(page)
    await stubSaveDialog(page, 'choose')
    await page.goto(demo)
    await showRepoChapter(page, 'Video')
    await page.locator('#section-video').getByRole('button', { name: 'Play recap full screen' }).click()
    const theater = page.getByRole('dialog', { name: /Repo Flashback recap/ })
    await theater.getByRole('button', { name: 'Play recap', exact: true }).click()
    await theater.getByRole('slider', { name: 'Seek video' }).focus()
    await page.keyboard.press('End')
    await expect(theater.getByRole('button', { name: 'Go to stats' })).toBeFocused()
    const download = theater.getByRole('button', { name: /^Download (MP4|WebM)$/ })
    await expect(download).toBeEnabled()
    await expect(theater.getByRole('button')).toHaveCount(2)
    expect((await new AxeBuilder({ page }).include('[data-testid="video-theater"]').withTags(tags).analyze()).violations).toEqual([])

    await download.click()
    await expect(theater.getByRole('progressbar', { name: 'Export progress' })).toBeVisible()
    expect((await saveDialog(page)).asked.map((request) => request.suggestedName)).toEqual([expect.stringMatching(videoName)])
    expect((await new AxeBuilder({ page }).include('[data-testid="video-theater"]').withTags(tags).analyze()).violations).toEqual([])

    await theater.getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(download).toBeEnabled()
    await expect.poll(async () => (await saveDialog(page)).removed).toBe(1)
    await theater.getByRole('button', { name: 'Go to stats' }).click()
    await expect(theater).toHaveCount(0)
  })
})
