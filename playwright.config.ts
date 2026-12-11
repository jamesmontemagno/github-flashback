import { existsSync } from 'node:fs'
import { defineConfig, devices } from '@playwright/test'

const PORT = 4173
// Cached browser builds here are older than this Playwright expects, so point at the headless shell when present.
const localShell = `${process.env.LOCALAPPDATA}/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-win64/chrome-headless-shell.exe`
const executablePath = process.env.CHROMIUM_PATH ?? (existsSync(localShell) ? localShell : undefined)
// E2E_BASE_URL targets an already running server and skips the build + preview webServer.
const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${PORT}${process.env.VITE_BASE || '/'}`

export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  reporter: [['list']],
  use: {
    baseURL,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], launchOptions: { executablePath } } }],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: `npm run build -- --config e2e/vite.config.ts && npm run preview -- --config e2e/vite.config.ts --port ${PORT} --strictPort`,
        url: baseURL,
        reuseExistingServer: true,
        timeout: 180_000,
      },
})
