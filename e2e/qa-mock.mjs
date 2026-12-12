// Mocks api.github.com + the contributions calendar API for the QA e2e suite, using the data layer's own fixtures.
import { readFileSync } from 'node:fs'
import { expect } from '@playwright/test'

const fx = (name) => JSON.parse(readFileSync(new URL(`../src/data/__fixtures__/${name}.json`, import.meta.url), 'utf8'))
const F = {
  user: fx('user'), orgs: fx('orgs'), repos: fx('repos'), starred: fx('starred'),
  commits: fx('search-commits'), issues: fx('search-issues'), prs: fx('search-prs'), threads: fx('search-threads'),
}
export const USER = 'monalisa'
const body = (total, items = []) => ({ total_count: total, incomplete_results: false, items })
const first = (q) => /(?:created|author-date):\d{4}-01-01\.\./.test(q)

function search(kind, q, zero) {
  if (zero) return body(0)
  if (kind === 'repositories') return body(4)
  if (kind === 'commits') {
    const items = q.includes('Co-authored-by: Copilot') ? F.commits.items.slice(0, 1) : first(q) ? F.commits.items : []
    return body(items.length, items)
  }
  if (q.includes('app/copilot-swe-agent')) return q.includes('is:merged') ? body(3) : body(4, F.prs.items.slice(0, 1))
  if (q.includes('reviewed-by:app/copilot-pull-request-reviewer')) return body(2)
  if (q.includes('reviewed-by:') || q.includes('commenter:')) return body(12, F.threads.items)
  if (q.includes('-user:')) return body(5)
  if (q.includes('type:issue')) return q.includes('closed:') ? body(2) : body(3, first(q) ? F.issues.items : [])
  if (q.includes('is:merged')) return body(4)
  return body(7, first(q) ? F.prs.items : [])
}

const cors = {
  'access-control-allow-origin': '*',
  'access-control-expose-headers': 'x-ratelimit-limit, x-ratelimit-remaining, x-ratelimit-reset, x-ratelimit-resource, etag, retry-after',
}
const rl = (resource) => ({
  'x-ratelimit-limit': resource === 'search' ? '10' : '60',
  'x-ratelimit-remaining': resource === 'search' ? '9' : '50',
  'x-ratelimit-resource': resource,
  'x-ratelimit-reset': String(Math.ceil(Date.now() / 1000) + (resource === 'search' ? 60 : 3600)), ...cors,
})
const json = (route, data, status = 200, headers = {}) =>
  route.fulfill({ status, contentType: 'application/json', headers: { ...rl('core'), ...headers }, body: JSON.stringify(data) })

export function mockActivityCounts(page) {
  return page.route('**/api/stats', (route) => route.fulfill({
    json: { wrapped: 1234, repo: 20, compare: 0, shared: 9 }, headers: cors,
  }))
}

/** mode: ok | zero | notfound | ratelimit | offline. `opts.log` collects requested paths. */
export async function mockNetwork(page, mode = 'ok', opts = {}) {
  await mockActivityCounts(page)
  const log = (opts.log = opts.log ?? [])
  await page.route('https://api.github.com/**', async (route) => {
    const url = new URL(route.request().url())
    log.push(url.pathname)
    if (opts.delay) await new Promise((r) => setTimeout(r, opts.delay))
    if (mode === 'offline') return route.abort('internetdisconnected')
    if (mode === 'ratelimit') {
      const reset = String(Math.ceil(Date.now() / 1000) + 754)
      return json(route, { message: 'API rate limit exceeded for 1.2.3.4.' }, 403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': reset })
    }
    const p = url.pathname.toLowerCase()
    if (p.startsWith('/search/')) return json(route, search(p.slice(8), url.searchParams.get('q') ?? '', mode === 'zero'), 200, rl('search'))
    if (mode === 'notfound' || !p.includes(USER)) return json(route, { message: 'Not Found' }, 404)
    if (p === `/users/${USER}`) return json(route, F.user)
    if (p === `/users/${USER}/orgs`) return json(route, F.orgs)
    if (p === `/users/${USER}/repos`) {
      const member = [{ full_name: 'octo-org/platform', private: false, stargazers_count: 123 }]
      return json(route, mode === 'zero' ? [] : url.searchParams.get('type') === 'member' ? member : F.repos)
    }
    if (p === `/users/${USER}/starred`) return json(route, mode === 'zero' ? [] : F.starred)
    return json(route, { message: 'Not Found' }, 404)
  })
  await page.route('https://avatars.githubusercontent.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect width="4" height="4" fill="#8250df"/></svg>' }),
  )
  // The public profile graph stays offline too; without it the calendar is the search estimate the tests expect.
  await page.route('https://github.com/*.contribs', (route) => route.fulfill({ status: 404, headers: cors, body: '' }))
}

/**
 * A busy profile: every commit date range reports `total` matches and fills each page with distinct commits.
 * With `holdAfterFirstPage` the later pages never answer, so the exact count stays in progress until the visitor skips it.
 * Call after `mockNetwork`, so this route is checked first.
 */
export async function mockBusyCommits(page, { total = 800, holdAfterFirstPage = true } = {}) {
  await page.route('https://api.github.com/search/commits**', (route) => {
    const url = new URL(route.request().url())
    const q = url.searchParams.get('q') ?? ''
    if (q.includes('Co-authored-by')) return route.fallback()
    const pageNumber = Number(url.searchParams.get('page') ?? '1')
    if (holdAfterFirstPage && pageNumber > 1) return undefined
    const range = /author-date:(\S+)/.exec(q)?.[1] ?? 'all'
    const items = Array.from({ length: 100 }, (_, index) => {
      const sha = [...`${range}:${pageNumber}:${index}`].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) >>> 0, 7).toString(16).padStart(8, '0').repeat(5)
      return {
        sha,
        html_url: `https://github.com/MonaLisa/busy-${index % 7}/commit/${sha}`,
        repository: { full_name: `MonaLisa/busy-${index % 7}` },
        commit: { message: 'Keep shipping', author: { name: 'Mona Lisa', date: '2025-03-11T10:00:00.000Z' } },
      }
    })
    return route.fulfill({ status: 200, contentType: 'application/json', headers: rl('search'), body: JSON.stringify(body(total, items)) })
  })
}

/** Advance the browser clock through the real search pacing while network responses remain mocked. */
export async function waitForMockedReport(page, selector = '#section-numbers') {
  await expect.poll(async () => {
    await page.clock.runFor(7_000)
    return page.locator(selector).count()
  }, { timeout: 30_000, intervals: [100] }).toBeGreaterThan(0)
  await page.clock.resume()
}

export async function showChapter(page, label, navigationLabel = 'Your Flashback chapters') {
  const chapter = page
    .getByRole('navigation', { name: navigationLabel })
    .getByRole('button', { name: `Show ${label} chapter` })
  await chapter.click()
  await expect(chapter).toHaveAttribute('aria-current', 'step')
}

export async function showRepoChapter(page, label) {
  await showChapter(page, label, 'Repository Flashback chapters')
}
