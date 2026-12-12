// Mocks api.github.com + the contributions calendar API for real-UI runs, using the data layer's own fixtures.
import { readFileSync } from 'node:fs'

const fx = (name) => JSON.parse(readFileSync(new URL(`../src/data/__fixtures__/${name}.json`, import.meta.url), 'utf8'))
const F = {
  user: fx('user'), orgs: fx('orgs'), repos: fx('repos'), starred: fx('starred'),
  commits: fx('search-commits'), issues: fx('search-issues'), prs: fx('search-prs'), threads: fx('search-threads'),
}
export const USER = 'monalisa'
const body = (total, items = []) => ({ total_count: total, incomplete_results: false, items })
const first = (q) => /(?:created|author-date):\d{4}-01-01\.\./.test(q)

function search(kind, q) {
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

const rl = (resource) => ({
  'x-ratelimit-limit': '60', 'x-ratelimit-remaining': '50', 'x-ratelimit-resource': resource,
  'x-ratelimit-reset': String(Math.ceil(Date.now() / 1000) + 3600),
  'access-control-allow-origin': '*', 'access-control-expose-headers': 'x-ratelimit-limit, x-ratelimit-remaining, x-ratelimit-reset, x-ratelimit-resource, etag, retry-after',
})
const json = (route, data, status = 200, headers = {}) =>
  route.fulfill({ status, contentType: 'application/json', headers: { ...rl('core'), ...headers }, body: JSON.stringify(data) })

/** mode: ok | notfound | ratelimit | offline | slow */
export async function mockNetwork(page, mode = 'ok', opts = {}) {
  const log = (opts.log = opts.log ?? [])
  await page.route('https://api.github.com/**', async (route) => {
    const url = new URL(route.request().url())
    log.push(url.pathname)
    if (mode === 'offline') return route.abort('internetdisconnected')
    if (mode === 'slow') await new Promise((r) => setTimeout(r, opts.delay ?? 900))
    if (mode === 'ratelimit') {
      const reset = String(Math.ceil(Date.now() / 1000) + (opts.resetIn ?? 754))
      return json(route, { message: 'API rate limit exceeded for 1.2.3.4.' }, 403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': reset })
    }
    const p = url.pathname.toLowerCase()
    if (mode === 'notfound' || !p.includes(USER)) {
      if (!p.startsWith('/search/')) return json(route, { message: 'Not Found' }, 404)
    }
    if (p.startsWith('/search/')) return json(route, search(p.slice(8), url.searchParams.get('q') ?? ''), 200, rl('search'))
    if (p === `/users/${USER}`) return json(route, F.user)
    if (p === `/users/${USER}/orgs`) return json(route, F.orgs)
    if (p === `/users/${USER}/repos`) {
      const member = [{ full_name: 'octo-org/platform', private: false, stargazers_count: 123 }]
      return json(route, url.searchParams.get('type') === 'member' ? member : F.repos)
    }
    if (p === `/users/${USER}/starred`) return json(route, F.starred)
    return json(route, { message: 'Not Found' }, 404)
  })
  // Avatars come from avatars.githubusercontent.com; keep them offline-safe.
  await page.route('https://avatars.githubusercontent.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect width="4" height="4" fill="#8250df"/></svg>' }),
  )
  // So does the public profile graph; without it the calendar is the search estimate.
  await page.route('https://github.com/*.contribs', (route) =>
    route.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '' }),
  )
}
