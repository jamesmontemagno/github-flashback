// Local-only: runs the smoke spec against an already running `vite preview` on 5211 with the cached Chromium.
import { existsSync } from 'node:fs'
import { defineConfig } from '@playwright/test'

const localShell = 'C:/Users/jamont/AppData/Local/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-win64/chrome-headless-shell.exe'

export default defineConfig({
  testDir: '.',
  testMatch: 'polish-smoke.spec.ts',
  timeout: 90_000,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5211/wrapped/',
    launchOptions: {
      executablePath: process.env.CHROMIUM_PATH ?? (existsSync(localShell) ? localShell : undefined),
    },
  },
})
