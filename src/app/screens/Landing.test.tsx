// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { setAuthConfigForTests } from '../../auth/config.ts'
import { resetActivityCountsForTests, updateKnownActivityCount } from '../../stats/activityApi.ts'
import { clearBoostToken, getIncludePrivate, setBoostToken } from '../../boost/tokenStore.ts'
import { loadCopilotCliText, resetCopilotCliStore } from '../../copilotCli/store.ts'
import { buildExampleExport } from '../../copilotCli/fixture.ts'
import { Landing } from './Landing.tsx'
import { PHONE_MEDIA_QUERY } from '../hooks.ts'
import { requestUnwrap } from '../unwrapRequest.ts'
import { findSavedProfile, findSavedRepo } from '../savedCopy.ts'
import { SAVED_LOOKUP_DELAY_MS } from '../useSavedCopy.ts'
import { clearRefreshRequests, hasRefresh, hasSaved, profileRefreshKey, repoRefreshKey } from '../refreshIntent.ts'
import { setFastPref } from '../speedPref.ts'
import { currentYear } from '../years.ts'

vi.mock('../components/ContributionWall.tsx', () => ({ ContributionWall: () => null }))
vi.mock('../savedCopy.ts', () => ({
  findSavedProfile: vi.fn(async () => null),
  findSavedComparison: vi.fn(async () => null),
  findSavedRepo: vi.fn(async () => null),
}))
vi.mock('../components/MoreStatsDialog.tsx', () => ({
  MoreStatsDialog: ({
    missingCopilot,
    offerPrivate,
    onIncludePrivate,
    onContinue,
  }: {
    missingCopilot: boolean
    offerPrivate?: boolean
    onIncludePrivate?: (next: boolean) => void
    onContinue: () => void
  }) => (
    <div role="dialog">
      {missingCopilot && 'Add Copilot JSON'}
      {offerPrivate && (
        <button type="button" data-testid="include-private" onClick={() => onIncludePrivate?.(true)}>
          Include private
        </button>
      )}
      <button type="button" data-testid="continue" onClick={onContinue}>Continue</button>
    </div>
  ),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let host: HTMLDivElement
let root: Root

beforeEach(() => {
  localStorage.clear()
  resetCopilotCliStore()
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 503 })))
  setAuthConfigForTests({ clientId: 'test', brokerUrl: 'https://auth.example.com' })
  mockMedia()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  clearBoostToken()
  clearRefreshRequests()
  vi.mocked(findSavedProfile).mockReset().mockResolvedValue(null)
  vi.mocked(findSavedRepo).mockReset().mockResolvedValue(null)
  setAuthConfigForTests(null)
  resetActivityCountsForTests()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(window, 'matchMedia')
})

const mockMedia = (phone = false) => {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (media: string) => ({
      matches: media === '(prefers-reduced-motion: reduce)' || (phone && media === PHONE_MEDIA_QUERY),
      media,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  })
}

const actAsPhone = () => mockMedia(true)

const submitForm = () =>
  act(async () => {
    host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })

const kindRadio = (kind: string) => host.querySelector<HTMLButtonElement>(`[role="radio"][data-kind="${kind}"]`)!
const pickKind = async (kind: string) => {
  await act(async () => {
    kindRadio(kind).click()
    await vi.dynamicImportSettled()
  })
}

it('keeps the home entry focused on report selection', async () => {
  await act(async () => root.render(<Landing navigate={vi.fn()} />))
  const hero = host.querySelector('.wr-hero')!
  expect(hero.querySelector('[data-testid="open-saved-button"]')).toBeNull()
  expect(hero.textContent).not.toContain('See a demo')
  expect(host.querySelector('.wr-trust, .wr-ways, .wr-wall, .wr-cta')).toBeNull()
  expect(host.querySelector('select:not([name="year"])')).toBeNull()
  const group = host.querySelector('[role="radiogroup"]')!
  expect(document.getElementById(group.getAttribute('aria-labelledby')!)?.textContent).toBe('1. Choose a Flashback')
  const action = hero.querySelector('[role="group"]')!
  expect(document.getElementById(action.getAttribute('aria-labelledby')!)?.textContent).toBe('2. Sign in with GitHub')
  expect(action.querySelector('select[name="year"]')).not.toBeNull()
  expect(action.querySelector('.wr-signin__button')).not.toBeNull()
  expect([...group.querySelectorAll('[role="radio"]')].map((radio) => radio.getAttribute('data-kind'))).toEqual(['profile', 'compare', 'repo', 'ai'])
  expect([...group.querySelectorAll('.fb-kind__title')].map((title) => title.textContent)).toEqual(['Developer profile', 'Head to head', 'Repository', 'AI usage'])
})

it('shows the three public totals between entry and Featured Flashbacks without sending a token', async () => {
  setBoostToken('test-token', { login: 'mona', source: 'github' })
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ wrapped: 1234, repo: 1, compare: 0, shared: 987 }))
  await act(async () => root.render(<Landing navigate={vi.fn()} />))
  const stats = host.querySelector('.wr-hero + .wr-activity-lane .wr-activity')!
  expect(stats.querySelector('h2')?.textContent).toBe('Flashback Stats')
  expect(host.querySelector('.wr-activity-lane + [data-testid="featured-wraps"]')).not.toBeNull()
  expect([...stats.querySelectorAll('dt')].map((el) => el.textContent)).toEqual(['Profile reports', 'Repo report', 'Comparisons'])
  expect([...stats.querySelectorAll('dd')].map((el) => el.textContent)).toEqual(['1,234', '1', '0'])
  expect(stats.textContent).not.toContain('987')
  await pickKind('repo')
  act(() => updateKnownActivityCount('repo', 2))
  expect(stats.textContent).toContain('Repo reports')
  expect(stats.querySelectorAll('dd')[1]?.textContent).toBe('2')
  expect(fetch).toHaveBeenCalledOnce()
  expect(fetch).toHaveBeenCalledWith('https://auth.example.com/api/stats', {
    credentials: 'omit', referrerPolicy: 'no-referrer', headers: { Accept: 'application/json' },
  })
})

it('never substitutes zero for missing totals, and omits the strip on builds without a broker', async () => {
  await act(async () => root.render(<Landing navigate={vi.fn()} />))
  expect(host.querySelector('.wr-activity')?.textContent).toContain('Totals unavailable')
  expect(host.querySelector('.wr-activity')?.textContent).not.toContain('0')
  setAuthConfigForTests(null)
  await act(async () => root.render(<Landing navigate={vi.fn()} />))
  expect(host.querySelector('.wr-activity')).toBeNull()
  expect(fetch).toHaveBeenCalledOnce()
})

it('lists the stats each report tracks in its block and exposes them as the radio description', async () => {
  await act(async () => root.render(<Landing navigate={vi.fn()} />))
  for (const [kind, stat] of [['profile', 'top languages'], ['compare', 'rounds won'], ['repo', 'contributors'], ['ai', 'tools']]) {
    const radio = kindRadio(kind)
    const stats = document.getElementById(radio.getAttribute('aria-describedby')!)!
    expect(radio.contains(stats)).toBe(true)
    expect(stats.textContent).toContain(`, and ${stat}`)
  }
  expect(kindRadio('profile').getAttribute('aria-checked')).toBe('true')
  expect(kindRadio('profile').tabIndex).toBe(0)
  expect(kindRadio('compare').tabIndex).toBe(-1)
})

it('matches the tape and sample link to the selected report without submitting the form', async () => {
  const navigate = vi.fn()
  act(() => root.render(<Landing navigate={navigate} initialYear={2024} />))
  const tape = () => host.querySelector('.fb-tape')
  const sample = () => host.querySelector('.fb-sleeve__sample')?.getAttribute('href')
  expect(tape()?.getAttribute('aria-hidden')).toBe('true')
  expect(sample()).toBe('#/demo?year=2024')
  await pickKind('repo')
  expect(tape()?.textContent).toContain('REPOSITORY')
  expect(sample()).toBe('#/repo?year=2024&demo=1')
  const year = host.querySelector<HTMLSelectElement>('select[name="year"]')!
  const selected = String(currentYear())
  act(() => {
    year.value = selected
    year.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(tape()?.textContent).toContain(selected)
  expect(sample()).toBe(`#/repo?year=${selected}&demo=1`)
  await pickKind('compare')
  expect(sample()).toBe(`#/compare/octocat/hubot?year=${selected}&demo=1`)
  await pickKind('ai')
  expect(sample()).toBe(`#/copilot/report?year=${selected}&demo=1`)
  expect(navigate).not.toHaveBeenCalled()
})

it('moves and selects with the arrow keys like a radio group', async () => {
  act(() => root.render(<Landing navigate={vi.fn()} initialKind="repo" />))
  const key = (key: string) =>
    act(() => {
      kindRadio(host.querySelector('[role="radio"][aria-checked="true"]')!.getAttribute('data-kind')!).dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
      )
    })
  key('ArrowRight')
  await act(async () => {
    await vi.dynamicImportSettled()
  })
  expect(kindRadio('ai').getAttribute('aria-checked')).toBe('true')
  key('Home')
  expect(kindRadio('profile').getAttribute('aria-checked')).toBe('true')
  expect(host.querySelector('h1')?.textContent).toBe('Your year on rewind.')
})

it('offers optional AI usage, collapsed, beside the Developer profile form only', async () => {
  setBoostToken('test-token', { login: 'mona', source: 'github' })
  act(() => root.render(<Landing navigate={vi.fn()} />))
  const optional = () => host.querySelector('.wr-hero [data-testid="landing-copilot"]')
  expect(optional()?.querySelector('summary')?.textContent).toBe('Add AI usage (optional)')
  expect(optional()?.querySelector('details:not([open])')).not.toBeNull()
  for (const kind of ['compare', 'repo', 'ai']) {
    await pickKind(kind)
    expect(optional()).toBeNull()
  }
})

it('hides an already loaded export at the sign-in prompt', async () => {
  loadCopilotCliText(JSON.stringify(buildExampleExport(2025)))
  await act(async () => root.render(<Landing navigate={vi.fn()} />))
  expect(host.querySelector('.wr-signin__button')).not.toBeNull()
  expect(host.querySelector('.wr-signin__status:not(.wr-sr-only)')?.textContent).toContain('Read-only access')
  expect(host.querySelector('[data-testid="landing-copilot"]')).toBeNull()
})

it.each([
  ['compare', 'Compare two GitHub users', 'Compare', '2. Choose two developers'],
  ['repo', null, 'Flash back on this repo', '2. Choose a repository'],
])('switches the home form to %s without navigating', async (kind, formName, action, step) => {
  setAuthConfigForTests(null)
  const navigate = vi.fn()
  act(() => root.render(<Landing navigate={navigate} />))
  await pickKind(kind)
  expect(navigate).not.toHaveBeenCalled()
  expect(host.querySelector('.wr-start-panel__action h2')?.textContent).toBe(step)
  expect(host.querySelector('form')?.getAttribute('aria-label')).toBe(formName)
  expect(host.querySelector('button[type="submit"]')?.textContent).toBe(action)
  expect(host.querySelector('input[name="username"]')).toBeNull()
})

it('keeps selected live modes gated when sign-in is configured', async () => {
  await act(async () => root.render(<Landing initialKind="compare" navigate={vi.fn()} />))
  expect(host.querySelector('h1')?.textContent).toBe('Two devs. One tape.')
  expect(host.querySelector('form')).toBeNull()
  expect(host.querySelector('.wr-signin__button')).not.toBeNull()
})

it('offers the agent prompt in AI usage without signing in', async () => {
  await act(async () => {
    root.render(<Landing initialKind="ai" navigate={vi.fn()} />)
    await vi.dynamicImportSettled()
  })
  await vi.waitFor(() => expect(host.querySelector('.wr-cli-intake')).not.toBeNull())
  expect(host.querySelector('.wr-start-panel__action h2')?.textContent).toBe('2. Add your session data')
  expect(host.querySelector('.wr-start-panel__hint')?.textContent).toContain('No sign-in needed')
  const exportSummary = host.querySelector<HTMLElement>('.wr-cli-intake summary')
  expect(exportSummary?.textContent).toContain('Export your usage')
  act(() => exportSummary?.click())
  const method = host.querySelector<HTMLSelectElement>('.wr-cli-instructions select')!
  act(() => {
    method.value = 'prompt'
    method.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(host.querySelector('.wr-cli-instructions')?.textContent).toContain("paste it into the agent's chat")
  expect(host.querySelector('.wr-cli-instructions')?.textContent).toContain('Copy prompt')
})

it('opens the AI usage report as soon as an export loads', async () => {
  const navigate = vi.fn()
  await act(async () => {
    root.render(<Landing initialKind="ai" initialYear={2024} navigate={navigate} />)
    await vi.dynamicImportSettled()
  })
  await vi.waitFor(() => expect(host.querySelector('.wr-cli-intake')).not.toBeNull())
  const input = host.querySelector<HTMLInputElement>('.wr-cli-intake input[type="file"]')!
  Object.defineProperty(input, 'files', { configurable: true, value: [new File([JSON.stringify(buildExampleExport(2025))], 'copilot-usage.json')] })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith({ name: 'copilotReport', year: 2025 }))
})

it('offers the report for an export that is already loaded for the chosen year', async () => {
  loadCopilotCliText(JSON.stringify(buildExampleExport(2025)))
  const navigate = vi.fn()
  await act(async () => {
    root.render(<Landing initialKind="ai" initialYear={2025} navigate={navigate} />)
    await vi.dynamicImportSettled()
  })
  await vi.waitFor(() => expect(host.querySelector('[data-testid="ai-usage-start"]')).not.toBeNull())
  expect(host.querySelector('.wr-cli-intake')).toBeNull()
  const unwrap = [...host.querySelectorAll('button')].find((button) => button.textContent === 'Flash back on my AI usage')!
  act(() => unwrap.click())
  expect(navigate).toHaveBeenCalledWith({ name: 'copilotReport', year: 2025 })
})

it('keeps one shared year beside the report blocks in every mode without clearing typed names', async () => {
  setAuthConfigForTests(null)
  act(() => root.render(<Landing navigate={vi.fn()} initialKind="compare" />))
  const year = host.querySelector<HTMLSelectElement>('.wr-lookup__selectors select[name="year"]')!
  const names = host.querySelectorAll<HTMLInputElement>('form input')
  act(() => names.forEach((input, i) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, i ? 'hubot' : 'mona')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }))
  act(() => {
    year.value = '2024'
    year.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect([...host.querySelectorAll<HTMLInputElement>('.wr-cmp-form input')].map((input) => input.value)).toEqual(['mona', 'hubot'])
  for (const kind of ['repo', 'ai', 'profile', 'compare']) {
    await pickKind(kind)
    expect(host.querySelectorAll('.wr-lookup__selectors select')).toHaveLength(1)
    expect(host.querySelector('form select[name="year"]')).toBeNull()
    expect(year.value).toBe('2024')
  }
})

it('still pops up the Copilot power-up for private-data submits, without re-offering private data', async () => {
  setBoostToken('test-token', { login: 'mona', source: 'github' })
  const navigate = vi.fn()
  act(() => root.render(<Landing navigate={navigate} />))
  act(() => host.querySelector<HTMLInputElement>('.wr-form__private input')!.click())
  await submitForm()
  expect(navigate).not.toHaveBeenCalled()
  expect(getIncludePrivate()).toBe(true)
  const dialog = host.querySelector('[role="dialog"]')
  expect(dialog?.textContent).toContain('Add Copilot JSON')
  expect(dialog?.querySelector('[data-testid="include-private"]')).toBeNull()
})

it('offers only Copilot data, not a hidden PAT option, for signed-in public reports', async () => {
  setBoostToken('test-token', { login: 'mona', source: 'github', includePrivate: false })
  const navigate = vi.fn()
  act(() => root.render(<Landing navigate={navigate} />))
  await submitForm()
  expect(navigate).not.toHaveBeenCalled()
  expect(host.querySelector('[role="dialog"]')?.textContent).toContain('Add Copilot JSON')
})

it('offers private contributions in the power-ups when a signed-in user wraps their own account without them', async () => {
  setBoostToken('test-token', { login: 'mona', source: 'github', includePrivate: false })
  act(() => root.render(<Landing navigate={vi.fn()} />))
  await submitForm()
  const toggle = host.querySelector<HTMLButtonElement>('[data-testid="include-private"]')
  expect(toggle).not.toBeNull()
  act(() => toggle!.click())
  expect(getIncludePrivate()).toBe(true)
})

it('shows personal extras only while the parsed username matches the signed-in account', async () => {
  setBoostToken('test-token', { login: 'mona' })
  const navigate = vi.fn()
  act(() => root.render(<Landing navigate={navigate} />))
  const input = host.querySelector<HTMLInputElement>('input[name="username"]')!
  const optional = () => host.querySelector('[data-testid="landing-copilot"]')
  for (const value of ['', 'mona-', 'monalisa']) {
    typeInto(input, value)
    expect(optional()).toBeNull()
    expect(host.querySelector('.wr-form__private')).toBeNull()
  }
  typeInto(input, ' @MONA ')
  expect(optional()).not.toBeNull()
  act(() => { loadCopilotCliText(JSON.stringify(buildExampleExport(2025))) })
  typeInto(input, 'https://github.com/hubot')
  expect(optional()).toBeNull()
  await submitForm()
  expect(host.querySelector('[role="dialog"]')).toBeNull()
  expect(navigate).toHaveBeenCalledWith({ name: 'results', username: 'hubot', year: currentYear() })
  typeInto(input, 'https://github.com/Mona/')
  expect(optional()?.textContent).toContain('usage added')
})

it('never offers profile imports without a verified account, even with a file loaded', async () => {
  setAuthConfigForTests(null)
  loadCopilotCliText(JSON.stringify(buildExampleExport(2025)))
  const navigate = vi.fn()
  act(() => root.render(<Landing navigate={navigate} initialYear={2024} />))
  typeInto(host.querySelector<HTMLInputElement>('input[name="username"]')!, 'mona')
  expect(host.querySelector('[data-testid="landing-copilot"]')).toBeNull()
  await submitForm()
  expect(navigate).toHaveBeenCalledWith({ name: 'results', username: 'mona', year: 2024 })
  expect(host.querySelector('[role="dialog"]')).toBeNull()
})

it('opens the power-ups when the header account link asks to wrap without private data', async () => {
  setBoostToken('test-token', { login: 'mona', source: 'github', includePrivate: false })
  const navigate = vi.fn()
  act(() => root.render(<Landing navigate={navigate} />))
  typeInto(host.querySelector<HTMLInputElement>('input[name="username"]')!, 'hubot')
  await act(async () => requestUnwrap('mona'))
  expect(host.querySelector<HTMLInputElement>('input[name="username"]')?.value).toBe('mona')
  expect(host.querySelector('[data-testid="landing-copilot"]')).not.toBeNull()
  expect(navigate).not.toHaveBeenCalled()
  expect(host.querySelector('[data-testid="include-private"]')).not.toBeNull()
})

it('on phones, hides the AI usage invitation and starts private-data reports right away', async () => {
  actAsPhone()
  setBoostToken('test-token', { login: 'mona', source: 'github' })
  const navigate = vi.fn()
  act(() => root.render(<Landing navigate={navigate} />))
  expect(host.querySelector('input[name="username"]')).not.toBeNull()
  expect(host.querySelector('[data-testid="landing-copilot"]')).toBeNull()
  act(() => host.querySelector<HTMLInputElement>('.wr-form__private input')!.click())
  await submitForm()
  expect(navigate).toHaveBeenCalledWith(expect.objectContaining({ name: 'results', username: 'mona' }))
  expect(host.querySelector('[role="dialog"]')).toBeNull()
})

it('on phones, offers private data without mentioning AI usage', async () => {
  actAsPhone()
  setBoostToken('test-token', { login: 'mona', source: 'github', includePrivate: false })
  const navigate = vi.fn()
  act(() => root.render(<Landing navigate={navigate} />))
  await submitForm()
  expect(navigate).not.toHaveBeenCalled()
  const dialog = host.querySelector('[role="dialog"]')
  expect(dialog?.querySelector('[data-testid="include-private"]')).not.toBeNull()
  expect(dialog?.textContent).not.toContain('Add Copilot JSON')
})

it('on phones, wraps someone else right away when only AI usage is missing', async () => {
  actAsPhone()
  setBoostToken('test-token', { login: 'mona', source: 'github', includePrivate: false })
  const navigate = vi.fn()
  act(() => root.render(<Landing navigate={navigate} />))
  const input = host.querySelector<HTMLInputElement>('.wr-form input[name="username"]')!
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'hubot')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await submitForm()
  expect(navigate).toHaveBeenCalledWith(expect.objectContaining({ name: 'results', username: 'hubot' }))
  expect(host.querySelector('[role="dialog"]')).toBeNull()
})

const typeInto = (input: HTMLInputElement, value: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })


const settleSavedLookup = () => act(async () => {
  await new Promise((resolve) => setTimeout(resolve, SAVED_LOOKUP_DELAY_MS + 20))
})
const loadSavedButton = () => host.querySelector<HTMLButtonElement>('[data-testid="saved-copy"] button')

it('offers the saved copy under the main button, which then fetches from GitHub again', async () => {
  setBoostToken('test-token', { login: 'mona' })
  const storedAt = Date.UTC(2026, 11, 12, 15, 40)
  vi.mocked(findSavedProfile).mockImplementation(async (user) => (user === 'octocat' ? { storedAt } : null))
  const navigate = vi.fn()
  act(() => root.render(<Landing navigate={navigate} />))
  await settleSavedLookup()
  expect(loadSavedButton()).toBeNull()
  typeInto(host.querySelector<HTMLInputElement>('.wr-form input[name="username"]')!, 'octocat')
  await settleSavedLookup()
  expect(findSavedProfile).toHaveBeenLastCalledWith('octocat', currentYear(), false, true)
  const button = loadSavedButton()!
  expect(button.textContent).toBe('Load last Flashback')
  const when = document.getElementById(button.getAttribute('aria-describedby')!)!
  expect(when.querySelector('time')?.getAttribute('datetime')).toBe(new Date(storedAt).toISOString())
  expect(when.textContent).toContain('Public contributions only.')
  expect(when.textContent).toContain('(your local time)')
  const route = { name: 'results', username: 'octocat', year: currentYear() }
  act(() => button.click())
  expect(navigate).toHaveBeenCalledWith(route)
  expect(hasRefresh(profileRefreshKey('octocat', currentYear()))).toBe(false)
  expect(hasSaved(profileRefreshKey('octocat', currentYear()))).toBe(true)
  expect(host.querySelector('[role="dialog"]')).toBeNull()
  navigate.mockClear()
  await submitForm()
  expect(navigate).toHaveBeenCalledWith(route)
  expect(hasRefresh(profileRefreshKey('octocat', currentYear()))).toBe(true)
})

it.each([
  { speed: 'default Fast', fast: true },
  { speed: 'remembered Exact', fast: false },
])('looks up the saved copy for $speed and the private toggle', async ({ fast }) => {
  if (!fast) setFastPref(false)
  setBoostToken('test-token', { login: 'mona', source: 'github', includePrivate: false })
  vi.mocked(findSavedProfile).mockImplementation(async (_user, _year, includePrivate) => (includePrivate ? null : { storedAt: Date.now() }))
  act(() => root.render(<Landing navigate={vi.fn()} />))
  await settleSavedLookup()
  expect(findSavedProfile).toHaveBeenLastCalledWith('mona', currentYear(), false, fast)
  expect(loadSavedButton()).not.toBeNull()
  act(() => host.querySelector<HTMLInputElement>('.wr-form__private input')!.click())
  expect(loadSavedButton()).toBeNull()
  await settleSavedLookup()
  expect(findSavedProfile).toHaveBeenLastCalledWith('mona', currentYear(), true, fast)
  expect(loadSavedButton()).toBeNull()
})

it('labels each saved profile according to the selected contribution scope', async () => {
  setBoostToken('test-token', { login: 'mona', source: 'github', includePrivate: false })
  vi.mocked(findSavedProfile).mockResolvedValue({ storedAt: Date.now() })
  act(() => root.render(<Landing navigate={vi.fn()} />))
  await settleSavedLookup()
  expect(host.querySelector('[data-testid="saved-copy"]')?.textContent).toContain('Public contributions only.')
  act(() => host.querySelector<HTMLInputElement>('.wr-form__private input')!.click())
  expect(loadSavedButton()).toBeNull()
  await settleSavedLookup()
  expect(findSavedProfile).toHaveBeenLastCalledWith('mona', currentYear(), true, true)
  expect(host.querySelector('[data-testid="saved-copy"]')?.textContent).toContain('Private contributions enabled.')
})

it('keeps the fresh fetch through the power-ups when a saved copy was offered', async () => {
  setBoostToken('test-token', { login: 'mona', source: 'github', includePrivate: false })
  vi.mocked(findSavedProfile).mockResolvedValue({ storedAt: Date.now() })
  const navigate = vi.fn()
  act(() => root.render(<Landing navigate={navigate} />))
  await settleSavedLookup()
  await submitForm()
  expect(navigate).not.toHaveBeenCalled()
  expect(hasRefresh(profileRefreshKey('mona', currentYear()))).toBe(false)
  act(() => host.querySelector<HTMLButtonElement>('[data-testid="continue"]')!.click())
  expect(navigate).toHaveBeenCalledWith({ name: 'results', username: 'mona', year: currentYear() })
  expect(hasRefresh(profileRefreshKey('mona', currentYear()))).toBe(true)
})

it('offers a saved repository report, and goes straight there without refreshing when none is saved', async () => {
  setAuthConfigForTests(null)
  const navigate = vi.fn()
  act(() => root.render(<Landing navigate={navigate} initialKind="repo" />))
  typeInto(host.querySelector<HTMLInputElement>('form input[name="repository"]')!, 'octo/hello')
  await settleSavedLookup()
  const repoRoute = { name: 'repo', owner: 'octo', repo: 'hello', year: currentYear() }
  expect(loadSavedButton()).toBeNull()
  await submitForm()
  expect(navigate).toHaveBeenCalledWith(repoRoute)
  expect(hasRefresh(repoRefreshKey('octo', 'hello', currentYear()))).toBe(false)
  navigate.mockClear()
  vi.mocked(findSavedRepo).mockResolvedValue({ storedAt: Date.now() })
  typeInto(host.querySelector<HTMLInputElement>('form input[name="repository"]')!, 'https://github.com/octo/world')
  await settleSavedLookup()
  expect(findSavedRepo).toHaveBeenLastCalledWith('octo', 'world', currentYear())
  act(() => loadSavedButton()!.click())
  expect(navigate).toHaveBeenCalledWith({ ...repoRoute, repo: 'world' })
  expect(hasRefresh(repoRefreshKey('octo', 'world', currentYear()))).toBe(false)
  expect(hasSaved(repoRefreshKey('octo', 'world', currentYear()))).toBe(true)
  await submitForm()
  expect(hasRefresh(repoRefreshKey('octo', 'world', currentYear()))).toBe(true)
})
