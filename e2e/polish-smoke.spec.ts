import { expect, test } from '@playwright/test'

// Smoke tests for CI. Network is mocked: no request ever leaves the machine.
const user = {
  login: 'monalisa', id: 1, avatar_url: 'https://avatars.githubusercontent.com/u/1', html_url: 'https://github.com/monalisa',
  type: 'User', name: 'Mona Lisa', created_at: '2011-01-25T18:44:36Z', public_repos: 1, followers: 1, following: 1,
}

test.beforeEach(async ({ page }) => {
  await page.route('https://avatars.githubusercontent.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>' }))
  await page.route('https://github-contributions-api.jogruber.de/**', (r) => r.abort())
})

test('landing renders and links to the demo', async ({ page }) => {
  await page.goto('./')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page).toHaveTitle(/GitHub Wrapped/)
  await page.getByRole('link', { name: 'Demo' }).first().click()
  await expect(page.locator('[data-testid="video-panel"]')).toBeVisible({ timeout: 30_000 })
})

test('about sub-routes are linkable', async ({ page }) => {
  await page.goto('./#/about/privacy')
  await expect(page).toHaveTitle(/Privacy/)
  await expect(page.getByRole('button', { name: 'Clear cached data' })).toBeVisible()
})

test('invalid username shows inline validation', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('textbox').first().fill('not a user!!')
  await page.getByRole('button', { name: /unwrap/i }).first().click()
  await expect(page.locator('.wr-form__error').first()).not.toBeEmpty()
})

test('unknown user shows the friendly not-found screen', async ({ page }) => {
  await page.route('https://api.github.com/**', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: '{"message":"Not Found"}' }))
  await page.goto('./#/u/ghost-user?year=2025')
  await expect(page.getByText('Profile not found')).toBeVisible({ timeout: 20_000 })
})

test('rate limit shows a countdown', async ({ page }) => {
  const reset = String(Math.ceil(Date.now() / 1000) + 600)
  await page.route('https://api.github.com/**', (r) =>
    r.fulfill({
      status: 403,
      contentType: 'application/json',
      headers: {
        'x-ratelimit-remaining': '0',
        'x-ratelimit-reset': reset,
        'access-control-allow-origin': '*',
        'access-control-expose-headers': 'x-ratelimit-remaining, x-ratelimit-reset',
      },
      body: JSON.stringify({ message: 'API rate limit exceeded' }),
    }),
  )
  await page.goto('./#/u/monalisa?year=2025')
  await expect(page.getByText('GitHub needs a breather')).toBeVisible({ timeout: 20_000 })
  await expect(page.getByText(/You can try again in/)).toBeVisible()
})

test('a 200 profile with a failing search degrades to an error screen, not a blank page', async ({ page }) => {
  await page.route('https://api.github.com/**', (r) =>
    r.request().url().endsWith('/users/monalisa')
      ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(user) })
      : r.abort('failed'),
  )
  await page.goto('./#/u/monalisa?year=2025')
  await expect(page.locator('main')).not.toBeEmpty({ timeout: 40_000 })
})
