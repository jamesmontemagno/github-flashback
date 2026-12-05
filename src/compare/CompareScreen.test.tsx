// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Route } from '../app/router.ts'
import type { ErrorInfo } from '../app/wrappedState.ts'
import { clearBoostToken, getBoostToken, setBoostToken } from '../boost/tokenStore.ts'
import type { CollectedData } from '../data/types.ts'
import { CompareProgress } from './CompareProgress.tsx'
import { clearCompareMemory, runCompare } from './loader.ts'
import { person } from './testing.ts'
import { initialCompareState, type CompareData, type SideState } from './useCompareData.ts'

vi.mock('./CompareShare.tsx', () => ({
  default: () => <div data-testid="share-stub">share panel</div>,
}))

const { default: CompareScreen } = await import('./CompareScreen.tsx')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
})

async function render(element: React.ReactNode) {
  await act(async () => {
    root.render(element)
  })
  // The share panel is lazy; let its dynamic import settle.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

function type(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => {
    setter?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('CompareScreen demo', () => {
  it('shows the head-to-head view without touching the network', async () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    await render(<CompareScreen a="octocat" b="hubot" year={2025} demo navigate={vi.fn()} />)

    const heading = host.querySelector('h1')
    expect(heading?.textContent).toMatch(/The Octocat/)
    expect(heading?.textContent).toMatch(/Hubot/)
    expect(host.querySelectorAll('.wr-cmp-profile')).toHaveLength(2)
    expect(host.textContent).toContain('Demo')
    expect(host.textContent).toContain('Public GitHub activity only for both profiles. Private activity is never included.')
    expect(host.textContent).toContain('Commits')
    expect(host.textContent).toContain('Conversations joined')
    expect(host.textContent).not.toMatch(/comment/i)
    expect(host.querySelector('[data-testid="share-stub"]')).not.toBeNull()
    expect(document.title).toBe('@octocat vs @hubot · 2025 · GitHub Wrapped')
    expect(fetchSpy).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('swaps sides through navigation', async () => {
    const navigate = vi.fn()
    await render(<CompareScreen a="octocat" b="hubot" year={2025} demo navigate={navigate} />)
    const swap = [...host.querySelectorAll('button')].find((b) => /swap sides/i.test(b.textContent ?? ''))
    act(() => swap?.click())
    expect(navigate).toHaveBeenCalledWith({ name: 'compare', a: 'hubot', b: 'octocat', year: 2025, demo: true })
    expect([...host.querySelectorAll('button')].some((b) => /new challenger/i.test(b.textContent ?? ''))).toBe(false)
  })
})

describe('CompareScreen new challenger', () => {
  const findButton = (text: RegExp) => [...host.querySelectorAll('button')].find((b) => text.test(b.textContent ?? ''))

  /** Loads a pair into the tab memory with fake modules, the way an earlier comparison would have. */
  const seed = (a: string, b: string, fetchedAt: Record<string, string> = {}) =>
    runCompare({
      a,
      b,
      year: 2025,
      signal: new AbortController().signal,
      onEvent: () => undefined,
      deps: {
        loadModules: async () => ({
          collectAll: async (o) => ({ username: o.username }) as unknown as CollectedData,
          computeStats: (d) => {
            const login = (d as unknown as { username: string }).username
            return { ...person({ login }), ...(fetchedAt[login] ? { fetchedAt: fetchedAt[login] } : {}) }
          },
        }),
        getToken: () => null,
      },
    })

  async function waitFor<T>(probe: () => T | null | undefined): Promise<T> {
    for (let i = 0; i < 400; i++) {
      const value = probe()
      if (value) return value
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10))
      })
    }
    throw new Error('Timed out waiting for the comparison')
  }

  async function openPanel(navigate: (route: Route) => void) {
    await seed('mona', 'octocat')
    await seed('mona', 'hubot')
    await render(<CompareScreen a="mona" b="hubot" year={2025} navigate={navigate} />)
    const toggle = await waitFor(() => findButton(/New challenger/))
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    act(() => toggle.click())
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    const panel = host.querySelector<HTMLFormElement>('#wr-cmp-challenger')!
    expect(panel).not.toBeNull()
    return { toggle, panel, input: panel.querySelector<HTMLInputElement>('input[name="challenger"]')! }
  }

  afterEach(() => clearCompareMemory())

  it('keeps one person and brings back someone already loaded, without fetching', async () => {
    const navigate = vi.fn<(route: Route) => void>()
    const { panel, input } = await openPanel(navigate)
    expect(document.activeElement).toBe(input)
    expect(panel.textContent).toContain('only the challenger is fetched')

    const chips = [...panel.querySelectorAll<HTMLButtonElement>('.wr-cmp-loaded__chip')]
    expect(chips.map((c) => c.textContent)).toEqual(['Bring in @octocat'])

    act(() => chips[0].click())
    expect(navigate).toHaveBeenLastCalledWith({ name: 'compare', a: 'mona', b: 'octocat', year: 2025 })

    act(() => panel.querySelector<HTMLInputElement>('input[type="radio"][value="b"]')!.click())
    act(() => chips[0].click())
    expect(navigate).toHaveBeenLastCalledWith({ name: 'compare', a: 'octocat', b: 'hubot', year: 2025 })
  }, 15_000)

  it('dates the comparison by its older profile and refreshes both from GitHub', async () => {
    const hubotFetched = new Date(Date.now() - 3 * 3_600_000).toISOString()
    await seed('mona', 'hubot', { mona: new Date(Date.now() - 60_000).toISOString(), hubot: hubotFetched })
    const fetchSpy = vi.fn(() => new Promise<Response>(() => undefined))
    vi.stubGlobal('fetch', fetchSpy)
    try {
      await render(<CompareScreen a="mona" b="hubot" year={2025} navigate={vi.fn()} />)
      const refresh = await waitFor(() => host.querySelector<HTMLButtonElement>('button[aria-label="Refresh both profiles from GitHub"]'))
      expect(refresh.textContent).toBe('Refresh both')
      const time = host.querySelector('.wr-cmp-toolbar time')!
      expect(time.getAttribute('datetime')).toBe(hubotFetched)
      expect(time.textContent).toBe('3 hours ago')
      expect(time.getAttribute('title')).toMatch(/@mona: .*, @hubot: /)

      act(() => refresh.click())
      await waitFor(() => (host.textContent?.includes('Warming up') ? true : null))
      expect(fetchSpy).toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('checks a typed challenger and closes on Escape', async () => {
    const navigate = vi.fn<(route: Route) => void>()
    const { toggle, panel, input } = await openPanel(navigate)
    const submit = () => act(() => void panel.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))

    type(input, 'HUBOT')
    submit()
    expect(navigate).not.toHaveBeenCalled()
    expect(panel.querySelector('.wr-form__error')?.textContent).toBe('@HUBOT is already in this comparison. Pick someone new.')

    type(input, 'monalisa')
    submit()
    expect(navigate).toHaveBeenCalledWith({ name: 'compare', a: 'mona', b: 'monalisa', year: 2025 })

    act(() => void input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(host.querySelector('#wr-cmp-challenger')).toBeNull()
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(toggle)
  }, 15_000)

  it('never shows the previous pair under the new names while switching', async () => {
    await seed('mona', 'octocat')
    await seed('mona', 'hubot')
    const navigate = vi.fn<(route: Route) => void>()
    await render(<CompareScreen a="mona" b="hubot" year={2025} navigate={navigate} />)
    await waitFor(() => findButton(/New challenger/))

    const titles: string[] = []
    vi.spyOn(document, 'title', 'set').mockImplementation((title) => void titles.push(title))
    await render(<CompareScreen a="mona" b="octocat" year={2025} navigate={navigate} />)
    await waitFor(() => (titles.length > 1 ? findButton(/New challenger/) : null))
    expect(titles).toEqual(['Comparing @mona and @octocat… · GitHub Wrapped', '@mona vs @octocat · 2025 · GitHub Wrapped'])
  }, 15_000)
})

describe('CompareScreen form', () => {
  it('offers the demo and validates before navigating', async () => {
    const navigate = vi.fn<(route: Route) => void>()
    await render(<CompareScreen year={2024} navigate={navigate} />)

    expect(host.querySelector('h1')?.textContent).toMatch(/Two developers/)
    expect(document.title).toBe('Compare two developers · GitHub Wrapped')
    expect(host.textContent).toContain('Public GitHub activity only for both profiles. Private activity is never included.')
    const demo = [...host.querySelectorAll('a')].find((a) => /try the demo/i.test(a.textContent ?? ''))
    expect(demo?.getAttribute('href')).toBe('#/compare/octocat/hubot?year=2024&demo=1')

    const [first, second] = [...host.querySelectorAll<HTMLInputElement>('input[type="text"], input:not([type])')]
    const form = host.querySelector('form') as HTMLFormElement
    const submit = () => act(() => void form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))

    submit()
    expect(navigate).not.toHaveBeenCalled()
    expect(host.querySelector('.wr-form__error')?.textContent).not.toBe('')

    type(first, 'mona')
    type(second, 'Mona')
    submit()
    expect(navigate).not.toHaveBeenCalled()
    expect(host.textContent).toContain('Pick two different people')

    type(second, 'hubot')
    submit()
    expect(navigate).toHaveBeenCalledWith({ name: 'compare', a: 'mona', b: 'hubot', year: 2024 })
  })

  it('asks for two different people when the route repeats one', async () => {
    await render(<CompareScreen a="mona" b="Mona" year={2025} navigate={vi.fn()} />)
    expect(host.querySelector('h1')?.textContent).toMatch(/Two developers/)
    expect(host.textContent).toContain('Pick two different people')
  })

  it('offers an optional PAT under the form, without leaving the page', async () => {
    await render(<CompareScreen year={2024} navigate={vi.fn()} />)
    const toggle = [...host.querySelectorAll('button')].find((b) => /Add a GitHub PAT for faster comparisons/.test(b.textContent ?? ''))
    expect(toggle?.getAttribute('aria-expanded')).toBe('false')
    act(() => toggle!.click())
    expect(toggle?.getAttribute('aria-expanded')).toBe('true')
    expect(host.querySelector('input[type="password"]')).toBeTruthy()
  })
})

describe('CompareProgress token help', () => {
  const TOKEN = `ghp_${'a'.repeat(36)}`
  const failed = (error: ErrorInfo): SideState => ({ status: 'error', progress: null, stats: null, error })
  const fakeData = (error: ErrorInfo): CompareData => ({
    ...initialCompareState,
    phase: 'done',
    sides: { a: failed(error), b: failed(error) },
    pair: null,
    retrySide: vi.fn(),
    retryFailed: vi.fn(),
    recheck: vi.fn(),
    refresh: vi.fn(),
    proceedAnyway: vi.fn(),
  })
  const button = (text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(text))

  afterEach(() => clearBoostToken())

  it('lets a rate-limited visitor add a PAT in place, then retries the failed profiles', async () => {
    const data = fakeData({ kind: 'rate-limit', message: 'x', authenticated: false })
    await render(<CompareProgress data={data} logins={{ a: 'mona', b: 'hubot' }} onEdit={vi.fn()} />)
    act(() => button('Add a PAT')!.click())
    const input = host.querySelector<HTMLInputElement>('input[type="password"]')!
    expect(document.activeElement).toBe(input)
    expect(host.querySelector('input[type="checkbox"]')).toBeTruthy()
    type(input, TOKEN)
    act(() => button('Add PAT')!.click())
    expect(getBoostToken()).toBe(TOKEN)
    expect(data.retryFailed).toHaveBeenCalledTimes(1)
  })

  it('offers to drop a rejected token and try again without it', async () => {
    setBoostToken(TOKEN)
    const data = fakeData({ kind: 'invalid-token', message: 'x' })
    await render(<CompareProgress data={data} logins={{ a: 'mona', b: 'hubot' }} onEdit={vi.fn()} />)
    expect(host.textContent).toContain('GitHub did not accept this PAT.')
    expect(button('Try @mona again')).toBeUndefined()
    act(() => button('Try without a token')!.click())
    expect(getBoostToken()).toBeNull()
    expect(data.retryFailed).toHaveBeenCalledTimes(1)
  })
})
