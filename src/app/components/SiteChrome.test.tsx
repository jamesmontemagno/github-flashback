import { act, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setAuthConfigForTests } from '../../auth/config.ts'
import { resetActivityCountsForTests } from '../../stats/activityApi.ts'
import type { Route } from '../router.ts'
import { PageActivity, SiteFooter } from './SiteChrome.tsx'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

let host: HTMLDivElement
let root: Root | null = null

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  setAuthConfigForTests({ clientId: 'client', brokerUrl: 'https://broker.example' })
})

afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  host.remove()
  setAuthConfigForTests(null)
  resetActivityCountsForTests()
  vi.unstubAllGlobals()
})

const render = async (route: Route) => {
  await act(async () => {
    root!.render(
      <StrictMode>
        <main>
          <PageActivity route={route} />
          <h1>Page content</h1>
        </main>
        <SiteFooter />
      </StrictMode>,
    )
  })
}

describe('Page activity badge', () => {
  const pages: { route: Route; text: string[] }[] = [
    { route: { name: 'landing' }, text: ['1,204 coding stories wrapped'] },
    { route: { name: 'results', username: 'mona', year: 2026 }, text: ['1,204 coding stories wrapped'] },
    { route: { name: 'compare', year: 2026 }, text: ['8 friendly matchups made'] },
    { route: { name: 'repo', year: 2026 }, text: ['1 repo story celebrated'] },
    { route: { name: 'shared', username: 'mona', year: 2026 }, text: ['1,204 coding stories wrapped', '3 stories shared with the world'] },
  ]

  it.each(pages)('celebrates $route.name activity above the content, not in the footer', async ({ route, text }) => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ wrapped: 1204, compare: 8, repo: 1, shared: 3 })))
    vi.stubGlobal('fetch', fetch)
    await render(route)

    expect([...host.querySelectorAll('main > :first-child .wr-activity__badge')].map((b) => b.textContent)).toEqual(text)
    expect(host.querySelector('.wr-activity__badge svg')?.getAttribute('aria-hidden')).toBe('true')
    expect(host.querySelector('footer .wr-activity__badge')).toBeNull()
    expect(host.querySelector('.wr-activity button, .wr-activity a')).toBeNull()
    expect(fetch).toHaveBeenCalledOnce()
  })

  const excluded: Route[] = [
    { name: 'demo', variant: 'heavy' },
    { name: 'compare', year: 2026, demo: true },
    { name: 'repo', year: 2026, demo: true },
    { name: 'saved' },
    { name: 'copilot', year: 2026 },
    { name: 'about' },
  ]

  it.each(excluded)('does not request or show activity on $name (demo: $demo)', async (route) => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    await render(route)

    expect(fetch).not.toHaveBeenCalled()
    expect(host.querySelector('.wr-activity')).toBeNull()
  })

  it('leaves the page alone when totals are unavailable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 503 })))
    await render({ name: 'landing' })

    expect(host.querySelector('.wr-activity')).toBeNull()
    expect(host.querySelector('main > :first-child')?.tagName).toBe('H1')
  })

  it('changes the badge on navigation without fetching cached totals again', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ wrapped: 12, compare: 1, repo: 2, shared: 3 })))
    vi.stubGlobal('fetch', fetch)
    await render({ name: 'landing' })
    await act(async () => {
      root!.render(<PageActivity route={{ name: 'compare', year: 2026 }} />)
    })

    expect(host.querySelector('.wr-activity__badge')?.textContent).toBe('1 friendly matchup made')
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('does not request or show a badge without a configured broker', async () => {
    setAuthConfigForTests(null)
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    await render({ name: 'landing' })

    expect(fetch).not.toHaveBeenCalled()
    expect(host.querySelector('.wr-activity')).toBeNull()
  })
})
