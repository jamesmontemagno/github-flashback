import { afterEach, describe, expect, it, vi } from 'vitest'
import { hasExactCalendarRequest, requestExactCalendar, resetExactCalendarRequests } from './exactCalendar.ts'

afterEach(() => resetExactCalendarRequests())

describe('exact calendar opt-in memory', () => {
  it('starts with nobody opted in and is keyed by username (any case) and year', () => {
    expect(hasExactCalendarRequest('octocat', 2025)).toBe(false)
    requestExactCalendar('OctoCat', 2025)
    expect(hasExactCalendarRequest('octocat', 2025)).toBe(true)
    expect(hasExactCalendarRequest('octocat', 2024)).toBe(false)
    expect(hasExactCalendarRequest('hubot', 2025)).toBe(false)
  })

  it('stays in memory: nothing is written to browser storage', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    requestExactCalendar('octocat', 2025)
    expect(setItem).not.toHaveBeenCalled()
    expect(window.location.href).not.toContain('octocat')
    setItem.mockRestore()
  })
})
