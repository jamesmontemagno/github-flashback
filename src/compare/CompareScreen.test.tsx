// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Route } from '../app/router.ts'
import type { ErrorInfo } from '../app/wrappedState.ts'
import { clearBoostToken, getBoostToken, setBoostToken } from '../boost/tokenStore.ts'
import { CompareProgress } from './CompareProgress.tsx'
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
  })
})

describe('CompareScreen form', () => {
  it('offers the demo and validates before navigating', async () => {
    const navigate = vi.fn<(route: Route) => void>()
    await render(<CompareScreen year={2024} navigate={navigate} />)

    expect(host.querySelector('h1')?.textContent).toMatch(/Two developers/)
    expect(document.title).toBe('Compare two developers · GitHub Wrapped')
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
