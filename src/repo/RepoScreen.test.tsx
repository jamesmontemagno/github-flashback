import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearBoostToken, setBoostToken } from '../boost/tokenStore.ts'
import { createWrappedCache, type WrappedCache } from '../data/cache.ts'
import { cacheReport, clearCachedReports, getCachedReport, resetReportCache, setReportCache } from './session.ts'
import { demoRepoStats } from './demo.ts'
import RepoResults from './RepoResults.tsx'
import RepoScreen, { type RepoScreenProps } from './RepoScreen.tsx'
import { hasRefresh, hasSaved, repoRefreshKey, requestRefresh, requestSaved } from '../app/refreshIntent.ts'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

let host: HTMLDivElement
let root: Root | null = null
let browser: WrappedCache
const navigate = vi.fn()

const mount = async (props: Partial<Omit<RepoScreenProps, 'navigate'>>) => {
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
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal('scrollBy', vi.fn())
  // Primer Brand components query reduced motion on mount, which jsdom does not implement.
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (media: string) => ({ matches: false, media, addEventListener: () => {}, removeEventListener: () => {} }),
  })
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
  Reflect.deleteProperty(window, 'matchMedia')
  vi.unstubAllGlobals()
})

describe('RepoScreen without a repository', () => {
  it('shows the form and sends a pasted GitHub link to the right route', async () => {
    await mount({})
    expect(host.querySelector('h1')?.textContent).toBe('Flash back on a public repository')
    expect(host.querySelector('input[type="checkbox"]')).toBeNull()
    const input = host.querySelector<HTMLInputElement>('input[name="repository"]')!
    await type(input, 'https://github.com/octocat/Hello-World/pull/3')
    await click(buttonByText('Flash back on this repo'))
    expect(navigate).toHaveBeenCalledWith({ name: 'repo', owner: 'octocat', repo: 'Hello-World', year: 2024 })
  })

  it('explains a bad value in place instead of navigating', async () => {
    await mount({})
    const input = host.querySelector<HTMLInputElement>('input[name="repository"]')!
    await type(input, 'just-an-owner')
    await click(buttonByText('Flash back on this repo'))
    expect(navigate).not.toHaveBeenCalled()
    expect(host.querySelector('.wr-form__error')?.textContent).toMatch(/owner\/name|repository/i)
    expect(input.getAttribute('aria-invalid')).toBe('true')
  })

  it('explains what a run costs and limits the experience to public repositories', async () => {
    await mount({})
    expect(host.textContent).toMatch(/about 19 of GitHub's 60 free requests/)
    expect(host.querySelector('h1')?.textContent).toContain('public repository')
  })

  it('drops the request budget note when a GitHub sign-in is held', async () => {
    setBoostToken('ghu_test', { login: 'octocat' })
    await mount({})
    expect(host.querySelector('.rp-budget')).toBeNull()
  })
})

describe('RepoScreen demo', () => {
  it('shows the existing empty state for a year before the sample repository was created', async () => {
    await mount({ owner: 'octocat', repo: 'Hello-World', year: 2010, demo: true })
    await settle(() => expect(host.querySelector('.rp-nothing')?.textContent).toContain('Try a later year'))
  })

  it('renders a full report with zero network requests', async () => {
    const fetchSpy = vi.fn(() => Promise.reject(new Error('the demo must not use the network')))
    vi.stubGlobal('fetch', fetchSpy)
    await mount({ owner: 'octocat', repo: 'Hello-World', demo: true })
    await settle(() => expect(host.querySelector('h1')?.textContent).toContain('Hello-World'))

    expect(host.querySelector('h1')?.textContent).toContain('2024 Flashback')
    expect(host.querySelector('.rp-head input[type="checkbox"]')).toBeNull()
    expect(host.querySelector('.rp-head select')).toBeNull()
    expect(host.querySelector<HTMLSelectElement>('.rp-more select')?.value).toBe('2024')
    expect(host.querySelector('#rp-more-title')?.textContent).toBe('Flash back on more')
    expect(host.querySelector('.rp-more__grid')?.textContent).toMatch(/Another year.*Another repository/s)
    expect(host.querySelector('.rp-personality__name')?.textContent).toBe('The Welcoming Garden')
    await click(buttonByText('Contributors'))
    expect(host.querySelector('#section-people')).toBeTruthy()
    const wall = host.querySelector('.rp-wall')!
    expect(wall.querySelectorAll('li').length).toBeGreaterThan(10)
    expect(wall.querySelector('a')?.getAttribute('rel')).toContain('noopener')
    expect(host.querySelector('#section-people h2')?.textContent).toMatch(/thank you/i)
    expect(host.querySelector('[aria-label="Contributors"]')).toBeTruthy()
    expect(host.textContent).toMatch(/demo/i)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('never ranks people: no ordinal numbers, no "top" or "last" wording on the wall', async () => {
    await mount({ owner: 'octocat', repo: 'Hello-World', demo: true })
    await settle(() => expect(buttonByText('Contributors')).toBeTruthy())
    await click(buttonByText('Contributors'))
    await settle(() => expect(host.querySelector('.rp-wall')).toBeTruthy())
    const wallSection = host.querySelector('#section-people')!.textContent ?? ''
    expect(wallSection).not.toMatch(/\b(#\d+|1st|2nd|3rd|leaderboard|ranking|bottom|last place)\b/i)
  })
})

describe('RepoScreen live', () => {
  it('charts all observed releases in the covered months, even when the timeline shows fewer', async () => {
    const sample = demoRepoStats(2024)
    const january = Array.from({ length: 13 }, (_, i) => ({
      ...sample.releases.value[0]!,
      tag: `v1.0.${i}`,
    }))
    const stats = {
      ...sample,
      demo: false,
      through: '2024-02-10',
      releases: { ...sample.releases, value: january, atLeast: true },
    }
    root = createRoot(host)
    await act(async () => {
      root!.render(<RepoResults stats={stats} navigate={navigate} reveal={false} />)
    })
    await settle(() => expect(buttonByText('Releases')).toBeTruthy())
    await click(buttonByText('Releases'))
    const chart = host.querySelector('figure[aria-labelledby="rp-release-chart-title"]')
    expect(chart?.textContent).toContain('January: 13 stable releases, 0 pre-releases found.')
    expect(chart?.textContent).toContain('February: no releases found in the partial list.')
    expect(chart?.textContent).not.toContain('March')
    expect(chart?.textContent).toContain('13+')
    expect(host.querySelectorAll('.rp-timeline__item')).toHaveLength(12)
  })

  it.each(['empty', 'not-yet-created'])('opens an %s report without opening an unavailable video', async (kind) => {
    const sample = demoRepoStats(2024)
    const stats = { ...sample, demo: false, notYetCreated: kind === 'not-yet-created', repo: { ...sample.repo, isEmpty: kind === 'empty' } }
    cacheReport(stats, false)
    const onArrive = vi.fn()
    await mount({ owner: stats.repo.owner, repo: stats.repo.name, reveal: true, onArrive })
    await settle(() => expect(host.querySelector('#ready-title')?.textContent).    toBe('Your Flashback is ready.'))
    expect(host.querySelector('#rp-title')).toBeNull()
        await click(buttonByText('Press play'))
    expect(host.querySelector('#rp-title')?.textContent).toContain('Hello-World')
    expect(host.querySelector('[data-testid="video-theater"]')).toBeNull()
    expect(host.querySelector('.wr-chapter-progress')).toBeNull()
    expect(onArrive).toHaveBeenCalledOnce()
  })

  it('keeps an open partial report after its cache expires, without restarting collection', async () => {
    const stats = { ...demoRepoStats(2024), demo: false, warnings: ['Partial report'] }
    cacheReport(stats, false)
    const fetchSpy = vi.fn(() => new Promise<Response>(() => undefined))
    vi.stubGlobal('fetch', fetchSpy)
    const props = { owner: stats.repo.owner, repo: stats.repo.name, year: stats.year }
    await mount(props)
    await settle(() => expect(buttonByText('Contributors')).toBeTruthy())
    await click(buttonByText('Contributors'))
    await settle(() => expect(host.querySelector('.rp-wall__item--copilot .rp-wall__name')?.textContent).toBe('GitHub Copilot'))
    expect(host.querySelector('.rp-wall__count')).toBeNull()
    const later = Date.now() + 120_000
    const clock = vi.spyOn(Date, 'now').mockReturnValue(later)
    try {
      await act(async () => root!.render(<RepoScreen {...props} navigate={navigate} />))
      expect(host.querySelector('.rp-wall__item--copilot .rp-wall__name')?.textContent).toBe('GitHub Copilot')
      expect(fetchSpy).not.toHaveBeenCalled()
    } finally {
      clock.mockRestore()
    }
  })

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

  it('checks for linked co-authors on sign-in instead of automatically reusing an anonymous report', async () => {
    const stats = { ...demoRepoStats(2024), demo: false }
    await browser.repos.set(stats, Date.now())
    const fetchSpy = vi.fn(() => new Promise<Response>(() => undefined))
    vi.stubGlobal('fetch', fetchSpy)
    await mount({ owner: stats.repo.owner, repo: stats.repo.name })
    await settle(() => expect(buttonByText('Refresh')).toBeTruthy())
    expect(fetchSpy).not.toHaveBeenCalled()

    await act(async () => setBoostToken('ghu_test', { login: 'octocat' }))
    await settle(() => expect(fetchSpy).toHaveBeenCalledTimes(1))
    expect(buttonByText('Cancel')).toBeTruthy()
  })

  it('goes straight to GitHub when the landing pop-up asked for a refresh, and only that once', async () => {
    const stats = { ...demoRepoStats(2024), demo: false }
    await browser.repos.set(stats, Date.now())
    const fetchSpy = vi.fn(() => new Promise<Response>(() => undefined))
    vi.stubGlobal('fetch', fetchSpy)
    requestRefresh(repoRefreshKey(stats.repo.owner, stats.repo.name, 2024))
    await mount({ owner: stats.repo.owner, repo: stats.repo.name })
    await settle(() => expect(fetchSpy).toHaveBeenCalledTimes(1))
    expect(buttonByText('Cancel')).toBeTruthy()
    expect(hasRefresh(repoRefreshKey(stats.repo.owner, stats.repo.name, 2024))).toBe(false)
  })

  it('opens an older saved report without GitHub when "Load last Flashback" asked for it', async () => {
    const stats = { ...demoRepoStats(2024), demo: false }
    await browser.repos.set(stats, Date.now() - 40 * 86_400_000)
    setBoostToken('ghu_test', { login: 'octocat' })
    const fetchSpy = vi.fn(() => new Promise<Response>(() => undefined))
    vi.stubGlobal('fetch', fetchSpy)
    requestSaved(repoRefreshKey(stats.repo.owner, stats.repo.name, 2024))
    await mount({ owner: stats.repo.owner, repo: stats.repo.name })
    await settle(() => expect(host.querySelector(`time[datetime="${stats.generatedAt}"]`)).toBeTruthy())
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(hasSaved(repoRefreshKey(stats.repo.owner, stats.repo.name, 2024))).toBe(false)
  })

  it('takes the "Load last Flashback" request when a fresh report is already in memory', async () => {
    const stats = { ...demoRepoStats(2024), demo: false }
    cacheReport(stats, false)
    requestSaved(repoRefreshKey(stats.repo.owner, stats.repo.name, 2024))
    await mount({ owner: stats.repo.owner, repo: stats.repo.name })
    await settle(() => expect(buttonByText('Refresh')).toBeTruthy())
    expect(hasSaved(repoRefreshKey(stats.repo.owner, stats.repo.name, 2024))).toBe(false)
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

  it('never offers token entry to a rate-limited visitor', async () => {
    const reset = String(Math.floor(Date.now() / 1000) + 3_000)
    vi.stubGlobal('fetch', vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ message: 'API rate limit exceeded' }), {
          status: 403,
          headers: { 'content-type': 'application/json', 'x-ratelimit-remaining': '0', 'x-ratelimit-limit': '60', 'x-ratelimit-reset': reset },
        }),
      ),
    ))
    await mount({ owner: 'octocat', repo: 'Hello-World', year: 2024 })
    await settle(() => expect(host.textContent).toContain('GitHub needs a breather.'))
    expect(host.textContent).toMatch(/needs about 19 of them/)
    expect(host.querySelector('input[type="password"]')).toBeNull()
    expect(host.querySelector('input[type="checkbox"]')).toBeNull()
    expect(host.textContent).not.toMatch(/\bPAT\b/)
  })
})
