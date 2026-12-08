import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { mockNetwork } from './qa-mock.mjs'

// Brand-guidance gate: every primary Primer Brand surface stays free of WCAG 2.2 AA violations.
const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

const pages: Array<[name: string, path: string]> = [
  ['landing', './'],
  ['about', './#/about'],
  ['demo dashboard', './#/demo'],
  ['repo start', './#/repo'],
  ['compare start', './#/compare'],
  ['AI usage start', './#/copilot'],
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
})
