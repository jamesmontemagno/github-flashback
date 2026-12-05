import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearBoostToken } from '../boost/tokenStore.ts'
import { createWrappedCache, type WrappedCache } from '../data/cache.ts'
import { cacheReport, clearCachedReports, getCachedReport, resetReportCache, setReportCache } from './session.ts'
import { demoRepoStats } from './demo.ts'
import RepoScreen from './RepoScreen.tsx'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

let host: HTMLDivElement
let root: Root | null = null
let browser: WrappedCache
const navigate = vi.fn()

const mount = async (props: { owner?: string; repo?: string; year?: number; demo?: boolean }) => {
  root = createRoot(host)
  await act(async () => {
    root!.render(<RepoScreen year={2024} navigate={navigate} {...props} />)
  })
}

const settle = (check: () => unknown) => vi.waitFor(check, { timeout: 4_000 })

/** Sets an input's value the way a person typing would, so React sees it. */
const type = async (input: HTMLInputElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  await act(async () => {
    setter.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const click = async (element: Element | null | undefined) => {
  expect(element).toBeTruthy()
  await act(async () => {
    ;(element as HTMLElement).click()
  })
}

const buttonByText = (text: string): HTMLButtonElement | undefined =>
  [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(text))

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  navigate.mockReset()
  browser = createWrappedCache({ indexedDB: null })
  setReportCache(browser)
})

afterEach(async () => {
  await act(async () => {
    root?.unmount()
  })
  root = null
  host.remove()
  clearCachedReports()
  resetReportCache()
  clearBoostToken()
  vi.unstubAllGlobals()
})

describe('RepoScreen without a repository', () => {
  it('shows the form and sends a pasted GitHub link to the right route', async () => {
    await mount({})
    expect(host.querySelector('h1')?.textContent).toMatch(/year,\s*unwrapped/i)
    const input = host.querySelector<HTMLInputElement>('input[name="repository"]')!
    await type(input, 'https://github.com/octocat/Hello-World/pull/3')
    await click(buttonByText('Unwrap this repo'))
    expect(navigate).toHaveBeenCalledWith({ name: 'repo', owner: 'octocat', repo: 'Hello-World', year: 2024 })
  })

  it('explains a bad value in place instead of navigating', async () => {
    await mount({})
    const input = host.querySelector<HTMLInputElement>('input[name="repository"]')!
    await type(input, 'just-an-owner')
    await click(buttonByText('Unwrap this repo'))
    expect(navigate).not.toHaveBeenCalled()
    expect(host.querySelector('.wr-form__error')?.textContent).toMatch(/owner\/name|repository/i)
    expect(input.getAttribute('aria-invalid')).toBe('true')
  })

  it('offers the demo and says what a run costs', async () => {
    await mount({})
    expect(host.textContent).toMatch(/about 19 of GitHub's 60 free requests/)
    await click(buttonByText('Try the demo'))
    expect(navigate).toHaveBeenCalledWith({ name: 'repo', owner: 'octocat', repo: 'Hello-World', year: 2024, demo: true })
  })
})

describe('RepoScreen demo', () => {
  it('renders a full report with zero network requests', async () => {
    const fetchSpy = vi.fn(() => Promise.reject(new Error('the demo must not use the network')))
    vi.stubGlobal('fetch', fetchSpy)
    await mount({ owner: 'octocat', repo: 'Hello-World', demo: true })
    await settle(() => expect(host.querySelector('h1')?.textContent).toContain('Hello-World'))

    expect(host.querySelector('h1')?.textContent).toContain('2024 Wrapped')
    expect(host.querySelector('#section-people')).toBeTruthy()
    const wall = host.querySelector('.rp-wall')!
    expect(wall.querySelectorAll('li').length).toBeGreaterThan(10)
    expect(wall.querySelector('a')?.getAttribute('rel')).toContain('noopener')
    expect(host.querySelector('#section-people h2')?.textContent).toMatch(/thank you/i)
    expect(host.querySelector('.rp-personality__name')?.textContent).toBe('The Welcoming Garden')
    expect(host.querySelector('[aria-label="Contributors"]')).toBeTruthy()
    expect(host.textContent).toMatch(/demo/i)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('never ranks people: no ordinal numbers, no "top" or "last" wording on the wall', async () => {
    await mount({ owner: 'octocat', repo: 'Hello-World', demo: true })
    await settle(() => expect(host.querySelector('.rp-wall')).toBeTruthy())
    const wallSection = host.querySelector('#section-people')!.textContent ?? ''
    expect(wallSection).not.toMatch(/\b(#\d+|1st|2nd|3rd|leaderboard|ranking|bottom|last place)\b/i)
  })
})

describe('RepoScreen live', () => {
  it('refreshes a cached partial report instead of rendering the same unavailable numbers again', async () => {
    const stats = { ...demoRepoStats(2024), demo: false, warnings: ['GitHub is still computing'] }
    cacheReport(stats, false)
    const fetchSpy = vi.fn(() => new Promise<Response>(() => undefined))
    vi.stubGlobal('fetch', fetchSpy)
    await mount({ owner: stats.repo.owner, repo: stats.repo.name })
    await settle(() => expect(buttonByText('Refresh')).toBeTruthy())
    expect(fetchSpy).not.toHaveBeenCalled()
    await click(buttonByText('Refresh'))
    expect(getCachedReport(stats.repo.owner, stats.repo.name, 2024)).toBeUndefined()
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(buttonByText('Cancel')).toBeTruthy()
  })

  it('shows a report saved in this browser, dated, without asking GitHub until a refresh', async () => {
    const stats = { ...demoRepoStats(2024), demo: false }
    await browser.repos.set(stats, Date.now())
    const fetchSpy = vi.fn(() => new Promise<Response>(() => undefined))
    vi.stubGlobal('fetch', fetchSpy)
    await mount({ owner: stats.repo.owner, repo: stats.repo.name })
    await settle(() => expect(host.querySelector(`time[datetime="${stats.generatedAt}"]`)).toBeTruthy())
    expect(host.textContent).toContain('Updated')
    expect(fetchSpy).not.toHaveBeenCalled()

    await click(host.querySelector('button[aria-label="Refresh this report from GitHub"]'))
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(buttonByText('Cancel')).toBeTruthy()
  })

  it('counts a refresh for that report only, so coming back to it does not fetch it again', async () => {
    const a = { ...demoRepoStats(2024), demo: false }
    const b = { ...a, repo: { ...a.repo, name: 'Spoon-Knife', fullName: `${a.repo.owner}/Spoon-Knife` } }
    await browser.repos.set(a, Date.now())
    await browser.repos.set(b, Date.now())
    const fetchSpy = vi.fn(() => new Promise<Response>(() => undefined))
    vi.stubGlobal('fetch', fetchSpy)
    const show = async (name: string) => {
      await act(async () => {
        root!.render(<RepoScreen year={2024} navigate={navigate} owner={a.repo.owner} repo={name} />)
      })
      await settle(() => expect(host.querySelector('button[aria-label="Refresh this report from GitHub"]')).toBeTruthy())
    }

    await mount({ owner: a.repo.owner, repo: a.repo.name })
    await settle(() => expect(host.querySelector('button[aria-label="Refresh this report from GitHub"]')).toBeTruthy())
    await click(host.querySelector('button[aria-label="Refresh this report from GitHub"]'))
    expect(fetchSpy).toHaveBeenCalledTimes(1)

    await show(b.repo.name)
    expect(host.textContent).toContain('Spoon-Knife')
    await show(a.repo.name)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })

  it('falls back to an older saved report, with a note, when the rate limit is reached', async () => {
    const stats = { ...demoRepoStats(2024), demo: false }
    const storedAt = Date.now() - 40 * 86_400_000
    await browser.repos.set(stats, storedAt)
    const reset = String(Math.floor(Date.now() / 1000) + 3_000)
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify({ message: 'API rate limit exceeded' }), {
            status: 403,
            headers: { 'content-type': 'application/json', 'x-ratelimit-remaining': '0', 'x-ratelimit-limit': '60', 'x-ratelimit-reset': reset },
          }),
        ),
      ),
    )
    await mount({ owner: stats.repo.owner, repo: stats.repo.name })
    const day = new Date(storedAt).toISOString().slice(0, 10)
    await settle(() => expect(host.textContent).toContain(`GitHub's rate limit was reached, so this is the report saved on ${day}.`))
    expect(host.textContent).not.toContain('GitHub needs a breather.')
  })

  it('turns a 404 into the friendly not-found screen that also mentions private repositories', async () => {
    const fetchSpy = vi.fn(() => Promise.resolve(new Response(JSON.stringify({ message: 'Not Found' }), { status: 404, headers: { 'content-type': 'application/json' } })))
    vi.stubGlobal('fetch', fetchSpy)
    await mount({ owner: 'nobody', repo: 'nothing-here', year: 2024 })
    await settle(() => expect(host.querySelector('[role="alert"]')).toBeTruthy())
    expect(host.textContent).toContain('We couldn’t find nobody/nothing-here.')
    expect(host.textContent).toMatch(/private/i)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(host.querySelector('input[name="repository"]')).toBeTruthy()
  })

  it('shows progress while collecting', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => undefined)))
    await mount({ owner: 'octocat', repo: 'Hello-World', year: 2024 })
    expect(host.querySelector('[aria-live]')).toBeTruthy()
    expect(host.textContent).toContain('octocat/Hello-World')
    expect(buttonByText('Cancel')).toBeTruthy()
  })

  it('lets a rate-limited visitor add a PAT in place and starts again with it', async () => {
    const reset = String(Math.floor(Date.now() / 1000) + 3_000)
    const fetchSpy = vi.fn((_url: RequestInfo | URL, init?: RequestInit) =>
      new Headers(init?.headers).has('authorization')
        ? new Promise<Response>(() => undefined)
        : Promise.resolve(
            new Response(JSON.stringify({ message: 'API rate limit exceeded' }), {
              status: 403,
              headers: { 'content-type': 'application/json', 'x-ratelimit-remaining': '0', 'x-ratelimit-limit': '60', 'x-ratelimit-reset': reset },
            }),
          ),
    )
    vi.stubGlobal('fetch', fetchSpy)
    await mount({ owner: 'octocat', repo: 'Hello-World', year: 2024 })
    await settle(() => expect(host.textContent).toContain('GitHub needs a breather.'))
    expect(host.textContent).toMatch(/needs about 19 of them/)
    // Repository Wrapped is public-only, so a PAT added here never offers private contributions.
    expect(host.querySelector('input[type="checkbox"]')).toBeNull()

    await click(buttonByText('Add a GitHub PAT for a higher limit'))
    await type(host.querySelector<HTMLInputElement>('input[type="password"]')!, `ghp_${'b'.repeat(36)}`)
    await click(buttonByText('Add PAT'))

    await settle(() => expect(buttonByText('Cancel')).toBeTruthy())
    const last = fetchSpy.mock.calls.at(-1)!
    expect(new Headers(last[1]?.headers).get('authorization')).toMatch(/b{36}/)
  })
})
