/**
 * Job store behind `useWrapped`: de-duplicates in-flight requests (React StrictMode mounts effects twice, and
 * unauthenticated GitHub only allows 60 requests/hour), fans progress out to subscribers, aborts when the last
 * subscriber leaves, and memoises finished results in memory for about an hour (less once the data itself is too old by
 * `data/freshness.ts`, e.g. a copy saved yesterday for the current year). `refresh(key)` makes the next load of
 * a key skip every saved copy, including the browser cache in the data layer.
 */
import type { CollectProgress } from '../data/types.ts'
import type { WrappedStats } from '../stats/types.ts'
import { AbortedError } from '../data/errors.ts'
import { isFetchUsable } from '../data/freshness.ts'
import { classifyError, isAbort, isBoostKey } from './wrappedState.ts'
import type { RunOptions, WrappedAction } from './wrappedState.ts'

export const CACHE_TTL_MS = 60 * 60 * 1000
const STORAGE_PREFIX = 'wrapped:v1:'

export interface RunParams {
  username: string
  year: number
  signal: AbortSignal
  onProgress: (progress: CollectProgress) => void
  /** True for a token-authenticated (Boost) run; the runner reads the token itself, just in time. */
  boost?: boolean
  /** Token runs only. Absent or false means strictly public numbers. */
  includePrivate?: boolean
  /** Collect a public copy without the signed-in calendar or history. */
  forPublicShare?: boolean
  /** Sample busy years and project any unread commit matches. */
  fast?: boolean
  /** Aborts when the visitor skips the exact count: the run keeps what it has and projects the rest. Unlike `signal`, it is not an error. */
  settle?: AbortSignal
  /** Skip saved results and fetch again (the visitor pressed Refresh). */
  refresh?: boolean
  /** Show any retained saved result, however old (the visitor pressed "Load last Flashback"). */
  preferSaved?: boolean
  /** Called after a successful live collection, never for a saved or stale-fallback result. */
  onFresh?: () => void
  /** Called when a Fast or skipped count could only report the pages it read. The result is shown, but not remembered. */
  onCutShort?: () => void
}

export type Runner = (params: RunParams) => Promise<WrappedStats>

export interface ResultCache {
  get(key: string): WrappedStats | null
  set(key: string, stats: WrappedStats): void
  /** Drops every entry whose key matches, from memory and from any backing storage. */
  deleteWhere(match: (key: string) => boolean): void
}

interface StoredEntry {
  savedAt: number
  stats: WrappedStats
}

/**
 * In-memory cache backed by an optional Storage (localStorage). Storage failures never break the app.
 * Boost (token) results are structurally memory-only: they never reach the storage, whatever is passed in.
 */
export function createResultCache(
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'> | null,
  now: () => number = Date.now,
  ttlMs: number = CACHE_TTL_MS,
): ResultCache {
  const memory = new Map<string, StoredEntry>()

  const fresh = (entry: StoredEntry) =>
    now() - entry.savedAt < ttlMs && entry.stats.schemaVersion === 1 && isFetchUsable(entry.stats, new Date(now()))

  const prune = () => {
    if (!storage) return
    try {
      const doomed: string[] = []
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i)
        if (!k?.startsWith(STORAGE_PREFIX)) continue
        try {
          const entry = JSON.parse(storage.getItem(k) ?? 'null') as StoredEntry | null
          if (!entry || !fresh(entry)) doomed.push(k)
        } catch {
          doomed.push(k)
        }
      }
      for (const k of doomed) storage.removeItem(k)
    } catch {
      // ignore
    }
  }

  return {
    get(key) {
      const hit = memory.get(key)
      if (hit) {
        if (fresh(hit)) return hit.stats
        memory.delete(key)
      }
      if (!storage || isBoostKey(key)) return null
      try {
        const raw = storage.getItem(STORAGE_PREFIX + key)
        if (!raw) return null
        const entry = JSON.parse(raw) as StoredEntry
        if (!fresh(entry)) {
          storage.removeItem(STORAGE_PREFIX + key)
          return null
        }
        memory.set(key, entry)
        return entry.stats
      } catch {
        return null
      }
    },
    set(key, stats) {
      const entry: StoredEntry = { savedAt: now(), stats }
      memory.set(key, entry)
      if (!storage || isBoostKey(key)) return
      prune()
      try {
        storage.setItem(STORAGE_PREFIX + key, JSON.stringify(entry))
      } catch {
        // quota exceeded or storage disabled: memory cache is enough
      }
    },
    deleteWhere(match) {
      for (const key of [...memory.keys()]) if (match(key)) memory.delete(key)
      if (!storage) return
      try {
        const doomed: string[] = []
        for (let i = 0; i < storage.length; i++) {
          const k = storage.key(i)
          if (k?.startsWith(STORAGE_PREFIX) && match(k.slice(STORAGE_PREFIX.length))) doomed.push(k)
        }
        for (const k of doomed) storage.removeItem(k)
      } catch {
        // ignore
      }
    },
  }
}

type Listener = (action: WrappedAction) => void

interface Job {
  controller: AbortController
  settle: AbortController
  listeners: Set<Listener>
  lastProgress: CollectProgress | null
  abortTimer: ReturnType<typeof setTimeout> | null
}

export interface WrappedStore {
  /**
   * Subscribes to a (username, year) load, starting it if needed. Returns an unsubscribe function.
   * `boost` marks a token-authenticated run; its `key` must carry the boost marker (see `wrappedKey`).
   * `options` are the per-run choices that the `key` must also encode.
   */
  subscribe(key: string, username: string, year: number, listener: Listener, boost?: boolean, options?: RunOptions): () => void
  /** Forgets cached Boost results and keeps in-flight ones from being cached. Call whenever the token changes. */
  invalidateBoost(): void
  /** Drops the remembered result for `key` so the next `subscribe` fetches it again, bypassing saved copies. */
  refresh(key: string): void
  /** Lets the next `subscribe` of `key` show any retained saved copy instead of fetching a stale one again. */
  preferSaved(key: string): void
  /** Stops counting commits page by page for the run loading `key` and finishes with a projected count. */
  skip(key: string): void
}

export function createWrappedStore(
  run: Runner,
  cache: ResultCache,
  storeOptions: { abortGraceMs?: number; onFresh?: (boost: boolean) => void } = {},
): WrappedStore {
  const grace = storeOptions.abortGraceMs ?? 150
  const jobs = new Map<string, Job>()
  const refreshing = new Set<string>()
  const preferringSaved = new Set<string>()
  let boostEpoch = 0

  const emit = (job: Job, action: WrappedAction) => {
    for (const listener of [...job.listeners]) listener(action)
  }

  const start = (key: string, username: string, year: number, boost: boolean, options: RunOptions): Job => {
    const job: Job = {
      controller: new AbortController(),
      settle: new AbortController(),
      listeners: new Set(),
      lastProgress: null,
      abortTimer: null,
    }
    const epoch = boostEpoch
    const refresh = refreshing.delete(key)
    const preferSaved = preferringSaved.delete(key)
    jobs.set(key, job)
    const finish = () => {
      if (jobs.get(key) === job) jobs.delete(key)
    }
    const onProgress = (progress: CollectProgress) => {
      job.lastProgress = progress
      emit(job, { type: 'progress', key, progress })
    }
    void (async () => {
      try {
        let reusable = true
        const stats = await run({
          username,
          year,
          signal: job.controller.signal,
          settle: job.settle.signal,
          onProgress,
          onCutShort: () => {
            reusable = false
          },
          ...(boost ? { boost } : {}),
          fast: options.fast === true,
          ...(boost && options.includePrivate ? { includePrivate: true } : {}),
          ...(refresh ? { refresh } : {}),
          ...(preferSaved ? { preferSaved } : {}),
          ...(storeOptions.onFresh
            ? {
                onFresh: () => {
                  if (!job.controller.signal.aborted && (!boost || epoch === boostEpoch)) storeOptions.onFresh?.(boost)
                },
              }
            : {}),
        })
        if (job.controller.signal.aborted) throw new AbortedError()
        if (reusable && (!boost || epoch === boostEpoch)) cache.set(key, stats)
        finish()
        emit(job, { type: 'success', key, stats })
      } catch (error) {
        finish()
        if (job.controller.signal.aborted || isAbort(error)) return
        emit(job, { type: 'failure', key, error: classifyError(error, username) })
      }
    })()
    return job
  }

  return {
    invalidateBoost() {
      boostEpoch++
      cache.deleteWhere(isBoostKey)
      // A new request must not latch onto a run that started under the previous token.
      for (const key of [...jobs.keys()]) if (isBoostKey(key)) jobs.delete(key)
    },
    refresh(key) {
      preferringSaved.delete(key)
      cache.deleteWhere((candidate) => candidate === key)
      // A job already loading this key keeps going; only a new one needs to know.
      if (!jobs.has(key)) refreshing.add(key)
    },
    preferSaved(key) {
      refreshing.delete(key)
      if (!jobs.has(key)) preferringSaved.add(key)
    },
    skip(key) {
      jobs.get(key)?.settle.abort()
    },
    subscribe(key, username, year, listener, boost = false, options = {}) {
      const cached = cache.get(key)
      if (cached) {
        preferringSaved.delete(key)
        listener({ type: 'success', key, stats: cached, fromCache: true })
        return () => {}
      }
      const job = jobs.get(key) ?? start(key, username, year, boost, options)
      if (job.abortTimer) {
        clearTimeout(job.abortTimer)
        job.abortTimer = null
      }
      job.listeners.add(listener)
      listener({ type: 'start', key })
      if (job.lastProgress) listener({ type: 'progress', key, progress: job.lastProgress })

      return () => {
        job.listeners.delete(listener)
        if (job.listeners.size > 0 || job.controller.signal.aborted) return
        job.abortTimer = setTimeout(() => {
          if (job.listeners.size === 0) {
            job.controller.abort()
            if (jobs.get(key) === job) jobs.delete(key)
          }
        }, grace)
      }
    },
  }
}
