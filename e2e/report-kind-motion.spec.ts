import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { mockNetwork } from './qa-mock.mjs'

test('report artwork follows selection, hover, pause, and reduced motion', async ({ page }) => {
  await mockNetwork(page, 'ok')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('./')
  const picker = page.locator('.fb-kind-picker')
  const radios = picker.getByRole('radio')
  const animations = (index: number) => radios.nth(index).locator('.fb-kind__art').evaluate((art) =>
    art.getAnimations({ subtree: true }).filter((animation) => animation.playState === 'running').length,
  )

  await expect.poll(() => animations(0)).toBeGreaterThan(0)
  expect(await animations(1)).toBe(0)
  for (const index of [1, 2, 3]) {
    await radios.nth(index).hover()
    await expect.poll(() => animations(index)).toBeGreaterThan(0)
  }
  await radios.nth(1).click()
  await page.mouse.move(0, 0)
  await expect.poll(() => animations(0)).toBe(0)
  await expect.poll(() => animations(1)).toBeGreaterThan(0)

  await picker.getByRole('button', { name: 'Pause animations' }).click()
  expect(await animations(1)).toBe(0)
  await radios.nth(2).hover()
  expect(await animations(2)).toBe(0)
  await picker.getByRole('button', { name: 'Play animations' }).click()
  await expect.poll(() => animations(1)).toBeGreaterThan(0)

  const { violations } = await new AxeBuilder({ page }).include('.fb-kind-picker').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  expect(violations.map((violation) => violation.id)).toEqual([])

  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    expect(await picker.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
  }

  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await expect(picker).toHaveAttribute('data-motion-paused', 'true')
  expect(await animations(1)).toBe(0)
  await picker.scrollIntoViewIfNeeded()
  await expect.poll(() => animations(1)).toBeGreaterThan(0)

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(picker.getByRole('button', { name: /animations/ })).toHaveCount(0)
  expect(await animations(1)).toBe(0)
  await radios.nth(3).hover()
  expect(await animations(3)).toBe(0)
})
