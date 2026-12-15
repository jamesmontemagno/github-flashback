import { describe, expect, it, vi } from 'vitest'
import { AbortedError, NetworkError, RateLimitError, UnsupportedAccountError, UserNotFoundError } from '../data/errors.ts'
import { sampleStats } from '../stats/sample.ts'
import {
  classifyError,
  initialWrappedState,
  isBoostKey,
  parseWaitSeconds,
  progressFraction,
  wrappedKey,
  wrappedReducer,
} from './wrappedState.ts'
import type { WrappedAction, WrappedState } from './wrappedState.ts'
import { createResultCache, createWrappedStore } from './wrappedStore.ts'
import type { Runner } from './wrappedStore.ts'

const progress = (done: number, total = 10) => ({ step: 's', label: 'l', done, total })

describe('wrappedReducer', () => {
  it('walks idle -> loading -> ready', () => {
    const key = wrappedKey('OctoCat', 2025)
    expect(key).toBe('octocat:2025')
    let s: WrappedState = wrappedReducer(initialWrappedState, { type: 'start', key })
    expect(s).toEqual({ status: 'loading', key, progress: null })
    s = wrappedReducer(s, { type: 'progress', key, progress: progress(3) })
    expect(s).toMatchObject({ status: 'loading', progress: { done: 3 } })
    const stats = sampleStats('heavy')
    s = wrappedReducer(s, { type: 'success', key, stats })
    expect(s).toMatchObject({ status: 'ready', key, fromCache: false })
  })

  it('ignores progress for another key and never moves progress backwards', () => {
    const loading = wrappedReducer(initialWrappedState, { type: 'start', key: 'a:1' })
    expect(wrappedReducer(loading, { type: 'progress', key: 'b:1', progress: progress(5) })).toBe(loading)
    const at5 = wrappedReducer(loading, { type: 'progress', key: 'a:1', progress: progress(5) })
    const back = wrappedReducer(at5, { type: 'progress', key: 'a:1', progress: progress(2) })
    expect(back).toMatchObject({ progress: { done: 5 } })
  })

  it('records failures and resets', () => {
    const failed = wrappedReducer(initialWrappedState, {
      type: 'failure',
      key: 'a:1',
      error: { kind: 'network', message: 'offline' },
    })
    expect(failed).toMatchObject({ status: 'error', error: { kind: 'network' } })
    expect(wrappedReducer(failed, { type: 'reset' })).toEqual(initialWrappedState)
  })
})

describe('classifyError', () => {
  it('maps typed data-layer errors to screen kinds', () => {
    expect(classifyError(new UserNotFoundError('ghost'))).toMatchObject({ kind: 'not-found', username: 'ghost' })
    expect(classifyError(new UnsupportedAccountError('acme', 'Organization'))).toMatchObject({
      kind: 'unsupported',
      accountType: 'Organization',
    })
    expect(classifyError(new RateLimitError(1_800_000_000, false), 'octocat')).toMatchObject({
      kind: 'rate-limit',
      resetAt: 1_800_000_000,
      authenticated: false,
    })
    expect(classifyError(new NetworkError('boom'))).toMatchObject({ kind: 'network' })
  })

  it('treats a bare fetch TypeError as a network problem and unknowns as unknown', () => {
    expect(classifyError(new TypeError('Failed to fetch'))).toMatchObject({ kind: 'network' })
    expect(classifyError(new Error('kaboom'))).toMatchObject({ kind: 'unknown', message: 'kaboom' })
    expect(classifyError('weird')).toMatchObject({ kind: 'unknown' })
  })
})

describe('progress helpers', () => {
  it('computes a clamped fraction', () => {
    expect(progressFraction(null)).toBe(0)
    expect(progressFraction(progress(5, 10))).toBe(0.5)
    expect(progressFraction(progress(12, 10))).toBe(1)
    expect(progressFraction(progress(1, 0))).toBe(0)
  })

  it('parses rate-limit waits', () => {
    expect(parseWaitSeconds('Rate limit: waiting 12s')).toBe(12)
    expect(parseWaitSeconds('Rate limited, waiting 2m 5s')).toBe(125)
    expect(parseWaitSeconds('Counting commits 3 of 10')).toBeNull()
    expect(parseWaitSeconds(undefined)).toBeNull()
  })
})

function collect(): { actions: WrappedAction[]; listener: (a: WrappedAction) => void } {
  const actions: WrappedAction[] = []
  return { actions, listener: (a) => actions.push(a) }
}

const flush = () => new Promise((r) => setTimeout(r, 0))

describe('createWrappedStore', () => {
  it('calls the fresh-result hook once for a live completion and never for a cache hit', async () => {
    const onFresh = vi.fn()
    const runner: Runner = async ({ onFresh: markFresh }) => {
      markFresh?.()
      return sampleStats('light')
    }
    const store = createWrappedStore(runner, createResultCache(null), { onFresh })
    store.subscribe('octocat:2025', 'octocat', 2025, () => {})
    await flush()
    store.subscribe('octocat:2025', 'octocat', 2025, () => {})
    expect(onFresh).toHaveBeenCalledOnce()
    expect(onFresh).toHaveBeenCalledWith(false)
  })

  it('runs one job for duplicate subscribers, replays progress, and caches the result', async () => {
    let calls = 0
    let report: (p: ReturnType<typeof progress>) => void = () => {}
    let finish: () => void = () => {}
    const runner: Runner = ({ onProgress }) => {
      calls++
      report = onProgress
      return new Promise((resolve) => {
        finish = () => resolve(sampleStats('light'))
      })
    }
    const store = createWrappedStore(runner, createResultCache(null))
    const a = collect()
    const b = collect()
    store.subscribe('octocat:2025', 'octocat', 2025, a.listener)
    report(progress(4))
    store.subscribe('octocat:2025', 'octocat', 2025, b.listener)
    expect(calls).toBe(1)
    expect(b.actions.map((x) => x.type)).toEqual(['start', 'progress'])
    finish()
    await flush()
    expect(a.actions.at(-1)?.type).toBe('success')
    expect(b.actions.at(-1)?.type).toBe('success')

    const c = collect()
    store.subscribe('octocat:2025', 'octocat', 2025, c.listener)
    expect(calls).toBe(1)
    expect(c.actions).toEqual([expect.objectContaining({ type: 'success', fromCache: true })])
  })

  it('passes a preferred saved copy to the next run only', async () => {
    const runs: { preferSaved?: boolean }[] = []
    const store = createWrappedStore(async ({ preferSaved }) => {
      runs.push({ preferSaved })
      return { ...sampleStats('light'), fetchedAt: '2020-01-01T00:00:00Z' }
    }, createResultCache(null))
    store.preferSaved('octocat:2025')
    store.subscribe('octocat:2025', 'octocat', 2025, () => {})()
    await flush()
    store.subscribe('octocat:2025', 'octocat', 2025, () => {})()
    await flush()
    expect(runs).toEqual([{ preferSaved: true }, { preferSaved: undefined }])
  })

  it('drops a preferred saved copy when this tab already remembers the result', async () => {
    const runs: { preferSaved?: boolean }[] = []
    let now = Date.parse('2026-03-01T12:00:00Z')
    const store = createWrappedStore(async ({ preferSaved }) => {
      runs.push({ preferSaved })
      return { ...sampleStats('heavy', 2025), fetchedAt: '2026-02-28T12:00:00.000Z' }
    }, createResultCache(null, () => now, 5_000))
    store.subscribe('octocat:2025', 'octocat', 2025, () => {})()
    await flush()
    store.preferSaved('octocat:2025')
    store.subscribe('octocat:2025', 'octocat', 2025, () => {})()
    now += 10_000
    store.subscribe('octocat:2025', 'octocat', 2025, () => {})()
    await flush()
    expect(runs).toEqual([{ preferSaved: undefined }, { preferSaved: undefined }])
  })

  it('refreshes a key once: one new run that skips saved copies, shared by a quick remount', async () => {
    const runs: { refresh?: boolean }[] = []
    const store = createWrappedStore(async ({ refresh }) => {
      runs.push({ refresh })
      return sampleStats('light')
    }, createResultCache(null))
    store.subscribe('octocat:2025', 'octocat', 2025, () => {})()
    await flush()
    expect(runs).toEqual([{ refresh: undefined }])

    store.refresh('octocat:2025')
    const first = store.subscribe('octocat:2025', 'octocat', 2025, () => {})
    first() // StrictMode-style unmount...
    const again = collect()
    store.subscribe('octocat:2025', 'octocat', 2025, again.listener)
    await flush()
    expect(runs).toEqual([{ refresh: undefined }, { refresh: true }])
    expect(again.actions.at(-1)).toMatchObject({ type: 'success' })
    expect(again.actions.at(-1)).not.toHaveProperty('fromCache')

    // Afterwards the refreshed result is remembered again.
    const later = collect()
    store.subscribe('octocat:2025', 'octocat', 2025, later.listener)
    expect(later.actions).toEqual([expect.objectContaining({ type: 'success', fromCache: true })])
    expect(runs).toHaveLength(2)
  })

  it('aborts after the last subscriber leaves, but survives a quick remount', async () => {
    vi.useFakeTimers()
    try {
      let signal: AbortSignal | null = null
      const runner: Runner = (p) => {
        signal = p.signal
        return new Promise(() => {})
      }
      const store = createWrappedStore(runner, createResultCache(null), { abortGraceMs: 50 })
      const first = store.subscribe('a:1', 'a', 1, () => {})
      first() // StrictMode-style unmount...
      const second = store.subscribe('a:1', 'a', 1, () => {}) // ...and immediate remount
      vi.advanceTimersByTime(100)
      expect(signal!.aborted).toBe(false)
      second()
      vi.advanceTimersByTime(100)
      expect(signal!.aborted).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('reports classified failures but stays quiet for aborts', async () => {
    const failing = createWrappedStore(() => Promise.reject(new UserNotFoundError('ghost')), createResultCache(null))
    const f = collect()
    failing.subscribe('ghost:1', 'ghost', 1, f.listener)
    await flush()
    expect(f.actions.at(-1)).toMatchObject({ type: 'failure', error: { kind: 'not-found' } })

    const aborting = createWrappedStore(() => Promise.reject(new AbortedError()), createResultCache(null))
    const g = collect()
    aborting.subscribe('x:1', 'x', 1, g.listener)
    await flush()
    expect(g.actions.map((x) => x.type)).toEqual(['start'])
  })
})

describe('createResultCache', () => {
  function fakeStorage() {
    const map = new Map<string, string>()
    return {
      map,
      storage: {
        get length() {
          return map.size
        },
        key: (i: number) => [...map.keys()][i] ?? null,
        getItem: (k: string) => map.get(k) ?? null,
        setItem: (k: string, v: string) => void map.set(k, v),
        removeItem: (k: string) => void map.delete(k),
      },
    }
  }

  it('expires entries after the TTL and persists across instances', () => {
    const { storage, map } = fakeStorage()
    let now = 1_000
    const cache = createResultCache(storage, () => now, 5_000)
    const stats = sampleStats('heavy')
    cache.set('octocat:2025', stats)
    expect(map.size).toBe(1)

    const reopened = createResultCache(storage, () => now, 5_000)
    expect(reopened.get('octocat:2025')?.username).toBe(stats.username)

    now += 6_000
    expect(createResultCache(storage, () => now, 5_000).get('octocat:2025')).toBeNull()
    expect(map.size).toBe(0)
  })

  it('misses once the fetch behind a result is too old, even inside the TTL', () => {
    const now = Date.parse('2026-03-01T12:00:00Z')
    const cache = createResultCache(null, () => now, 5_000)
    cache.set('mona:2025', { ...sampleStats('heavy', 2025), fetchedAt: '2026-01-10T00:00:00.000Z' })
    cache.set('hubot:2025', { ...sampleStats('heavy', 2025), fetchedAt: '2026-02-28T12:00:00.000Z' })
    expect(cache.get('mona:2025')).toBeNull()
    expect(cache.get('hubot:2025')?.fetchedAt).toBe('2026-02-28T12:00:00.000Z')
  })

  it('survives broken storage', () => {
    const storage = {
      length: 0,
      key: () => null,
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
      removeItem: () => {},
    }
    const cache = createResultCache(storage)
    cache.set('a:1', sampleStats('heavy'))
    expect(cache.get('a:1')).not.toBeNull()
    expect(createResultCache(storage).get('a:1')).toBeNull()
  })

  it('never writes a Boost result to storage, and can drop Boost entries without touching public ones', () => {
    const { storage, map } = fakeStorage()
    const cache = createResultCache(storage)
    const boosted = sampleStats('boost')
    cache.set(wrappedKey('octocat', 2025, true), boosted)
    expect(map.size).toBe(0)
    expect(JSON.stringify([...map.values()])).not.toContain('privateContributions')

    cache.set(wrappedKey('octocat', 2025), sampleStats('heavy'))
    expect(map.size).toBe(1)
    expect(cache.get(wrappedKey('octocat', 2025, true))).not.toBeNull()

    cache.deleteWhere(isBoostKey)
    expect(cache.get(wrappedKey('octocat', 2025, true))).toBeNull()
    expect(cache.get(wrappedKey('octocat', 2025))).not.toBeNull()
    // A fresh instance over the same storage never finds a Boost result either.
    expect(createResultCache(storage).get(wrappedKey('octocat', 2025, true))).toBeNull()
  })
})

describe('Boost keys and the store', () => {
  it('marks token runs with their own key so public and Boost results never mix', () => {
    expect(wrappedKey('OctoCat', 2025, true)).toBe('octocat:2025:boost')
    expect(wrappedKey('OctoCat', 2025, true)).not.toBe(wrappedKey('OctoCat', 2025))
    expect(isBoostKey(wrappedKey('octocat', 2025, true))).toBe(true)
    expect(isBoostKey(wrappedKey('octocat', 2025))).toBe(false)
  })

  it('keeps private-on and private-off token runs in separate jobs', () => {
    const off = wrappedKey('octocat', 2025, true)
    const on = wrappedKey('octocat', 2025, true, { includePrivate: true })
    expect(on).toBe('octocat:2025:boost:private')
    expect(on).not.toBe(off)
    // Every token variant is still dropped when the token changes; none leaks into the public key.
    expect([off, on].every(isBoostKey)).toBe(true)
    // Without a token the private choice is meaningless and cannot split a public result.
    expect(wrappedKey('octocat', 2025, false, { includePrivate: true })).toBe(wrappedKey('octocat', 2025))
  })

  it('tells the runner when a run is a Boost run', async () => {
    const seen: (boolean | undefined)[] = []
    const store = createWrappedStore(async ({ boost }) => {
      seen.push(boost)
      return sampleStats('light')
    }, createResultCache(null))
    store.subscribe('a:1', 'a', 1, () => {})
    store.subscribe('a:1:boost', 'a', 1, () => {}, true)
    await flush()
    expect(seen).toEqual([undefined, true])
  })

  it('drops Boost results when the token changes, keeps public ones, and refuses to cache a stale in-flight run', async () => {
    let finish: () => void = () => {}
    let calls = 0
    const store = createWrappedStore(() => {
      calls++
      return new Promise((resolve) => {
        finish = () => resolve(sampleStats('boost'))
      })
    }, createResultCache(null))

    // Result cached under the first token...
    store.subscribe('a:1:boost', 'a', 1, () => {}, true)
    finish()
    await flush()
    const hit = collect()
    store.subscribe('a:1:boost', 'a', 1, hit.listener, true)
    expect(hit.actions.at(-1)).toMatchObject({ type: 'success', fromCache: true })

    // ...is gone once the token changes, and the next request really runs again.
    store.invalidateBoost()
    const again = collect()
    store.subscribe('a:1:boost', 'a', 1, again.listener, true)
    expect(calls).toBe(2)
    expect(again.actions[0]).toMatchObject({ type: 'start' })

    // A run that started under the old token must not land in the cache after the token changed.
    store.invalidateBoost()
    finish()
    await flush()
    const late = collect()
    store.subscribe('a:1:boost', 'a', 1, late.listener, true)
    expect(calls).toBe(3)
    expect(late.actions[0]).toMatchObject({ type: 'start' })
  })
})

describe('Fast runs and skipping', () => {
  it('gives a Fast run its own key, so projected and exact results never mix', () => {
    expect(wrappedKey('OctoCat', 2025, false, { fast: true })).toBe('octocat:2025:fast')
    expect(wrappedKey('OctoCat', 2025, false, { fast: false })).toBe(wrappedKey('OctoCat', 2025))
    expect(wrappedKey('OctoCat', 2025, true, { includePrivate: true, fast: true })).toBe('octocat:2025:boost:private:fast')
    expect(isBoostKey(wrappedKey('octocat', 2025, true, { fast: true }))).toBe(true)
    expect(isBoostKey(wrappedKey('octocat', 2025, false, { fast: true }))).toBe(false)
  })

  it('tells the runner to go Fast', async () => {
    const seen: (boolean | undefined)[] = []
    const store = createWrappedStore(async ({ fast }) => {
      seen.push(fast)
      return sampleStats('light')
    }, createResultCache(null))
    store.subscribe('a:1', 'a', 1, () => {})
    store.subscribe('a:1:fast', 'a', 1, () => {}, false, { fast: true })
    await flush()
    expect(seen).toEqual([false, true])
  })

  it('settles the loading run when skipped, without aborting it or reporting an error', async () => {
    let settle: AbortSignal | undefined
    let signal: AbortSignal | undefined
    let finish: () => void = () => {}
    const store = createWrappedStore((params) => {
      settle = params.settle
      signal = params.signal
      return new Promise((resolve) => {
        finish = () => resolve(sampleStats('light'))
      })
    }, createResultCache(null))
    const seen = collect()
    store.subscribe('a:1', 'a', 1, seen.listener)
    store.skip('b:1')
    expect(settle?.aborted).toBe(false)
    store.skip('a:1')
    expect(settle?.aborted).toBe(true)
    expect(signal?.aborted).toBe(false)
    finish()
    await flush()
    expect(seen.actions.map((action) => action.type)).toEqual(['start', 'success'])
  })

  it('shows a count that was cut short without remembering it, so the next visit counts again', async () => {
    let cutShort = true
    let runs = 0
    const store = createWrappedStore(async ({ onCutShort }) => {
      runs++
      if (cutShort) onCutShort?.()
      return sampleStats('light')
    }, createResultCache(null))
    const first = collect()
    store.subscribe('a:1', 'a', 1, first.listener)
    await flush()
    expect(first.actions.at(-1)).toMatchObject({ type: 'success' })

    cutShort = false
    const second = collect()
    store.subscribe('a:1', 'a', 1, second.listener)
    await flush()
    expect(runs).toBe(2)
    expect(second.actions.at(-1)).not.toHaveProperty('fromCache')
    const later = collect()
    store.subscribe('a:1', 'a', 1, later.listener)
    expect(later.actions).toEqual([expect.objectContaining({ type: 'success', fromCache: true })])
    expect(runs).toBe(2)
  })

  it('ignores a skip when nothing is loading', () => {
    const store = createWrappedStore(async () => sampleStats('light'), createResultCache(null))
    expect(() => store.skip('a:1')).not.toThrow()
  })
})
