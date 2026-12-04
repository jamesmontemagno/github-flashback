import { beforeEach, describe, expect, it, vi } from 'vitest'
import { isChunkLoadError, reloadForStaleBuild } from './staleBuild.ts'

describe('stale build recovery', () => {
  beforeEach(() => sessionStorage.clear())

  it('recognises chunk load failures from each browser engine', () => {
    expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: https://x/assets/Demo-1.js'))).toBe(true)
    expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true)
    expect(isChunkLoadError(new TypeError('error loading dynamically imported module'))).toBe(true)
    expect(isChunkLoadError(new Error('Unable to preload CSS for /assets/Demo-1.css'))).toBe(true)
    expect(isChunkLoadError(new TypeError("'text/html' is not a valid JavaScript MIME type."))).toBe(true)
    expect(isChunkLoadError(new Error('Cannot read properties of undefined'))).toBe(false)
    expect(isChunkLoadError(undefined)).toBe(false)
  })

  it('reloads once, then lets the crash screen show if the failure persists', () => {
    const reload = vi.fn()
    expect(reloadForStaleBuild(1_000, reload)).toBe(true)
    expect(reloadForStaleBuild(5_000, reload)).toBe(false)
    expect(reload).toHaveBeenCalledTimes(1)
    expect(reloadForStaleBuild(60_000, reload)).toBe(true)
    expect(reload).toHaveBeenCalledTimes(2)
  })

  it('never reloads without storage, so there is no unguarded reload loop', () => {
    const reload = vi.fn()
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError')
    })
    expect(reloadForStaleBuild(1_000, reload)).toBe(false)
    expect(reload).not.toHaveBeenCalled()
    spy.mockRestore()
  })
})
