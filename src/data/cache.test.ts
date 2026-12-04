import { afterEach, describe, expect, it, vi } from 'vitest'
import { createWrappedCache, isFresh, resultKey, resultTtlMs, type StoredResult } from './cache.ts'
import type { CollectedData } from './types.ts'

const HOUR = 3_600_000
const stored = (year: number, storedAt: number): StoredResult => ({ data: { year } as CollectedData, storedAt })

interface FakeRequest<T> {
  result: T | undefined
  error: Error | null
  onsuccess: (() => void) | null
  onerror: (() => void) | null
  onblocked?: (() => void) | null
  onupgradeneeded?: (() => void) | null
}

interface FakeIndexedDbOptions {
  blockOpen?: boolean
  failClear?: boolean
}

/** Just enough of IndexedDB for cache.ts: key/value stores, count, clear and an empty `storedAt` cursor. */
function createFakeIndexedDB(options: FakeIndexedDbOptions = {}) {
  const stores = new Map<string, Map<string, unknown>>()
  const entries = (name: string): Map<string, unknown> => {
    const store = stores.get(name)
    if (!store) throw new Error(`No object store ${name}`)
    return store
  }

  const createTransaction = () => {
    const tx = {
      error: null as Error | null,
      oncomplete: null as (() => void) | null,
      onerror: null as (() => void) | null,
      onabort: null as (() => void) | null,
      pending: 0,
    }
    const request = <T>(compute: () => T): FakeRequest<T> => {
      const req: FakeRequest<T> = { result: undefined, error: null, onsuccess: null, onerror: null }
      tx.pending++
      setTimeout(() => {
        req.result = compute()
        req.onsuccess?.()
        if (--tx.pending === 0) setTimeout(() => tx.oncomplete?.())
      })
      return req
    }
    const objectStore = (name: string) => ({
      get: (key: string) => request(() => entries(name).get(key)),
      put: (value: unknown, key: string) => request(() => void entries(name).set(key, value)),
      delete: (key: string) => request(() => void entries(name).delete(key)),
      count: () => request(() => entries(name).size),
      clear: () => {
        if (options.failClear) throw new Error('clear failed')
        return request(() => void entries(name).clear())
      },
      index: () => ({ openKeyCursor: () => request(() => null) }),
    })
    return { tx, objectStore }
  }

  const db = {
    objectStoreNames: { contains: (name: string) => stores.has(name) },
    createObjectStore: (name: string) => {
      stores.set(name, new Map())
      return { createIndex: () => undefined }
    },
    transaction: () => {
      const { tx, objectStore } = createTransaction()
      return Object.assign(tx, { objectStore })
    },
    close: () => undefined,
  }

  const factory = {
    open: () => {
      const req: FakeRequest<typeof db> = {
        result: db,
        error: null,
        onsuccess: null,
        onerror: null,
        onblocked: null,
        onupgradeneeded: null,
      }
      setTimeout(() => {
        if (options.blockOpen) return req.onblocked?.()
        if (stores.size === 0) req.onupgradeneeded?.()
        req.onsuccess?.()
      })
      return req
    },
  } as unknown as IDBFactory

  const size = () => [...stores.values()].reduce((total, store) => total + store.size, 0)
  return { factory, size }
}

describe('result TTL', () => {
  const now = new Date('2026-03-12T12:00:00Z')

  it('is one hour for the current year and a day for past years', () => {
    expect(resultTtlMs(2026, now)).toBe(HOUR)
    expect(resultTtlMs(2025, now)).toBe(24 * HOUR)
  })

  it('expires entries at the boundary and ignores entries from the future', () => {
    expect(isFresh(stored(2026, now.getTime() - HOUR + 1), now)).toBe(true)
    expect(isFresh(stored(2026, now.getTime() - HOUR), now)).toBe(false)
    expect(isFresh(stored(2025, now.getTime() - 23 * HOUR), now)).toBe(true)
    expect(isFresh(stored(2025, now.getTime() - 25 * HOUR), now)).toBe(false)
    expect(isFresh(stored(2025, now.getTime() + HOUR), now)).toBe(false)
  })

  it('keys results case-insensitively by username and year', () => {
    expect(resultKey('MonaLisa', 2025)).toBe('monalisa:2025')
  })

  it('gives the exact-calendar result its own key', () => {
    expect(resultKey('MonaLisa', 2025, 'exact-calendar')).toBe('monalisa:2025:exact-calendar')
    expect(resultKey('MonaLisa', 2025, 'exact-calendar')).not.toBe(resultKey('MonaLisa', 2025))
  })
})

describe('in-memory fallback', () => {
  it('round-trips ETag entries', async () => {
    const { http } = createWrappedCache({ indexedDB: null })
    expect(await http.get('k')).toBeUndefined()
    await http.set('k', { etag: '"abc"', value: { a: 1 }, storedAt: 5 })
    expect(await http.get('k')).toEqual({ etag: '"abc"', value: { a: 1 }, storedAt: 5 })
  })

  it('round-trips results per username and year', async () => {
    const { results } = createWrappedCache({ indexedDB: null })
    const data = { username: 'MonaLisa', year: 2025 } as CollectedData
    await results.set(data, 42)
    expect(await results.get('monalisa', 2025)).toEqual({ data, storedAt: 42 })
    expect(await results.get('monalisa', 2024)).toBeUndefined()
  })

  it('stores the exact-calendar variant next to, not over, the default result', async () => {
    const { results } = createWrappedCache({ indexedDB: null })
    const estimated = { username: 'MonaLisa', year: 2025, calendar: { source: 'search-fallback' } } as unknown as CollectedData
    const exact = { username: 'MonaLisa', year: 2025, calendar: { source: 'jogruber' } } as unknown as CollectedData
    await results.set(estimated, 1)
    await results.set(exact, 2, 'exact-calendar')
    expect((await results.get('monalisa', 2025))?.data).toBe(estimated)
    expect((await results.get('monalisa', 2025, 'exact-calendar'))?.data).toBe(exact)
  })

  it('evicts the oldest ETag entries past the cap', async () => {
    const { http } = createWrappedCache({ indexedDB: null })
    for (let index = 0; index < 160; index++) await http.set(`k${index}`, { etag: 'e', value: index, storedAt: index })
    expect(await http.get('k0')).toBeUndefined()
    expect(await http.get('k159')).toMatchObject({ value: 159 })
  })

  it('falls back to memory when IndexedDB cannot be opened', async () => {
    const broken = {
      open: () => {
        throw new Error('SecurityError')
      },
    } as unknown as IDBFactory
    const { http } = createWrappedCache({ indexedDB: broken })
    await http.set('k', { etag: 'e', value: 1, storedAt: 1 })
    expect(await http.get('k')).toMatchObject({ value: 1 })
  })
})

describe('clearing', () => {
  const data = { username: 'MonaLisa', year: 2025 } as CollectedData

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  it('empties the in-memory fallback', async () => {
    const cache = createWrappedCache({ indexedDB: null })
    await cache.http.set('k', { etag: 'e', value: 1, storedAt: 1 })
    await cache.results.set(data, 1)
    await cache.clear()
    expect(await cache.http.get('k')).toBeUndefined()
    expect(await cache.results.get('monalisa', 2025)).toBeUndefined()
  })

  it('removes every IndexedDB entry, including ones written by another instance', async () => {
    const idb = createFakeIndexedDB()
    const writer = createWrappedCache({ indexedDB: idb.factory })
    await writer.http.set('k', { etag: 'e', value: 1, storedAt: 1 })
    await writer.results.set(data, 1)
    expect(idb.size()).toBe(2)

    await createWrappedCache({ indexedDB: idb.factory }).clear()

    expect(idb.size()).toBe(0)
    expect(await writer.http.get('k')).toBeUndefined()
    expect(await writer.results.get('monalisa', 2025)).toBeUndefined()
  })

  it('resolves quietly when IndexedDB is blocked, throws on open, or fails to clear', async () => {
    const throwing = {
      open: () => {
        throw new Error('SecurityError')
      },
    } as unknown as IDBFactory
    for (const factory of [createFakeIndexedDB({ blockOpen: true }).factory, throwing, createFakeIndexedDB({ failClear: true }).factory]) {
      await expect(createWrappedCache({ indexedDB: factory }).clear()).resolves.toBeUndefined()
    }
  })

  it('clearCache() empties the shared cache that collectAll uses, and is exported from the index', async () => {
    const idb = createFakeIndexedDB()
    vi.stubGlobal('indexedDB', idb.factory)
    vi.resetModules()
    const { clearCache, getSharedCache } = await import('./cache.ts')
    const index = await import('./index.ts')
    expect(index.clearCache).toBe(clearCache)

    await getSharedCache().results.set(data, 1)
    expect(idb.size()).toBe(1)
    await clearCache()
    expect(idb.size()).toBe(0)
    await expect(clearCache()).resolves.toBeUndefined()
  })

  it('clearCache() works when IndexedDB does not exist', async () => {
    vi.resetModules()
    const { clearCache, getSharedCache } = await import('./cache.ts')
    await getSharedCache().results.set(data, 1)
    await clearCache()
    expect(await getSharedCache().results.get('monalisa', 2025)).toBeUndefined()
  })
})
