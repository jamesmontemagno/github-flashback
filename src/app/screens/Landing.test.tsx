// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { setAuthConfigForTests } from '../../auth/config.ts'
import { clearBoostToken, getIncludePrivate, setBoostToken } from '../../boost/tokenStore.ts'
import { resetCopilotCliStore } from '../../copilotCli/store.ts'
import { Landing } from './Landing.tsx'
import { PHONE_MEDIA_QUERY } from '../hooks.ts'
import { requestUnwrap } from '../unwrapRequest.ts'

vi.mock('../components/ContributionWall.tsx', () => ({ ContributionWall: () => null }))
vi.mock('../components/MoreStatsDialog.tsx', () => ({
  MoreStatsDialog: ({
    missingCopilot,
    offerPrivate,
    copilotOnDesktop,
    onIncludePrivate,
  }: {
    missingCopilot: boolean
    offerPrivate?: boolean
    copilotOnDesktop?: boolean
    onIncludePrivate?: (next: boolean) => void
  }) => (
    <div role="dialog">
      {copilotOnDesktop ? '' : 'Add Copilot JSON'}
      {missingCopilot && copilotOnDesktop && <p data-testid="desktop-note">AI usage on desktop</p>}
      {offerPrivate && (
        <button type="button" data-testid="include-private" onClick={() => onIncludePrivate?.(true)}>
          Include private
        </button>
      )}
    </div>
  ),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let host: HTMLDivElement
let root: Root

beforeEach(() => {
  localStorage.clear()
  resetCopilotCliStore()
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
  setAuthConfigForTests(null)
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

const submitForm = () => act(() => host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))

it('keeps the home entry focused on report selection with a secondary saved-wrap action', () => {
  act(() => root.render(<Landing navigate={vi.fn()} />))
  const hero = host.querySelector('.wr-hero')!
  expect(hero.textContent).not.toContain('Add AI usage (optional)')
  expect(hero.querySelector('[data-testid="open-saved-button"]')?.textContent).toContain('Open a saved Wrapped')
  expect(hero.textContent).not.toContain('See a demo')
  expect(host.querySelector('.wr-trust, .wr-ways, .wr-wall, .wr-cta')).toBeNull()
  expect([...host.querySelectorAll('.wr-lookup__selectors select:first-of-type option')].slice(0, 4).map((option) => option.textContent)).toEqual(['Wrapped', 'Compare', 'Repo', 'AI usage'])
})

it.each([
  ['compare', 'Compare two GitHub users', 'Compare'],
  ['repo', null, 'Wrap this repo'],
])('switches the home form to %s without navigating', (kind, formName, action) => {
  setAuthConfigForTests(null)
  const navigate = vi.fn()
  act(() => root.render(<Landing navigate={navigate} />))
  const select = host.querySelector<HTMLSelectElement>('.wr-lookup select')!
  act(() => {
    select.value = kind
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(navigate).not.toHaveBeenCalled()
  expect(host.querySelector('form')?.getAttribute('aria-label')).toBe(formName)
  expect(host.querySelector('button[type="submit"]')?.textContent).toBe(action)
  expect(host.querySelector('input[name="username"]')).toBeNull()
})

it('keeps selected live modes gated when sign-in is configured', () => {
  act(() => root.render(<Landing initialKind="compare" navigate={vi.fn()} />))
  expect(host.querySelector('form')).toBeNull()
  expect(host.querySelector('.wr-signin__button')).not.toBeNull()
})

it('offers the agent prompt in AI usage without signing in', async () => {
  await act(async () => {
    root.render(<Landing initialKind="ai" navigate={vi.fn()} />)
    await vi.dynamicImportSettled()
  })
  await vi.waitFor(() => expect(host.querySelector('.wr-cli-intake')).not.toBeNull())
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

it('keeps one shared year beside the wrap type in every mode without clearing typed names', async () => {
  setAuthConfigForTests(null)
  const navigate = vi.fn()
  act(() => root.render(<Landing navigate={navigate} initialKind="compare" />))
  const type = host.querySelector<HTMLSelectElement>('.wr-lookup__selectors select')!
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
  submitForm()
  expect(navigate).toHaveBeenCalledWith({ name: 'compare', a: 'mona', b: 'hubot', year: 2024 })
  for (const kind of ['repo', 'ai', 'profile', 'compare']) {
    await act(async () => {
      type.value = kind
      type.dispatchEvent(new Event('change', { bubbles: true }))
      await vi.dynamicImportSettled()
    })
    expect(host.querySelectorAll('.wr-lookup__selectors select')).toHaveLength(2)
    expect(host.querySelector('form select[name="year"]')).toBeNull()
    expect(year.value).toBe('2024')
  }
})

it('still pops up the Copilot power-up for private-data submits, without re-offering private data', () => {
  setBoostToken('test-token', { login: 'mona', source: 'github' })
  const navigate = vi.fn()
  act(() => root.render(<Landing navigate={navigate} />))
  act(() => host.querySelector<HTMLInputElement>('.wr-form__private input')!.click())
  act(() => host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  expect(navigate).not.toHaveBeenCalled()
  expect(getIncludePrivate()).toBe(true)
  const dialog = host.querySelector('[role="dialog"]')
  expect(dialog?.textContent).toContain('Add Copilot JSON')
  expect(dialog?.querySelector('[data-testid="include-private"]')).toBeNull()
})

it('offers only Copilot data, not a hidden PAT option, for signed-in public reports', () => {
  setBoostToken('test-token', { login: 'mona', source: 'github', includePrivate: false })
  const navigate = vi.fn()
  act(() => root.render(<Landing navigate={navigate} />))
  act(() => host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  expect(navigate).not.toHaveBeenCalled()
  expect(host.querySelector('[role="dialog"]')?.textContent).toContain('Add Copilot JSON')
})

it('offers private contributions in the power-ups when a signed-in user wraps their own account without them', () => {
  setBoostToken('test-token', { login: 'mona', source: 'github', includePrivate: false })
  act(() => root.render(<Landing navigate={vi.fn()} />))
  act(() => host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  const toggle = host.querySelector<HTMLButtonElement>('[data-testid="include-private"]')
  expect(toggle).not.toBeNull()
  act(() => toggle!.click())
  expect(getIncludePrivate()).toBe(true)
})

it('does not offer private contributions for someone else', () => {
  setBoostToken('test-token', { login: 'mona', source: 'github', includePrivate: false })
  act(() => root.render(<Landing navigate={vi.fn()} />))
  const input = host.querySelector<HTMLInputElement>('.wr-form input[name="username"]')!
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'hubot')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  act(() => host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  expect(host.querySelector('[role="dialog"]')).not.toBeNull()
  expect(host.querySelector('[data-testid="include-private"]')).toBeNull()
})

it('opens the power-ups when the header account link asks to wrap without private data', () => {
  setBoostToken('test-token', { login: 'mona', source: 'github', includePrivate: false })
  const navigate = vi.fn()
  act(() => root.render(<Landing navigate={navigate} />))
  act(() => requestUnwrap('mona'))
  expect(navigate).not.toHaveBeenCalled()
  expect(host.querySelector('[data-testid="include-private"]')).not.toBeNull()
})

it('on phones, wraps private-data reports right away instead of opening the AI usage drop-down', () => {
  actAsPhone()
  setBoostToken('test-token', { login: 'mona', source: 'github' })
  const navigate = vi.fn()
  act(() => root.render(<Landing navigate={navigate} />))
  act(() => host.querySelector<HTMLInputElement>('.wr-form__private input')!.click())
  submitForm()
  expect(navigate).toHaveBeenCalledWith(expect.objectContaining({ name: 'results', username: 'mona' }))
  expect(host.querySelector('[role="dialog"]')).toBeNull()
  expect(host.querySelector('[data-testid="landing-copilot"] [aria-expanded="true"]')).toBeNull()
})

it('on phones, offers private data with AI usage only as a desktop note', () => {
  actAsPhone()
  setBoostToken('test-token', { login: 'mona', source: 'github', includePrivate: false })
  const navigate = vi.fn()
  act(() => root.render(<Landing navigate={navigate} />))
  submitForm()
  expect(navigate).not.toHaveBeenCalled()
  const dialog = host.querySelector('[role="dialog"]')
  expect(dialog?.querySelector('[data-testid="include-private"]')).not.toBeNull()
  expect(dialog?.querySelector('[data-testid="desktop-note"]')).not.toBeNull()
  expect(dialog?.textContent).not.toContain('Add Copilot JSON')
})

it('on phones, wraps someone else right away when only AI usage is missing', () => {
  actAsPhone()
  setBoostToken('test-token', { login: 'mona', source: 'github', includePrivate: false })
  const navigate = vi.fn()
  act(() => root.render(<Landing navigate={navigate} />))
  const input = host.querySelector<HTMLInputElement>('.wr-form input[name="username"]')!
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'hubot')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  submitForm()
  expect(navigate).toHaveBeenCalledWith(expect.objectContaining({ name: 'results', username: 'hubot' }))
  expect(host.querySelector('[role="dialog"]')).toBeNull()
})
