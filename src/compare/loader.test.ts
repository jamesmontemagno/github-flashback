import { afterEach, describe, expect, it, vi } from 'vitest'
import { NetworkError, RateLimitError, UserNotFoundError } from '../data/errors.ts'
import { clearBoostToken, setBoostToken } from '../boost/tokenStore.ts'
import type { CollectedData, CollectOptions } from '../data/types.ts'
import { clearCompareMemory, compareProgressLabel, countUncached, listCompareMemory, peekCompareMemory, runCompare } from './loader.ts'
import type { LoaderEvent, LoaderModules } from './loader.ts'
import { person } from './testing.ts'

afterEach(() => clearCompareMemory())

const fakeData = (username: string): CollectedData => ({ username }) as unknown as CollectedData

interface Harness {
  modules: LoaderModules
  calls: CollectOptions[]
}

function harness(behave: (options: CollectOptions) => Promise<void> | void = () => undefined): Harness {
  const calls: CollectOptions[] = []
  const modules: LoaderModules = {
    collectAll: async (options) => {
      calls.push(options)
      await behave(options)
      options.onFresh?.()
      return fakeData(options.username)
    },
    computeStats: (data) => person({ login: (data as unknown as { username: string }).username }),
  }
  return { modules, calls }
}

async function run(
  h: Harness,
  extra: {
    a?: string
    b?: string
    token?: string | null
    viewer?: string | null
    includePrivate?: boolean
    sides?: ('a' | 'b')[]
    signal?: AbortSignal
    year?: number
    refresh?: boolean
  } = {},
) {
  const events: LoaderEvent[] = []
  await runCompare({
    a: extra.a ?? 'mona',
    b: extra.b ?? 'hubot',
    year: extra.year ?? 2025,
    signal: extra.signal ?? new AbortController().signal,
    onEvent: (event) => events.push(event),
    ...(extra.sides ? { sides: extra.sides } : {}),
    ...(extra.refresh ? { refresh: true } : {}),
    deps: { loadModules: async () => h.modules, getToken: () => extra.token ?? null, getViewer: async () => extra.viewer ?? null },
  })
  return events
}

const types = (events: LoaderEvent[]) => events.map((e) => `${e.type}:${e.side}`)

describe('runCompare', () => {
  it('starts both signed-in profiles before either finishes, using one request coordinator', async () => {
    let release!: () => void
    const pending = new Promise<void>((resolve) => { release = resolve })
    const h = harness(() => pending)
    const comparison = run(h, { token: 'token', viewer: 'mona' })
    await vi.waitFor(() => expect(h.calls).toHaveLength(2))
    expect(h.calls.map((call) => call.username)).toEqual(['mona', 'hubot'])
    expect(h.calls[0].coordinator).toBeDefined()
    expect(h.calls[0].coordinator).toBe(h.calls[1].coordinator)
    release()
    expect(types(await comparison)).toEqual(['start:a', 'start:b', 'ready:a', 'ready:b'])
  })

  it.each([null, 'token'])('publishes a saved B while fresh A is still pending (token=%s)', async (token) => {
    let release!: () => void
    const pending = new Promise<void>((resolve) => { release = resolve })
    const h = harness(() => pending)
    const events: LoaderEvent[] = []
    const readCached = vi.fn(async (login: string) => login === 'hubot' ? fakeData(login) : undefined)
    const comparison = runCompare({
      a: 'mona', b: 'hubot', year: 2025,
      signal: new AbortController().signal,
      onEvent: (event) => events.push(event),
      deps: {
        loadModules: async () => h.modules,
        getToken: () => token,
        getViewer: async () => 'mona',
        readCached,
      },
    })
    await vi.waitFor(() => expect(h.calls).toHaveLength(1))
    expect(types(events)).toEqual(['ready:b', 'start:a'])
    expect(h.calls[0].username).toBe('mona')
    expect(readCached).toHaveBeenCalledWith('hubot', 2025, token ? { mode: 'boost', viewer: 'mona' } : { mode: 'public' }, false)
    release()
    expect(await comparison).toEqual({ readySides: ['a', 'b'], freshSides: token ? ['a'] : [] })
  })

  it('reads retained saved sides however old when the saved comparison was asked for', async () => {
    const h = harness()
    const readCached = vi.fn(async (login: string) => fakeData(login))
    const result = await runCompare({
      a: 'mona', b: 'hubot', year: 2025, preferSaved: true,
      signal: new AbortController().signal, onEvent: () => {},
      deps: { loadModules: async () => h.modules, getToken: () => null, readCached },
    })
    expect(readCached).toHaveBeenCalledWith('mona', 2025, { mode: 'public' }, true)
    expect(h.calls).toHaveLength(0)
    expect(result).toEqual({ readySides: ['a', 'b'], freshSides: [] })
    // A reopened copy may be partial, so an ordinary comparison afterwards collects again rather than recalling it.
    await runCompare({
      a: 'mona', b: 'hubot', year: 2025,
      signal: new AbortController().signal, onEvent: () => {},
      deps: { loadModules: async () => h.modules, getToken: () => null, readCached: async () => undefined },
    })
    expect(h.calls.map((call) => call.username)).toEqual(['mona', 'hubot'])
  })

  it('bypasses saved sides on refresh', async () => {
    const h = harness()
    const readCached = vi.fn(async () => fakeData('cached'))
    await runCompare({
      a: 'mona', b: 'hubot', year: 2025, refresh: true,
      signal: new AbortController().signal, onEvent: () => {},
      deps: { loadModules: async () => h.modules, getToken: () => 'token', getViewer: async () => 'mona', readCached },
    })
    expect(readCached).not.toHaveBeenCalled()
    expect(h.calls.map((call) => [call.username, call.refresh])).toEqual([['mona', true], ['hubot', true]])
  })

  it('keeps a cache failure on its own side instead of rejecting the whole comparison', async () => {
    const h = harness()
    const events: LoaderEvent[] = []
    const result = await runCompare({
      a: 'mona', b: 'hubot', year: 2025,
      signal: new AbortController().signal, onEvent: (event) => events.push(event),
      deps: {
        loadModules: async () => h.modules,
        getToken: () => 'token',
        getViewer: async () => 'mona',
        readCached: async (login) => {
          if (login === 'mona') throw new NetworkError('cache read failed')
          return undefined
        },
      },
    })
    expect(result).toEqual({ readySides: ['b'], freshSides: ['b'] })
    expect(events.filter((event) => event.type === 'error').map((event) => event.side)).toEqual(['a'])
    expect(h.calls.map((call) => call.username)).toEqual(['hubot'])
  })

  it('cancels both active signed-in sides without publishing results or errors', async () => {
    const controller = new AbortController()
    let release!: () => void
    const pending = new Promise<void>((resolve) => { release = resolve })
    const h = harness(() => pending)
    const events: LoaderEvent[] = []
    const result = runCompare({
      a: 'mona', b: 'hubot', year: 2025,
      signal: controller.signal, onEvent: (event) => events.push(event),
      deps: { loadModules: async () => h.modules, getToken: () => 'token', getViewer: async () => 'mona', readCached: async () => undefined },
    })
    await vi.waitFor(() => expect(h.calls).toHaveLength(2))
    controller.abort()
    release()
    expect(await result).toEqual({ readySides: [], freshSides: [] })
    expect(types(events)).toEqual(['start:a', 'start:b'])
    expect(h.calls.every((call) => call.signal?.aborted)).toBe(true)
  })

  it('does not publish either side after the token changes during an overlapping load', async () => {
    let token: string | null = 'original'
    let release!: () => void
    const pending = new Promise<void>((resolve) => { release = resolve })
    const h = harness(() => pending)
    const events: LoaderEvent[] = []
    const comparison = runCompare({
      a: 'mona', b: 'hubot', year: 2025,
      signal: new AbortController().signal, onEvent: (event) => events.push(event),
      deps: { loadModules: async () => h.modules, getToken: () => token, getViewer: async () => 'mona', readCached: async () => undefined },
    })
    await vi.waitFor(() => expect(h.calls).toHaveLength(2))
    token = 'replacement'
    release()
    expect(await comparison).toEqual({ readySides: [], freshSides: [] })
    expect(events.filter((event) => event.type === 'ready' || event.type === 'error')).toEqual([])
    expect(peekCompareMemory('mona', 2025, true)).toBeUndefined()
  })

  it('keeps the successful signed-in side and stable side ordering when the other fails', async () => {
    const h = harness((options) => {
      if (options.username === 'mona') throw new UserNotFoundError('mona')
    })
    const events = await run(h, { token: 'token', viewer: 'mona' })
    expect(events.filter((event) => event.type === 'error').map((event) => event.side)).toEqual(['a'])
    expect(events.filter((event) => event.type === 'ready').map((event) => event.side)).toEqual(['b'])
  })

  it('marks successful fresh sides only for an authenticated run', async () => {
    const h = harness()
    const events: LoaderEvent[] = []
    const result = await runCompare({
      a: 'mona',
      b: 'hubot',
      year: 2025,
      signal: new AbortController().signal,
      onEvent: (event) => events.push(event),
      deps: { loadModules: async () => h.modules, getToken: () => 'token', getViewer: async () => 'mona' },
    })
    expect(result).toEqual({ readySides: ['a', 'b'], freshSides: ['a', 'b'] })

    const publicResult = await runCompare({
      a: 'other-a',
      b: 'other-b',
      year: 2025,
      signal: new AbortController().signal,
      onEvent: () => {},
      deps: { loadModules: async () => h.modules, getToken: () => null },
    })
    expect(publicResult).toEqual({ readySides: ['a', 'b'], freshSides: [] })
  })

  it('loads the two sides one after the other', async () => {
    const order: string[] = []
    const h = harness(async (o) => {
      order.push(`start ${o.username}`)
      await Promise.resolve()
      order.push(`end ${o.username}`)
    })
    const events = await run(h)
    expect(order).toEqual(['start mona', 'end mona', 'start hubot', 'end hubot'])
    expect(types(events)).toEqual(['start:a', 'ready:a', 'start:b', 'ready:b'])
  })

  it('forwards progress for the right side', async () => {
    const h = harness((o) => o.onProgress?.({ step: 'commits', label: 'x', done: 1, total: 4 }))
    const events = await run(h)
    expect(events.filter((e) => e.type === 'progress').map((e) => e.side)).toEqual(['a', 'b'])
  })

  it('keeps loading the other side when one fails, with a classified error', async () => {
    const h = harness((o) => {
      if (o.username === 'mona') throw new UserNotFoundError('mona')
    })
    const events = await run(h)
    expect(types(events)).toEqual(['start:a', 'error:a', 'start:b', 'ready:b'])
    const failure = events.find((e) => e.type === 'error')
    expect(failure && failure.type === 'error' && failure.error.kind).toBe('not-found')
  })

  it('reports rate limits and network failures per side', async () => {
    const h = harness((o) => {
      if (o.username === 'mona') throw new RateLimitError(1_800_000_000, false)
      throw new NetworkError('offline')
    })
    const events = await run(h)
    const kinds = events.filter((e) => e.type === 'error').map((e) => (e.type === 'error' ? e.error.kind : ''))
    expect(kinds).toEqual(['rate-limit', 'network'])
  })

  it('retries just the requested side', async () => {
    const h = harness()
    const events = await run(h, { sides: ['b'] })
    expect(types(events)).toEqual(['start:b', 'ready:b'])
    expect(h.calls.map((c) => c.username)).toEqual(['hubot'])
  })

  it('stops quietly when aborted: no error events', async () => {
    const controller = new AbortController()
    const h = harness(() => {
      controller.abort()
      throw new DOMException('Aborted', 'AbortError')
    })
    const events = await run(h, { signal: controller.signal })
    expect(events.filter((e) => e.type === 'error')).toEqual([])
    expect(h.calls).toHaveLength(1)
  })

  it('does not start at all when already aborted', async () => {
    const controller = new AbortController()
    controller.abort()
    const h = harness()
    expect(await run(h, { signal: controller.signal })).toEqual([])
    expect(h.calls).toEqual([])
  })

  it('reports a module-load failure on every requested side', async () => {
    const events: LoaderEvent[] = []
    await runCompare({
      a: 'mona',
      b: 'hubot',
      year: 2025,
      signal: new AbortController().signal,
      onEvent: (e) => events.push(e),
      deps: {
        loadModules: async () => {
          throw new TypeError('Failed to fetch dynamically imported module')
        },
        getToken: () => null,
      },
    })
    expect(types(events)).toEqual(['error:a', 'error:b'])
  })

  it('remembers finished profiles for this tab so a retry or revisit is free', async () => {
    const h = harness()
    await run(h)
    expect(peekCompareMemory('Mona', 2025)).toBeDefined()
    const again = await run(h)
    expect(h.calls).toHaveLength(2)
    expect(types(again)).toEqual(['ready:a', 'ready:b'])
    await run(h, { year: 2024 })
    expect(h.calls).toHaveLength(4)
  })

  it('does not remember failures', async () => {
    const h = harness((o) => {
      if (o.username === 'mona') throw new NetworkError('offline')
    })
    await run(h)
    expect(peekCompareMemory('mona', 2025)).toBeUndefined()
    expect(peekCompareMemory('hubot', 2025)).toBeDefined()
  })
})

describe('refresh', () => {
  it('fetches both sides again, skipping what this tab remembers and what the browser saved', async () => {
    const first = harness()
    await run(first)
    const again = harness()
    await run(again)
    expect(again.calls).toHaveLength(0)

    const refreshed = harness()
    const events = await run(refreshed, { refresh: true })
    expect(refreshed.calls.map((c) => [c.username, c.refresh])).toEqual([
      ['mona', true],
      ['hubot', true],
    ])
    expect(types(events)).toEqual(['start:a', 'ready:a', 'start:b', 'ready:b'])
  })

  it('forgets profiles this tab fetched too long ago and fetches them again', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date('2026-03-01T12:00:00Z'))
      const fetchedAt: Record<string, string> = { mona: '2026-01-10T00:00:00.000Z', hubot: '2026-02-28T12:00:00.000Z' }
      const first = harness()
      first.modules.computeStats = (d) => {
        const login = (d as unknown as { username: string }).username
        return { ...person({ login }), fetchedAt: fetchedAt[login] }
      }
      await run(first)

      expect(listCompareMemory(2025).map((s) => s.username)).toEqual(['hubot'])
      expect(peekCompareMemory('mona', 2025)).toBeUndefined()
      expect(await countUncached(['mona', 'hubot'], 2025, { isCached: async () => false, getToken: () => null })).toBe(1)

      const again = harness()
      await run(again)
      expect(again.calls.map((c) => c.username)).toEqual(['mona'])
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('quick collection', () => {
  it('asks the collector for the quick trim on every side, signed in or not', async () => {
    const anonymous = harness()
    await run(anonymous)
    expect(anonymous.calls.map((call) => call.quick)).toEqual([true, true])

    clearCompareMemory()
    const signedIn = harness()
    await run(signedIn, { token: 'ghp_secret', viewer: 'monalisa' })
    expect(signedIn.calls.map((call) => call.quick)).toEqual([true, true])
  })

  it('reads a saved quick copy when there is no saved full profile', async () => {
    const { getSharedCache } = await import('../data/cache.ts')
    const results = getSharedCache().results
    const saved = { username: 'quickmona', year: 2025, through: '2025-12-31', quick: true } as unknown as CollectedData
    await results.set(saved, Date.now(), { mode: 'public', quick: true })
    try {
      const h = harness()
      const events = await run(h, { a: 'quickmona' })
      expect(events.filter((event) => event.type === 'ready').map((event) => event.side)).toContain('a')
      expect(h.calls.map((call) => call.username)).toEqual(['hubot'])
    } finally {
      await getSharedCache().clear()
    }
  })

  it('loads the newest retained copy when the saved comparison was asked for', async () => {
    const { getSharedCache } = await import('../data/cache.ts')
    const results = getSharedCache().results
    const day = 24 * 60 * 60 * 1000
    const copy = (through: string) => ({ username: 'savedmona', year: 2025, through }) as unknown as CollectedData
    await results.set(copy('2025-11-01'), Date.now() - 40 * day, { mode: 'public' })
    await results.set(copy('2025-12-10'), Date.now() - day, { mode: 'public', quick: true })
    try {
      const h = harness()
      const shown: string[] = []
      const modules: LoaderModules = {
        ...h.modules,
        computeStats: (data) => {
          shown.push(data.through)
          return h.modules.computeStats(data)
        },
      }
      await runCompare({
        a: 'savedmona', b: 'hubot', year: 2025, preferSaved: true, sides: ['a'],
        signal: new AbortController().signal, onEvent: () => {},
        deps: { loadModules: async () => modules, getToken: () => null },
      })
      expect(h.calls).toHaveLength(0)
      expect(shown).toEqual(['2025-12-10'])
    } finally {
      await getSharedCache().clear()
    }
  })
})

describe('token handling', () => {
  it('clears authenticated memory when the signed-in session changes', async () => {
    setBoostToken('first', { login: 'mona' })
    try {
      const h = harness()
      await run(h, { token: 'first', viewer: 'mona' })
      expect(peekCompareMemory('mona', 2025, true)).toBeDefined()
      setBoostToken('second', { login: 'other' })
      expect(peekCompareMemory('mona', 2025, true)).toBeUndefined()
    } finally {
      clearBoostToken()
    }
  })

  it('passes the token to the collector only when there is one', async () => {
    const without = harness()
    await run(without)
    expect(without.calls.every((c) => !('token' in c))).toBe(true)

    clearCompareMemory()
    const withToken = harness()
    await run(withToken, { token: 'ghp_secret', viewer: 'monalisa' })
    expect(withToken.calls.every((c) => c.token === 'ghp_secret' && c.viewer === 'monalisa')).toBe(true)
  })

  it('keeps token-backed results apart from public ones in memory', async () => {
    const h = harness()
    await run(h, { token: 'ghp_secret' })
    expect(peekCompareMemory('mona', 2025)).toBeUndefined()
    expect(peekCompareMemory('mona', 2025, true)).toBeDefined()
  })

  it('always excludes private contributions, even when the visitor enabled them elsewhere', async () => {
    const strict = harness()
    await run(strict, { token: 'ghp_secret' })
    expect(strict.calls.every((c) => c.includePrivate === false)).toBe(true)

    clearCompareMemory()
    const open = harness()
    await run(open, { token: 'ghp_secret', includePrivate: true })
    expect(open.calls.map((c) => c.username)).toEqual(['mona', 'hubot'])
    expect(open.calls.every((c) => c.includePrivate === false)).toBe(true)
    expect(peekCompareMemory('mona', 2025, true)).toBeDefined()
  })

  it('ignores the private switch without a token', async () => {
    const h = harness()
    await run(h, { includePrivate: true })
    expect(h.calls.every((c) => !('includePrivate' in c))).toBe(true)
  })

  it('scrubs the token from errors before they reach the UI', async () => {
    const h = harness(() => {
      throw new Error('Bad credentials for ghp_secret')
    })
    const events = await run(h, { token: 'ghp_secret' })
    const failure = events.find((e) => e.type === 'error')
    expect(failure && failure.type === 'error' && failure.error.message).toBe('Bad credentials for [token]')
  })
})

describe('listCompareMemory', () => {
  it('lists the people loaded in this tab for one year and mode, most recent first', async () => {
    await run(harness(), { a: 'mona', b: 'hubot' })
    await run(harness(), { a: 'mona', b: 'octocat' })
    await run(harness(), { a: 'mona', b: 'hubot', year: 2024 })
    await run(harness(), { a: 'mona', b: 'monalisa', token: 'ghp_secret' })
    const logins = (list: { username: string }[]) => list.map((s) => s.username)
    expect(logins(listCompareMemory(2025))).toEqual(['octocat', 'hubot', 'mona'])
    expect(logins(listCompareMemory(2024))).toEqual(['hubot', 'mona'])
    expect(logins(listCompareMemory(2025, true))).toEqual(['monalisa', 'mona'])
  })
})

describe('countUncached', () => {
  it('skips profiles that are cached in memory or on disk', async () => {
    const isCached = vi.fn(async (login: string) => login === 'hubot')
    expect(await countUncached(['mona', 'hubot'], 2025, { isCached, getToken: () => null })).toBe(1)
    await run(harness(), { a: 'mona', b: 'octocat' })
    expect(await countUncached(['mona', 'octocat'], 2025, { isCached: async () => false, getToken: () => null })).toBe(0)
  })

  it('checks public saved results for visitors without a token', async () => {
    const isCached = vi.fn(async () => true)
    expect(await countUncached(['mona'], 2025, { isCached, getToken: () => null })).toBe(0)
    expect(isCached).toHaveBeenCalledWith('mona', 2025, { mode: 'public' }, false)
  })

  it('checks only the token owner\'s saved Boost results, and none when the owner is unknown', async () => {
    const isCached = vi.fn(async () => true)
    expect(await countUncached(['mona', 'hubot'], 2025, { isCached, getToken: () => 'ghp_secret', getViewer: async () => 'monalisa' })).toBe(0)
    expect(isCached).toHaveBeenCalledWith('mona', 2025, { mode: 'boost', viewer: 'monalisa' }, false)

    isCached.mockClear()
    expect(await countUncached(['mona', 'hubot'], 2025, { isCached, getToken: () => 'ghp_secret', getViewer: async () => null })).toBe(2)
    expect(isCached).not.toHaveBeenCalled()
  })
})

describe('compareProgressLabel', () => {
  it('uses neutral third-person labels', () => {
    expect(compareProgressLabel(null)).toBe('Getting ready')
    expect(compareProgressLabel({ step: 'reviews' })).toBe('Counting reviews')
    expect(compareProgressLabel({ step: 'mystery' })).toBe('Working on it')
  })
})
