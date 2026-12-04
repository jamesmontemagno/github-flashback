import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  clearBoostToken,
  getBoostToken,
  getIncludePrivate,
  getTokenLogin,
  getTokenSource,
  isPlausibleToken,
  markBoostUnlock,
  peekBoostUnlock,
  peekTokenPanelRequest,
  requestTokenPanel,
  setBoostToken,
  setIncludePrivate,
  subscribeBoostToken,
  takeBoostUnlock,
  takeTokenPanelRequest,
} from './tokenStore.ts'

const TOKEN = 'ghp_abcdefghijklmnopqrstuvwxyz0123456789'

afterEach(() => {
  clearBoostToken()
  takeTokenPanelRequest()
  takeBoostUnlock()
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
    expect(getTokenSource()).toBe('pat')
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

describe('isPlausibleToken', () => {
  it('accepts the shapes GitHub issues and rejects typos and sentences', () => {
    expect(isPlausibleToken(TOKEN)).toBe(true)
    expect(isPlausibleToken(`github_pat_${'A1b2C3d4E5'.repeat(8)}`)).toBe(true)
    expect(isPlausibleToken('a'.repeat(40))).toBe(true)
    expect(isPlausibleToken(` ${TOKEN} `)).toBe(true)
    expect(isPlausibleToken('')).toBe(false)
    expect(isPlausibleToken('short')).toBe(false)
    expect(isPlausibleToken('ghp_ has a space inside it and more')).toBe(false)
    expect(isPlausibleToken(`${TOKEN}!`)).toBe(false)
  })
})

describe('one-shot hand-offs', () => {
  it('lets another screen ask the landing page to open the token panel, once', () => {
    expect(peekTokenPanelRequest()).toBeNull()
    requestTokenPanel({ forget: true })
    expect(peekTokenPanelRequest()).toEqual({ forget: true })
    expect(takeTokenPanelRequest()).toEqual({ forget: true })
    expect(takeTokenPanelRequest()).toBeNull()
    requestTokenPanel()
    expect(takeTokenPanelRequest()).toEqual({ forget: false })
  })

  it('remembers that a token was just added from the dashboard until it is taken', () => {
    expect(peekBoostUnlock()).toBe(false)
    markBoostUnlock()
    expect(peekBoostUnlock()).toBe(true)
    expect(peekBoostUnlock()).toBe(true)
    expect(takeBoostUnlock()).toBe(true)
    expect(peekBoostUnlock()).toBe(false)
  })

  it('opening the token panel from elsewhere cancels a pending unlock reveal', () => {
    markBoostUnlock()
    requestTokenPanel()
    expect(peekBoostUnlock()).toBe(false)
  })
})
