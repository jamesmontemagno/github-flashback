// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { findSavedComparison } from '../app/savedCopy.ts'
import { SAVED_LOOKUP_DELAY_MS } from '../app/useSavedCopy.ts'
import { CompareForm } from './CompareForm.tsx'

vi.mock('../app/savedCopy.ts', () => ({ findSavedComparison: vi.fn(async () => null) }))
vi.mock('./useCompareProfile.ts', () => ({
  useCompareProfile: (username: string | null) => ({
    check: username
      ? { status: 'ready', profile: { login: username, id: username.length, name: null, avatarUrl: `https://avatars.example/${username}` } }
      : { status: 'idle' },
    retry: () => {},
  }),
}))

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
  vi.mocked(findSavedComparison).mockReset().mockResolvedValue(null)
})

const settle = () => act(async () => {
  await new Promise((resolve) => setTimeout(resolve, SAVED_LOOKUP_DELAY_MS + 20))
})

it('offers the last comparison only when both people are saved', async () => {
  vi.mocked(findSavedComparison).mockResolvedValue({ storedAt: Date.now(), count: 1 })
  const onSubmit = vi.fn()
  const onOpenSaved = vi.fn()
  const render = () =>
    act(() => root.render(<CompareForm initialA="mona" initialB="hubot" selectedYear={2025} onSubmit={onSubmit} onOpenSaved={onOpenSaved} />))
  render()
  await settle()
  expect(findSavedComparison).toHaveBeenCalledWith('mona', 'hubot', 2025)
  expect(host.querySelector('[data-testid="saved-copy"]')).toBeNull()
  act(() => host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  expect(onSubmit).toHaveBeenLastCalledWith('mona', 'hubot', 2025, false)

  act(() => root.unmount())
  root = createRoot(host)
  vi.mocked(findSavedComparison).mockResolvedValue({ storedAt: Date.now(), count: 2 })
  render()
  await settle()
  act(() => host.querySelector<HTMLButtonElement>('[data-testid="saved-copy"] button')!.click())
  expect(onOpenSaved).toHaveBeenCalledWith('mona', 'hubot', 2025)
  act(() => host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  expect(onSubmit).toHaveBeenLastCalledWith('mona', 'hubot', 2025, true)
})
