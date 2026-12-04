import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { clearBoostToken, getIncludePrivate, setBoostToken } from '../../boost/tokenStore.ts'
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
})
