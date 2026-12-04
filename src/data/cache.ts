/**
 * Best-effort browser cache. Two kinds of entries:
 *  - `http`: ETag + parsed body of public, token-less GET requests (core API only; the Search API sends no ETags).
 *  - `results`: the final `CollectedData` per `username:year`, with a TTL (1h current year, 24h past years).
 *
 * Uses IndexedDB when present and silently falls back to an in-memory Map (jsdom, private modes, quota errors).
 * Nothing token-related is ever stored: callers must not use the cache for authenticated runs, because
 * authenticated search results can include private repositories.
 */
import type { CollectedData } from './types.ts'

const DB_NAME = 'github-wrapped'
const DB_VERSION = 1
const HTTP_STORE = 'http'
const RESULT_STORE = 'results'
const MAX_HTTP_ENTRIES = 150
const MAX_RESULT_ENTRIES = 12
/**
 * Bump when the shape of parsed bodies or `CollectedData` changes so stale entries are ignored. Version 2: results
 * saved before the exact calendar became opt-in were built from the community calendar service and must not be
 * served as the default (estimated, GitHub-only) result.
 */
const CACHE_VERSION = 2

const HOUR_MS = 3_600_000
const CURRENT_YEAR_TTL_MS = HOUR_MS
const PAST_YEAR_TTL_MS = 24 * HOUR_MS

type StoreName = typeof HTTP_STORE | typeof RESULT_STORE

interface StoredRecord {
  /** Cache schema version. */
  v: number
  storedAt: number
  [field: string]: unknown
}

interface KeyValueStore {
  get(store: StoreName, key: string): Promise<unknown>
  set(store: StoreName, key: string, value: StoredRecord): Promise<void>
  clear(): Promise<void>
}

export interface HttpCacheEntry {
  etag: string
  /** Parsed (slimmed) response body, plain JSON. */
  value: unknown
  storedAt: number
}

export interface HttpCache {
  get(key: string): Promise<HttpCacheEntry | undefined>
  set(key: string, entry: HttpCacheEntry): Promise<void>
}

export interface StoredResult {
  data: CollectedData
  storedAt: number
}

/**
 * Anonymous runs come in two flavours that must never be mixed up: the default one built from GitHub's own APIs,
 * and the opt-in one that also asked the community calendar service for the exact calendar.
 */
export type ResultVariant = 'exact-calendar'

export interface ResultCache {
  get(username: string, year: number, variant?: ResultVariant): Promise<StoredResult | undefined>
  set(data: CollectedData, storedAt: number, variant?: ResultVariant): Promise<void>
}

export interface WrappedCache {
  http: HttpCache
  results: ResultCache
  /** Removes every entry from both stores. Never rejects. */
  clear(): Promise<void>
}

export function resultKey(username: string, year: number, variant?: ResultVariant): string {
  return `${username.toLowerCase()}:${year}${variant ? `:${variant}` : ''}`
}

export function resultTtlMs(year: number, now: Date): number {
  return year === now.getUTCFullYear() ? CURRENT_YEAR_TTL_MS : PAST_YEAR_TTL_MS
}

export function isFresh(stored: StoredResult, now: Date): boolean {
  return now.getTime() - stored.storedAt < resultTtlMs(stored.data.year, now) && stored.storedAt <= now.getTime()
}

class MemoryStore implements KeyValueStore {
  private readonly stores = new Map<StoreName, Map<string, unknown>>()

  get(store: StoreName, key: string): Promise<unknown> {
    return Promise.resolve(this.stores.get(store)?.get(key))
  }

  set(store: StoreName, key: string, value: StoredRecord): Promise<void> {
    let entries = this.stores.get(store)
    if (!entries) this.stores.set(store, (entries = new Map()))
    entries.set(key, value)
    const max = store === HTTP_STORE ? MAX_HTTP_ENTRIES : MAX_RESULT_ENTRIES
    if (entries.size > max) {
      const oldest = [...entries.entries()]
        .map(([k, v]) => [k, (v as StoredRecord).storedAt] as const)
        .sort((a, b) => a[1] - b[1])
        .slice(0, entries.size - max)
      for (const [k] of oldest) entries.delete(k)
    }
    return Promise.resolve()
  }

  clear(): Promise<void> {
    this.stores.clear()
    return Promise.resolve()
  }
}

function idbRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'))
  })
}

function idbTransactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'))
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'))
  })
}

function openDatabase(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      for (const name of [HTTP_STORE, RESULT_STORE]) {
        db.createObjectStore(name).createIndex('storedAt', 'storedAt')
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Could not open IndexedDB'))
    request.onblocked = () => reject(new Error('IndexedDB open was blocked'))
  })
}

class IndexedDbStore implements KeyValueStore {
  private readonly db: IDBDatabase

  constructor(db: IDBDatabase) {
    this.db = db
  }

  static async open(factory: IDBFactory): Promise<IndexedDbStore> {
    return new IndexedDbStore(await openDatabase(factory))
  }

  async get(store: StoreName, key: string): Promise<unknown> {
    const tx = this.db.transaction(store, 'readonly')
    return idbRequest(tx.objectStore(store).get(key))
  }

  async set(store: StoreName, key: string, value: StoredRecord): Promise<void> {
    const max = store === HTTP_STORE ? MAX_HTTP_ENTRIES : MAX_RESULT_ENTRIES
    const tx = this.db.transaction(store, 'readwrite')
    const objectStore = tx.objectStore(store)
    objectStore.put(value, key)
    // Evict the oldest entries, chained through request callbacks so the transaction stays active.
    const countRequest = objectStore.count()
    countRequest.onsuccess = () => {
      let excess = countRequest.result - max
      if (excess <= 0) return
      const cursorRequest = objectStore.index('storedAt').openKeyCursor()
      cursorRequest.onsuccess = () => {
        const cursor = cursorRequest.result
        if (!cursor || excess <= 0) return
        objectStore.delete(cursor.primaryKey)
        excess--
        cursor.continue()
      }
    }
    await idbTransactionDone(tx)
  }

  async clear(): Promise<void> {
    const tx = this.db.transaction([HTTP_STORE, RESULT_STORE], 'readwrite')
    tx.objectStore(HTTP_STORE).clear()
    tx.objectStore(RESULT_STORE).clear()
    await idbTransactionDone(tx)
  }
}

/** IndexedDB first, memory second. Any IndexedDB failure permanently degrades to memory for this instance. */
class BestEffortStore implements KeyValueStore {
  private readonly memory = new MemoryStore()
  private backend: Promise<KeyValueStore> | null = null
  private readonly factory: IDBFactory | null

  constructor(factory: IDBFactory | null) {
    this.factory = factory
  }

  private resolveBackend(): Promise<KeyValueStore> {
    if (!this.backend) {
      const factory = this.factory
      this.backend = factory ? IndexedDbStore.open(factory).catch(() => this.memory) : Promise.resolve(this.memory)
    }
    return this.backend
  }

  async get(store: StoreName, key: string): Promise<unknown> {
    try {
      return await (await this.resolveBackend()).get(store, key)
    } catch {
      this.backend = Promise.resolve(this.memory)
      return this.memory.get(store, key)
    }
  }

  async set(store: StoreName, key: string, value: StoredRecord): Promise<void> {
    try {
      await (await this.resolveBackend()).set(store, key, value)
    } catch {
      this.backend = Promise.resolve(this.memory)
      await this.memory.set(store, key, value)
    }
  }

  /** Empties the memory fallback and, when IndexedDB is usable, its stores. Never rejects. */
  async clear(): Promise<void> {
    await this.memory.clear()
    if (!this.factory) return
    try {
      const backend = await this.resolveBackend()
      if (backend !== this.memory) await backend.clear()
    } catch {
      // Blocked or failing IndexedDB: nothing more we can remove.
    }
  }
}

interface VersionedHttpEntry extends HttpCacheEntry {
  v: number
}

interface VersionedResult extends StoredResult {
  v: number
}

function isHttpEntry(value: unknown): value is VersionedHttpEntry {
  const entry = value as Partial<VersionedHttpEntry> | undefined
  return !!entry && entry.v === CACHE_VERSION && typeof entry.etag === 'string' && 'value' in entry
}

function isResult(value: unknown): value is VersionedResult {
  const entry = value as Partial<VersionedResult> | undefined
  return !!entry && entry.v === CACHE_VERSION && typeof entry.storedAt === 'number' && !!entry.data
}

export interface CreateCacheOptions {
  /** Defaults to `globalThis.indexedDB` when available. Pass `null` to force the in-memory store. */
  indexedDB?: IDBFactory | null
}

export function createWrappedCache(options: CreateCacheOptions = {}): WrappedCache {
  const factory = options.indexedDB === undefined ? (globalThis.indexedDB ?? null) : options.indexedDB
  const store = new BestEffortStore(factory)
  return {
    http: {
      async get(key) {
        const entry = await store.get(HTTP_STORE, key)
        return isHttpEntry(entry) ? { etag: entry.etag, value: entry.value, storedAt: entry.storedAt } : undefined
      },
      async set(key, entry) {
        await store.set(HTTP_STORE, key, { v: CACHE_VERSION, ...entry })
      },
    },
    results: {
      async get(username, year, variant) {
        const entry = await store.get(RESULT_STORE, resultKey(username, year, variant))
        return isResult(entry) ? { data: entry.data, storedAt: entry.storedAt } : undefined
      },
      async set(data, storedAt, variant) {
        await store.set(RESULT_STORE, resultKey(data.username, data.year, variant), { v: CACHE_VERSION, data, storedAt })
      },
    },
    clear: () => store.clear(),
  }
}

let shared: WrappedCache | null = null

/** Lazily created singleton used by `collectAll` unless a cache is injected. */
export function getSharedCache(): WrappedCache {
  shared ??= createWrappedCache()
  return shared
}

/**
 * Removes every cached HTTP response and stored result (IndexedDB and the in-memory fallback) used by
 * `collectAll`. Resolves quietly when IndexedDB is unavailable or blocked.
 */
export async function clearCache(): Promise<void> {
  try {
    await getSharedCache().clear()
  } catch {
    // Clearing is best effort.
  }
}
