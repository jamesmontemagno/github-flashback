import { afterEach, describe, expect, it, vi } from 'vitest'
import { SPEED_STORAGE_KEY, getFastPref, setFastPref, subscribeFastPref } from './speedPref.ts'

afterEach(() => {
  vi.restoreAllMocks()
  setFastPref(false)
  window.localStorage.clear()
})

describe('speedPref', () => {
  it('defaults to Fast, and remembers an explicit choice under the existing storage key', () => {
    expect(getFastPref()).toBe(true)
    setFastPref(true)
    expect(getFastPref()).toBe(true)
    expect(window.localStorage.getItem(SPEED_STORAGE_KEY)).toBe('fast')
    setFastPref(false)
    expect(getFastPref()).toBe(false)
    expect(window.localStorage.getItem(SPEED_STORAGE_KEY)).toBe('exact')
  })

  it('notifies subscribers of a change until they unsubscribe', () => {
    const listener = vi.fn()
    const stop = subscribeFastPref(listener)
    setFastPref(true)
    expect(listener).toHaveBeenCalledTimes(1)
    stop()
    setFastPref(false)
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('keeps the choice for this visit when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(() => setFastPref(false)).not.toThrow()
    expect(getFastPref()).toBe(false)
  })

  it('keeps the choice when storage can be read but not written, until a write works again', () => {
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    setFastPref(true)
    expect(window.localStorage.getItem(SPEED_STORAGE_KEY)).toBeNull()
    expect(getFastPref()).toBe(true)
    write.mockRestore()
    setFastPref(true)
    expect(window.localStorage.getItem(SPEED_STORAGE_KEY)).toBe('fast')
    setFastPref(false)
    expect(getFastPref()).toBe(false)
  })
})
