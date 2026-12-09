import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { mockNetwork } from './qa-mock.mjs'

test('previews both profile photos and waits for account validation before comparing', async ({ page }, testInfo) => {
  const calls: string[] = []
  await mockNetwork(page, 'ok', { log: calls })
  let release!: () => void
  const secondAccount = new Promise<void>((resolve) => { release = resolve })
  await page.route(/^https:\/\/api\.github\.com\/users\/[^/?]+$/, async (route) => {
    const login = new URL(route.request().url()).pathname.split('/').at(-1)!
    calls.push(`/users/${login}`)
    if (login === 'hubot') await secondAccount
    await route.fulfill({
      json: {
        login, id: login === 'octocat' ? 1 : 2, type: 'User',
        name: login === 'octocat' ? 'The Octocat' : 'Hubot',
        avatar_url: `https://avatars.githubusercontent.com/${login}`,
      },
    })
  })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('./#/compare?year=2024')
  const form = page.getByRole('form', { name: 'Compare two GitHub users' })
  const button = form.getByRole('button', { name: 'Compare', exact: true })
  await page.getByRole('textbox', { name: 'First username' }).fill('https://github.com/octocat')
  await page.getByRole('textbox', { name: 'Second username' }).fill('@hubot')
  await expect(form.locator('.wr-cmp-account')).toHaveCount(1)
  await expect(form).toContainText('Checking @hubot')
  await expect(button).toBeDisabled()
  await page.getByRole('textbox', { name: 'Second username' }).press('Enter')
  await expect(page).toHaveURL(/#\/compare\?year=2024$/)
  release()

  await expect(form.getByText('Account verified', { exact: true })).toHaveCount(2)
  await expect(button).toBeEnabled()
  await expect.poll(() => form.locator('.wr-cmp-account img').evaluateAll((images) =>
    images.length === 2 && images.every((image) => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0),
  )).toBe(true)
  expect(calls.sort()).toEqual(['/users/hubot', '/users/octocat'])
  expect((await new AxeBuilder({ page }).include('.wr-cmp-form').analyze()).violations).toEqual([])
  await form.screenshot({ path: testInfo.outputPath('compare-accounts-desktop.png'), animations: 'disabled' })
  await page.setViewportSize({ width: 320, height: 900 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await form.screenshot({ path: testInfo.outputPath('compare-accounts-mobile.png'), animations: 'disabled' })
  await button.click()
  await expect(page).toHaveURL(/#\/compare\/octocat\/hubot\?year=2024$/)
})

test('missing accounts and organizations stay in the form until corrected', async ({ page }) => {
  await mockNetwork(page)
  await page.route(/^https:\/\/api\.github\.com\/users\/[^/?]+$/, async (route) => {
    const login = new URL(route.request().url()).pathname.split('/').at(-1)!
    await route.fulfill({
      status: login === 'missing' ? 404 : 200,
      json: login === 'missing' ? { message: 'Not Found' } : {
        login, id: login === 'octocat' ? 1 : 2, type: login === 'github' ? 'Organization' : 'User',
        avatar_url: `https://avatars.githubusercontent.com/${login}`,
      },
    })
  })
  await page.goto('./#/compare?year=2024')
  const form = page.getByRole('form', { name: 'Compare two GitHub users' })
  const second = page.getByRole('textbox', { name: 'Second username' })
  const button = form.getByRole('button', { name: 'Compare', exact: true })
  await page.getByRole('textbox', { name: 'First username' }).fill('octocat')
  await second.fill('missing')
  await expect(form).toContainText('find @missing')
  await expect(second).toHaveAttribute('aria-invalid', 'true')
  await expect(button).toBeDisabled()
  await second.fill('github')
  await expect(form).toContainText('@github is an organization')
  await expect(button).toBeDisabled()
  await second.fill('hubot')
  await expect(form.getByText('Account verified', { exact: true })).toHaveCount(2)
  await expect(second).not.toHaveAttribute('aria-invalid')
  await expect(button).toBeEnabled()
})
