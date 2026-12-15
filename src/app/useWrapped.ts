/** `useWrapped(username, year)`: loads a Flashback report through the shared job store and exposes a simple state machine. */
import { useCallback, useEffect, useMemo, useReducer, useState } from 'react'
import { getBoostToken, subscribeBoostToken, useHasBoostToken, useIncludePrivate, useTokenLogin } from '../boost/tokenStore.ts'
import { runPipeline } from './pipeline.ts'
import { profileRefreshKey, takeRefresh, takeSaved } from './refreshIntent.ts'
import { recordActivity } from '../stats/activityApi.ts'
import { getFastPref } from './speedPref.ts'
import { createResultCache, createWrappedStore } from './wrappedStore.ts'
import type { WrappedStore } from './wrappedStore.ts'
import { initialWrappedState, wrappedKey, wrappedReducer } from './wrappedState.ts'
import type { WrappedState } from './wrappedState.ts'

let defaultStore: WrappedStore | null = null
function getStore(): WrappedStore {
  if (!defaultStore) {
    // Memory-only: the data layer already saves raw results in the browser (IndexedDB, see data/freshness.ts), so
    // stats are never stored twice.
    const store = createWrappedStore(runPipeline, createResultCache(null), {
      onFresh: (boost) => {
        const token = boost ? getBoostToken() : null
        if (token) void recordActivity('wrapped', token)
      },
    })
    // Whenever the token is added, changed, or forgotten, nothing produced under the old one may be served again.
    subscribeBoostToken(() => store.invalidateBoost())
    defaultStore = store
  }
  return defaultStore
}

export interface UseWrapped {
  state: WrappedState
  /** Re-runs the load (e.g. after a rate-limit wait or when back online). */
  retry: () => void
  /** Fetches the current result again from GitHub, skipping the copy saved in this browser. */
  refresh: () => void
  /** Stops the page-by-page commit count and finishes with a projected number. */
  skip: () => void
}

/**
 * Pass `null` for username to stay idle (landing, demo, and about routes). While a Boost token is held the load is
 * a separate, token-authenticated request, so adding or forgetting the token re-runs the same route. The same goes
 * for allowing private contributions, which re-runs the lookup under its own key.
 */
export function useWrapped(username: string | null, year: number): UseWrapped {
  const [state, dispatch] = useReducer(wrappedReducer, initialWrappedState)
  const [attempt, setAttempt] = useState(0)
  const boost = useHasBoostToken()
  const privateAllowed = useIncludePrivate()
  const owner = useTokenLogin()
  // Private contributions are only ever requested for the token's own account.
  const privateForUser = privateAllowed && (owner === null || owner.toLowerCase() === (username ?? '').toLowerCase())
  // Read when a lookup starts or is retried. The form on an error screen can then change it without restarting
  // that lookup, which would throw away what the visitor was typing.
  const lookup = `${username ?? ''}:${year}:${attempt}`
  const [speed, setSpeed] = useState(() => ({ lookup, fast: getFastPref() }))
  if (speed.lookup !== lookup) setSpeed({ lookup, fast: getFastPref() })
  const fast = speed.fast
  const options = useMemo(() => ({ includePrivate: boost && privateForUser, fast }), [boost, privateForUser, fast])

  useEffect(() => {
    if (!username) {
      dispatch({ type: 'reset' })
      return
    }
    const key = wrappedKey(username, year, boost, options)
    // The landing page asked to skip the copy saved in this browser, or to open it however old it is.
    const intent = profileRefreshKey(username, year)
    if (takeRefresh(intent)) getStore().refresh(key)
    else if (takeSaved(intent)) getStore().preferSaved(key)
    return getStore().subscribe(key, username, year, dispatch, boost, options)
  }, [username, year, attempt, boost, options])

  const retry = useCallback(() => setAttempt((n) => n + 1), [])

  // A stale result from the previous (user, year, mode) must never flash while the next one starts.
  const expectedKey = username ? wrappedKey(username, year, boost, options) : null
  const refresh = useCallback(() => {
    if (!expectedKey) return
    getStore().refresh(expectedKey)
    setAttempt((n) => n + 1)
  }, [expectedKey])
  const skip = useCallback(() => {
    if (expectedKey) getStore().skip(expectedKey)
  }, [expectedKey])
  const effective: WrappedState =
    expectedKey && state.status !== 'idle' && state.key !== expectedKey
      ? { status: 'loading', key: expectedKey, progress: null }
      : expectedKey && state.status === 'idle'
        ? { status: 'loading', key: expectedKey, progress: null }
        : state

  return { state: effective, retry, refresh, skip }
}
