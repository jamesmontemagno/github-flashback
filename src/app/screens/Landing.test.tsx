// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { setAuthConfigForTests } from '../../auth/config.ts'
import { clearBoostToken, getIncludePrivate, setBoostToken } from '../../boost/tokenStore.ts'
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

const stubMatchMedia = (matches: (media: string) => boolean) =>
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (media: string) => ({
      matches: matches(media),
      media,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  })

beforeEach(() => {
  // Primer Brand components query reduced motion on mount, which jsdom does not implement.
  stubMatchMedia(() => false)
  setAuthConfigForTests({ clientId: 'test', brokerUrl: 'https://auth.example.com' })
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

const actAsPhone = () => stubMatchMedia((media) => media === PHONE_MEDIA_QUERY)

const submitForm = () => act(() => host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))

it('keeps the signed-out hero focused on sign-in and local Copilot data', () => {
  act(() => root.render(<Landing navigate={vi.fn()} />))
  const hero = host.querySelector('.wr-hero')!
  expect(hero.textContent).toContain('Add Local AI Usage')
  expect(hero.textContent).not.toContain('Open a saved Wrapped')
  expect(hero.textContent).not.toContain('See a demo')
  expect(hero.querySelectorAll('.wr-trust li')).toHaveLength(1)
  // Opening a saved copy lives on the About page, not the landing page.
  expect(host.textContent).not.toContain('Open a saved Wrapped')
})

it('offers the agent prompt in the local usage panel without signing in', () => {
  act(() => root.render(<Landing navigate={vi.fn()} />))
  act(() => host.querySelector<HTMLButtonElement>('.wr-copbar__toggle')!.click())
  const prompt = Array.from(host.querySelectorAll<HTMLButtonElement>('.wr-cli-tabs button')).find((item) => item.textContent === 'Prompt')
  expect(prompt).toBeDefined()
  act(() => prompt!.click())
  expect(host.querySelector('.wr-copbar__how')?.textContent).toContain("paste it into the agent's chat")
  expect(host.querySelector('.wr-copbar__how')?.textContent).toContain('Copy prompt')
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
