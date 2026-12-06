import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  clearBoostToken,
  getBoostToken,
  getIncludePrivate,
  getTokenLogin,
  getTokenSource,
  setBoostToken,
  setIncludePrivate,
  subscribeBoostToken,
} from './tokenStore.ts'

const TOKEN = 'ghp_abcdefghijklmnopqrstuvwxyz0123456789'

afterEach(() => {
  clearBoostToken()
})

describe('token holder', () => {
  it('starts empty, trims, and forgets', () => {
    expect(getBoostToken()).toBeNull()
    setBoostToken(`  ${TOKEN}\n`)
    expect(getBoostToken()).toBe(TOKEN)
    clearBoostToken()
    expect(getBoostToken()).toBeNull()
    setBoostToken('   ')
    expect(getBoostToken()).toBeNull()
  })

  it('notifies on real changes only', () => {
    const listener = vi.fn()
    const off = subscribeBoostToken(listener)
    setBoostToken(TOKEN)
    setBoostToken(TOKEN)
    expect(listener).toHaveBeenCalledTimes(1)
    clearBoostToken()
    clearBoostToken()
    expect(listener).toHaveBeenCalledTimes(2)
    off()
    setBoostToken(TOKEN)
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('keeps the token out of every browser storage', () => {
    const local = vi.spyOn(Storage.prototype, 'setItem')
    setBoostToken(TOKEN)
    expect(local).not.toHaveBeenCalled()
    expect(JSON.stringify({ ...localStorage })).not.toContain(TOKEN)
    expect(JSON.stringify({ ...sessionStorage })).not.toContain(TOKEN)
    expect(window.location.href).not.toContain(TOKEN)
    local.mockRestore()
  })

  it('tracks who the token belongs to, and a replaced token drops the old identity', () => {
    setBoostToken(TOKEN, { login: 'octocat', source: 'github' })
    expect(getTokenLogin()).toBe('octocat')
    expect(getTokenSource()).toBe('github')
    setBoostToken('ghp_zyxwvutsrqponmlkjihgfedcba9876543210')
    expect(getTokenLogin()).toBeNull()
    expect(getTokenSource()).toBe('github')
    clearBoostToken()
    expect(getTokenSource()).toBeNull()
  })
})

describe('include private contributions', () => {
  it('is off by default, needs a token, and is never written to storage', () => {
    const local = vi.spyOn(Storage.prototype, 'setItem')
    expect(getIncludePrivate()).toBe(false)
    setIncludePrivate(true)
    expect(getIncludePrivate()).toBe(false)
    setBoostToken(TOKEN)
    expect(getIncludePrivate()).toBe(false)
    setIncludePrivate(true)
    expect(getIncludePrivate()).toBe(true)
    expect(local).not.toHaveBeenCalled()
    local.mockRestore()
  })

  it('can be chosen together with the token, tells subscribers, and resets when the token goes', () => {
    const listener = vi.fn()
    const off = subscribeBoostToken(listener)
    setBoostToken(TOKEN, { includePrivate: true })
    expect(getIncludePrivate()).toBe(true)
    expect(listener).toHaveBeenCalledTimes(1)
    setIncludePrivate(false)
    expect(getIncludePrivate()).toBe(false)
    expect(listener).toHaveBeenCalledTimes(2)
    setIncludePrivate(false)
    expect(listener).toHaveBeenCalledTimes(2)
    setIncludePrivate(true)
    clearBoostToken()
    expect(getIncludePrivate()).toBe(false)
    setBoostToken(TOKEN)
    expect(getIncludePrivate()).toBe(false)
    off()
  })
})
