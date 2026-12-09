// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Route } from '../app/router.ts'
import type { ErrorInfo } from '../app/wrappedState.ts'
import { clearBoostToken, setBoostToken } from '../boost/tokenStore.ts'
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
  // Primer Brand components query reduced motion on mount, which jsdom does not implement.
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (media: string) => ({ matches: false, media, addEventListener: () => {}, removeEventListener: () => {} }),
  })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
  Reflect.deleteProperty(window, 'matchMedia')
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
    expect(document.title).toBe('@octocat vs @hubot · 2025 · GitHub Unwrapped')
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
    expect(titles).toEqual(['Comparing @mona and @octocat… · GitHub Unwrapped', '@mona vs @octocat · 2025 · GitHub Unwrapped'])
  }, 15_000)
})

describe('CompareScreen form', () => {
  const profile = (login: string) => new Response(JSON.stringify({
    login, id: { mona: 1, hubot: 2, octocat: 3 }[login] ?? 4,
    type: 'User', name: login, avatar_url: `https://avatars.githubusercontent.com/${login}`,
  }))
  const checkAccounts = () => act(async () => { await vi.advanceTimersByTimeAsync(450) })
  const inputs = () => [...host.querySelectorAll<HTMLInputElement>('input[type="text"], input:not([type])')]
  const submitForm = () => act(() => void host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  const compareButton = () => host.querySelector<HTMLButtonElement>('button[type="submit"]')!

  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => profile(new URL(String(input)).pathname.split('/').at(-1)!)))
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('validates before navigating without a demo CTA', async () => {
    const navigate = vi.fn<(route: Route) => void>()
    await render(<CompareScreen year={2024} navigate={navigate} />)
    vi.useFakeTimers()

    expect(host.querySelector('h1')?.textContent).toBe('Compare two developers')
    expect(document.title).toBe('Compare two developers · GitHub Unwrapped')
    expect(host.textContent).toContain('Public GitHub activity only for both profiles. Private activity is never included.')
    expect([...host.querySelectorAll('a')].some((a) => /try the demo/i.test(a.textContent ?? ''))).toBe(false)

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
    expect(navigate).not.toHaveBeenCalled()
    expect(compareButton().disabled).toBe(true)
    await checkAccounts()
    expect(host.querySelectorAll('.wr-cmp-account img')).toHaveLength(2)
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(compareButton().disabled).toBe(false)
    submit()
    expect(navigate).toHaveBeenCalledWith({ name: 'compare', a: 'mona', b: 'hubot', year: 2024 })
  })

  it.each([
    { status: 404, body: { message: 'Not Found' }, message: /couldn.t find @missing/ },
    { status: 200, body: { login: 'missing', id: 8, type: 'Organization' }, message: /@missing is an organization/ },
  ])('blocks an unsupported account response ($status, $body.type)', async ({ status, body, message }) => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify(body), { status }))
    const navigate = vi.fn()
    await render(<CompareScreen year={2024} navigate={navigate} />)
    vi.useFakeTimers()
    const [first, second] = inputs()
    type(first, 'missing')
    type(second, 'hubot')
    await checkAccounts()
    expect(host.textContent).toMatch(message)
    expect(first.getAttribute('aria-invalid')).toBe('true')
    expect(compareButton().disabled).toBe(true)
    submitForm()
    expect(navigate).not.toHaveBeenCalled()

    type(first, 'https://github.com/mona')
    await checkAccounts()
    expect(first.hasAttribute('aria-invalid')).toBe(false)
    submitForm()
    expect(navigate).toHaveBeenCalledWith({ name: 'compare', a: 'mona', b: 'hubot', year: 2024 })
  })

  it.each(['network', 'rate-limit'])('retries a %s failure without losing the verified second account', async (failure) => {
    if (failure === 'network') vi.mocked(fetch).mockRejectedValueOnce(new TypeError('Offline'))
    else vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ message: 'API rate limit exceeded' }), {
      status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 3600) },
    }))
    const navigate = vi.fn()
    await render(<CompareScreen year={2024} navigate={navigate} />)
    vi.useFakeTimers()
    const [first, second] = inputs()
    type(first, '@mona')
    type(second, 'hubot')
    await checkAccounts()
    expect(compareButton().disabled).toBe(true)
    expect(host.querySelectorAll('.wr-cmp-account')).toHaveLength(1)
    act(() => [...host.querySelectorAll('button')].find((button) => button.textContent === 'Check @mona again')!.click())
    await checkAccounts()
    expect(fetch).toHaveBeenCalledTimes(3)
    expect(second.value).toBe('hubot')
    submitForm()
    expect(navigate).toHaveBeenCalledWith({ name: 'compare', a: 'mona', b: 'hubot', year: 2024 })
  })

  it('discards late account responses and never submits the previous identity after an edit', async () => {
    let finish!: (response: Response) => void
    vi.mocked(fetch).mockReturnValueOnce(new Promise<Response>((resolve) => { finish = resolve }))
    const navigate = vi.fn()
    await render(<CompareScreen year={2024} navigate={navigate} />)
    vi.useFakeTimers()
    const [first, second] = inputs()
    type(first, 'mona')
    type(second, 'hubot')
    await checkAccounts()
    type(first, 'octocat')
    submitForm()
    expect(navigate).not.toHaveBeenCalled()
    expect(compareButton().disabled).toBe(true)
    await checkAccounts()
    await act(async () => { finish(profile('mona')) })
    expect(host.querySelector('.wr-cmp-account')?.textContent).toContain('@octocat')
    submitForm()
    expect(navigate).toHaveBeenCalledWith({ name: 'compare', a: 'octocat', b: 'hubot', year: 2024 })
  })

  it('rejects different usernames that resolve to the same GitHub account', async () => {
    vi.mocked(fetch).mockImplementation(async () => profile('mona'))
    const navigate = vi.fn()
    await render(<CompareScreen year={2024} navigate={navigate} />)
    vi.useFakeTimers()
    const [first, second] = inputs()
    type(first, 'old-name')
    type(second, 'mona')
    await checkAccounts()
    expect(host.textContent).toContain('Pick two different people to compare.')
    expect(compareButton().disabled).toBe(true)
    submitForm()
    expect(navigate).not.toHaveBeenCalled()
    vi.mocked(fetch).mockImplementation(async (input) => profile(new URL(String(input)).pathname.split('/').at(-1)!))
    type(first, 'octocat')
    await checkAccounts()
    expect(host.textContent).not.toContain('Pick two different people to compare.')
    submitForm()
    expect(navigate).toHaveBeenCalledWith({ name: 'compare', a: 'octocat', b: 'mona', year: 2024 })
  })

  it('asks for two different people when the route repeats one', async () => {
    await render(<CompareScreen a="mona" b="Mona" year={2025} navigate={vi.fn()} />)
    expect(host.querySelector('h1')?.textContent).toBe('Compare two developers')
    expect(host.textContent).toContain('Pick two different people')
  })

  it('never asks for a token under the form', async () => {
    await render(<CompareScreen year={2024} navigate={vi.fn()} />)
    expect(host.querySelector('input[type="password"]')).toBeNull()
    expect(host.textContent).not.toMatch(/\bPAT\b/)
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

  it('never offers token entry to a rate-limited visitor', async () => {
    const data = fakeData({ kind: 'rate-limit', message: 'x', authenticated: false })
    await render(<CompareProgress data={data} logins={{ a: 'mona', b: 'hubot' }} onEdit={vi.fn()} />)
    expect(host.querySelector('input[type="password"]')).toBeNull()
    expect(host.textContent).not.toMatch(/\bPAT\b|without a token/)
  })

  it('treats a rejected token as an expired sign-in and retries the side', async () => {
    setBoostToken(TOKEN)
    const data = fakeData({ kind: 'invalid-token', message: 'x' })
    await render(<CompareProgress data={data} logins={{ a: 'mona', b: 'hubot' }} onEdit={vi.fn()} />)
    expect(host.textContent).toContain('Your GitHub sign-in has expired')
    expect(host.textContent).not.toMatch(/\bPAT\b/)
    act(() => button('Try @mona again')!.click())
    expect(data.retrySide).toHaveBeenCalledWith('a')
  })
})
