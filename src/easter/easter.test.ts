import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SECRET_CLICKS, SECRET_CLICK_WINDOW_MS, createClickCounter } from './clickCounter.ts'
import { claimNewYearGreeting, isNewYearsWindow, newYearCopy, resetNewYearGreeting } from './season.ts'
import { REPO_URL, sayHello } from './hello.ts'

describe('createClickCounter', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('fires on the seventh quick click', () => {
    const counter = createClickCounter()
    const results = Array.from({ length: SECRET_CLICKS }, () => {
      vi.advanceTimersByTime(300)
      return counter.hit()
    })
    expect(results.slice(0, -1).some(Boolean)).toBe(false)
    expect(results.at(-1)).toBe(true)
  })

  it('starts over after firing', () => {
    const counter = createClickCounter()
    for (let i = 0; i < SECRET_CLICKS; i++) counter.hit()
    expect(counter.hit()).toBe(false)
  })

  it('does not count a slow run of clicks', () => {
    const counter = createClickCounter()
    let fired = false
    for (let i = 0; i < SECRET_CLICKS * 2; i++) {
      vi.advanceTimersByTime(SECRET_CLICK_WINDOW_MS / 4)
      fired ||= counter.hit()
    }
    expect(fired).toBe(false)
  })

  it('counts seven clicks that fit the window even after earlier stragglers', () => {
    const counter = createClickCounter()
    counter.hit()
    vi.advanceTimersByTime(SECRET_CLICK_WINDOW_MS + 1)
    const results = Array.from({ length: SECRET_CLICKS }, () => counter.hit())
    expect(results.at(-1)).toBe(true)
    expect(results.slice(0, -1).some(Boolean)).toBe(false)
  })

  it('reset() forgets earlier clicks', () => {
    const counter = createClickCounter()
    for (let i = 0; i < SECRET_CLICKS - 1; i++) counter.hit()
    counter.reset()
    expect(counter.hit()).toBe(false)
  })
})

describe('isNewYearsWindow', () => {
  it('is true on Dec 31 and Jan 1 in local time, at any hour', () => {
    expect(isNewYearsWindow(new Date(2026, 11, 31, 0, 0))).toBe(true)
    expect(isNewYearsWindow(new Date(2026, 11, 31, 23, 59))).toBe(true)
    expect(isNewYearsWindow(new Date(2027, 0, 1, 0, 0))).toBe(true)
    expect(isNewYearsWindow(new Date(2027, 0, 1, 23, 59))).toBe(true)
  })

  it('is false on every other day', () => {
    expect(isNewYearsWindow(new Date(2026, 11, 30))).toBe(false)
    expect(isNewYearsWindow(new Date(2027, 0, 2))).toBe(false)
    expect(isNewYearsWindow(new Date(2026, 5, 1))).toBe(false)
    expect(isNewYearsWindow(new Date(2026, 11, 3))).toBe(false)
  })

  it('has a greeting for each of the two days', () => {
    expect(newYearCopy(new Date(2026, 11, 31)).text).toMatch(/Eve/)
    expect(newYearCopy(new Date(2027, 0, 1)).text).toMatch(/Happy New Year!/)
  })
})

describe('claimNewYearGreeting', () => {
  beforeEach(() => {
    resetNewYearGreeting()
    window.sessionStorage.clear()
  })

  it('claims once per session on a new-year day', () => {
    expect(claimNewYearGreeting(new Date(2027, 0, 1))).toBe(true)
    expect(claimNewYearGreeting(new Date(2027, 0, 1))).toBe(false)
    resetNewYearGreeting()
    expect(claimNewYearGreeting(new Date(2027, 0, 1))).toBe(false)
  })

  it('never claims on an ordinary day, and leaves nothing behind', () => {
    expect(claimNewYearGreeting(new Date(2026, 11, 3))).toBe(false)
    expect(window.sessionStorage.length).toBe(0)
  })

  it('still works once per page load when storage is blocked', () => {
    const blocked = {
      getItem() {
        throw new Error('blocked')
      },
      setItem() {
        throw new Error('blocked')
      },
    } as unknown as Storage
    expect(claimNewYearGreeting(new Date(2027, 0, 1), blocked)).toBe(true)
    expect(claimNewYearGreeting(new Date(2027, 0, 1), blocked)).toBe(false)
  })
})

describe('sayHello', () => {
  it('prints one friendly, styled info line and then stays quiet', () => {
    const log = vi.fn()
    const scope = {}
    expect(sayHello({ mode: 'production', log, scope })).toBe(true)
    expect(sayHello({ mode: 'production', log, scope })).toBe(false)
    expect(log).toHaveBeenCalledTimes(1)
    const [message, badge] = log.mock.calls[0] as [string, string, string]
    expect(message).toContain(REPO_URL)
    expect(message).toContain('anonymous aggregate totals')
    expect(message).toContain('↑↑↓↓←→←→BA')
    expect(badge).toContain('#0FBF3E')
  })

  it('is silent in the test environment, and by default', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    expect(sayHello({ log: info, scope: {} })).toBe(false)
    expect(sayHello({ mode: 'test', log: info, scope: {} })).toBe(false)
    expect(info).not.toHaveBeenCalled()
    info.mockRestore()
  })

  it('goes through console.info', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    expect(sayHello({ mode: 'development', scope: {} })).toBe(true)
    expect(info).toHaveBeenCalledTimes(1)
    info.mockRestore()
  })
})
