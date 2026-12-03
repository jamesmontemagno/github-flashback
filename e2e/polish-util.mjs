import { chromium } from '@playwright/test'
import { existsSync, mkdirSync } from 'node:fs'

export const BASE = process.env.POLISH_BASE ?? 'http://localhost:5211/wrapped/'
const LOCAL_SHELL = 'C:/Users/jamont/AppData/Local/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-win64/chrome-headless-shell.exe'
const CHROMIUM = process.env.CHROMIUM_PATH ?? (existsSync(LOCAL_SHELL) ? LOCAL_SHELL : undefined)

mkdirSync('_shots', { recursive: true })

/** Local runs use the cached Chromium build; CI (`CI=1`) uses Playwright's own install. */
export function launch(options = {}) {
  if (options.channel) return chromium.launch(options)
  return chromium.launch(process.env.CI || !CHROMIUM ? options : { executablePath: CHROMIUM, ...options })
}

/** Collects CSP violations and console errors for a page. */
export function watch(page, sink) {
  page.on('console', (m) => {
    if (m.type() === 'error') sink.console.push(m.text())
  })
  page.on('pageerror', (e) => sink.errors.push(e.message))
  page.on('requestfailed', (r) => sink.failed.push(`${r.url()} ${r.failure()?.errorText}`))
  return page.addInitScript(() => {
    window.__csp = []
    document.addEventListener('securitypolicyviolation', (e) => {
      window.__csp.push(`${e.violatedDirective} blocked ${e.blockedURI} (${e.sourceFile ?? ''}:${e.lineNumber})`)
    })
  })
}
