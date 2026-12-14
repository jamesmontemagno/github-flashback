import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearBoostToken, getIncludePrivate, setBoostToken } from '../../boost/tokenStore.ts'
import { getFastPref } from '../speedPref.ts'
import { UsernameForm } from './UsernameForm.tsx'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root

const checkbox = () => host.querySelector<HTMLInputElement>('.wr-form__private input')

function type(value: string) {
  const input = host.querySelector<HTMLInputElement>('input[name="username"]')!
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  act(() => {
    setter.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('UsernameForm commit count choice', () => {
  const chips = () => [...host.querySelectorAll<HTMLButtonElement>('.wr-form__speed [role="radio"]')]

  beforeEach(() => {
    window.localStorage.clear()
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() => root.render(<UsernameForm onSubmit={() => {}} />))
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    vi.restoreAllMocks()
    window.localStorage.clear()
  })

  it('stays on Fast when the warning is dismissed, and remembers Exact only after confirmation', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    expect(chips().map((chip) => [chip.textContent, chip.getAttribute('aria-checked')])).toEqual([['Fast', 'true'], ['Exact', 'false']])
    act(() => chips()[1].click())
    expect(getFastPref()).toBe(true)
    expect(document.activeElement).toBe(chips()[0])
    act(() => chips()[1].click())
    expect(getFastPref()).toBe(false)
    expect(chips().map((chip) => chip.getAttribute('aria-checked'))).toEqual(['false', 'true'])
    act(() => chips()[1].click())
    act(() => chips()[0].click())
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(getFastPref()).toBe(true)
  })

  it('is a labelled radio group with a single tab stop', () => {
    const group = host.querySelector('.wr-form__speed [role="radiogroup"]')
    expect(document.getElementById(group!.getAttribute('aria-labelledby')!)?.textContent).toBe('Commit count')
    expect(chips().map((chip) => chip.tabIndex)).toEqual([0, -1])
  })
})

describe('UsernameForm private contributions choice', () => {
  beforeEach(() => {
    setBoostToken('ghu_abcdefghijklmnopqrstuvwxyz0123456789', { login: 'Octocat', source: 'github' })
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() => root.render(<UsernameForm initialUsername="Octocat" privateFor="Octocat" onSubmit={() => {}} />))
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    clearBoostToken()
  })

  it('is offered only while the signed-in account is typed, and starts off', () => {
    expect(checkbox()?.checked).toBe(false)
    type('https://github.com/octocat')
    expect(checkbox()).not.toBeNull()
    type('hubot')
    expect(checkbox()).toBeNull()
  })

  it('turns private contributions on for the session', () => {
    act(() => checkbox()!.click())
    expect(getIncludePrivate()).toBe(true)
  })

  it('keeps the validation message associated with the username while errors appear and clear', () => {
    const input = host.querySelector<HTMLInputElement>('input[name="username"]')!
    const message = host.querySelector<HTMLElement>('.wr-form__error')!
    expect(message.getAttribute('role')).toBe('status')
    expect(message.getAttribute('aria-live')).toBe('polite')
    expect(input.getAttribute('aria-describedby')).toBe(message.id)
    expect(message.textContent).toBe('')

    type('not a user!!')
    act(() => host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(document.activeElement).toBe(input)
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(document.getElementById(input.getAttribute('aria-describedby')!)?.textContent).toContain(
      'Usernames can only contain letters, numbers, and single hyphens.',
    )

    type('Octocat')
    expect(host.querySelector('.wr-form__error')).toBe(message)
    expect(message.textContent).toBe('')
    expect(input.getAttribute('aria-describedby')).toBe(message.id)
  })
})
