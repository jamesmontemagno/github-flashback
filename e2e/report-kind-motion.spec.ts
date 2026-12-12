import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Locator } from '@playwright/test'
import { mockNetwork } from './qa-mock.mjs'

test('report artwork plays once on hover or selection and respects reduced motion', async ({ page }) => {
  await mockNetwork(page, 'ok')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('./', { waitUntil: 'domcontentloaded' })
  const picker = page.getByRole('radiogroup', { name: '1. Choose a Flashback' })
  const profile = picker.getByRole('radio', { name: 'Developer profile' })
  const compare = picker.getByRole('radio', { name: 'Head to head' })
  const repo = picker.getByRole('radio', { name: 'Repository' })
  const ai = picker.getByRole('radio', { name: 'AI usage' })
  const animations = (radio: Locator) => radio.locator('.fb-kind__art').evaluate((art) =>
    art.getAnimations({ subtree: true }).length,
  )
  const drawing = (radio: Locator) => radio.locator('.fb-kind__trace').evaluateAll((traces) =>
    traces.map((trace) => Number.parseFloat(getComputedStyle(trace).strokeDashoffset) > 0),
  )

  await expect.poll(() => animations(profile)).toBeGreaterThan(0)
  await expect(page.getByRole('button', { name: /^(Pause|Play) animations$/ })).toHaveCount(0)
  expect(await drawing(compare)).toEqual([false, false])
  await compare.hover()
  await expect.poll(() => drawing(compare)).toEqual([true, true])
  await expect.poll(() => animations(compare)).toBe(0)

  await page.mouse.move(0, 0)
  await compare.press('ArrowRight')
  await expect(repo).toBeChecked()
  await expect.poll(() => drawing(repo)).toEqual([true])
  await expect(repo.locator('.fb-kind__branch')).not.toHaveCSS('clip-path', 'none')
  await expect.poll(() => animations(repo)).toBe(0)

  await ai.hover()
  await expect.poll(() => animations(ai)).toBeGreaterThan(0)
  await page.mouse.move(0, 0)
  const { violations } = await new AxeBuilder({ page }).include('.fb-kinds').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  expect(violations.map((violation) => violation.id)).toEqual([])

  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    expect(await picker.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
  }

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await compare.hover()
  expect(await drawing(compare)).toEqual([false, false])
  expect(await animations(compare)).toBe(0)
  expect(await animations(repo)).toBe(0)
})
