/** React wrapper around the loader: one state machine for the budget check, two side loads, retries, and demo mode. */
import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react'
import { getBoostToken, useBoostTokenVersion } from '../boost/tokenStore.ts'
import { recordActivity } from '../stats/activityApi.ts'
import type { CollectProgress } from '../data/types.ts'
import type { ErrorInfo } from '../app/wrappedState.ts'
import { compareRefreshKey, hasRefresh, hasSaved, takeRefresh, takeSaved } from '../app/refreshIntent.ts'
import type { WrappedStats } from '../stats/types.ts'
import { assessBudget, fetchRateLimit, type BudgetAssessment } from './budget.ts'
import { demoPair } from './demo.ts'
import { countUncached, runCompare, type LoaderEvent } from './loader.ts'
import type { Side } from './rows.ts'

export type SideStatus = 'idle' | 'queued' | 'loading' | 'ready' | 'error'

export interface SideState {
  status: SideStatus
  progress: CollectProgress | null
  stats: WrappedStats | null
  error: ErrorInfo | null
}

/** checking: reading the rate limit; blocked: waiting on the visitor; loading: fetching; done: nothing left to do. */
export type ComparePhase = 'idle' | 'checking' | 'blocked' | 'loading' | 'done'

export interface CompareState {
  /** Which pair (and year) this state describes, so a new route never shows the previous pair's results. */
  key: string
  phase: ComparePhase
  sides: Record<Side, SideState>
  budget: BudgetAssessment | null
  uncached: number
  authenticated: boolean
}

const emptySide: SideState = { status: 'idle', progress: null, stats: null, error: null }
const queuedSide: SideState = { ...emptySide, status: 'queued' }
const SIDES: readonly Side[] = ['a', 'b']

export const initialCompareState: CompareState = {
  key: '',
  phase: 'idle',
  sides: { a: emptySide, b: emptySide },
  budget: null,
  uncached: 0,
  authenticated: false,
}

export const compareKey = (a: string, b: string, year: number): string => `${a.toLowerCase()}|${b.toLowerCase()}|${year}`

export type CompareAction =
  | { type: 'reset'; sides: readonly Side[]; key: string }
  | { type: 'phase'; phase: ComparePhase }
  | { type: 'budget'; budget: BudgetAssessment | null; uncached: number; authenticated: boolean }
  | { type: 'event'; event: LoaderEvent }
  | { type: 'queue'; sides: readonly Side[] }

const withSide = (state: CompareState, side: Side, patch: Partial<SideState>): CompareState => ({
  ...state,
  sides: { ...state.sides, [side]: { ...state.sides[side], ...patch } },
})

export function compareReducer(state: CompareState, action: CompareAction): CompareState {
  switch (action.type) {
    case 'reset':
      return {
        ...initialCompareState,
        key: action.key,
        sides: {
          a: action.sides.includes('a') ? queuedSide : emptySide,
          b: action.sides.includes('b') ? queuedSide : emptySide,
        },
      }
    case 'queue': {
      let next = state
      for (const side of action.sides) next = withSide(next, side, { status: 'queued', progress: null, error: null, stats: null })
      return next
    }
    case 'phase':
      return { ...state, phase: action.phase }
    case 'budget':
      return { ...state, budget: action.budget, uncached: action.uncached, authenticated: action.authenticated }
    case 'event': {
      const { event } = action
      switch (event.type) {
        case 'start':
          return withSide(state, event.side, { status: 'loading', progress: null, error: null })
        case 'progress':
          return withSide(state, event.side, { status: 'loading', progress: event.progress })
        case 'ready':
          return withSide(state, event.side, { status: 'ready', stats: event.stats, error: null })
        case 'error':
          return withSide(state, event.side, { status: 'error', error: event.error, stats: null })
      }
    }
  }
}

export interface UseCompareOptions {
  a?: string
  b?: string
  year: number
  demo?: boolean
}

export interface CompareData extends CompareState {
  /** Both profiles are ready. */
  pair: { a: WrappedStats; b: WrappedStats } | null
  retrySide: (side: Side) => void
  /** Retry every side that failed, e.g. right after signing in. */
  retryFailed: () => void
  /** Start over, re-reading the rate limit. */
  recheck: () => void
  /** Skip the heads-up and load anyway. */
  proceedAnyway: () => void
  /** Fetch both profiles again from GitHub, skipping copies saved in this browser (the rate-limit check still runs). */
  refresh: () => void
}

function countCompletedComparison(
  readySides: readonly Side[],
  freshSides: readonly Side[],
  alreadyReady: readonly Side[],
  expectedToken: string | null,
): void {
  const completed = new Set([...readySides, ...alreadyReady])
  if (expectedToken && getBoostToken() === expectedToken && freshSides.length > 0 && SIDES.every((side) => completed.has(side))) {
    void recordActivity('compare', expectedToken)
  }
}

const demoSide = (stats: WrappedStats): SideState => ({ status: 'ready', progress: null, stats, error: null })

export function useCompareData({ a, b, year, demo = false }: UseCompareOptions): CompareData {
  const tokenVersion = useBoostTokenVersion()
  const [state, dispatch] = useReducer(compareReducer, initialCompareState)
  const controller = useRef<AbortController | null>(null)
  const phaseRef = useRef<ComparePhase>('idle')
  const sidesRef = useRef(state.sides)
  useEffect(() => {
    phaseRef.current = state.phase
    sidesRef.current = state.sides
  }, [state.phase, state.sides])

  const target = useMemo(() => (a && b ? { a, b } : null), [a, b])
  const targetKey = target ? `${compareKey(target.a, target.b, year)}|${tokenVersion}` : ''
  // Set by `refresh` and kept through a rate-limit heads-up (so "load anyway" still refreshes) until a load starts.
  const refreshPending = useRef(false)

  const demoStats = useMemo(() => (demo && target ? demoPair(target.a, target.b, year) : null), [demo, target, year])

  const start = useCallback(
    async (skipBudget: boolean) => {
      if (!target) return
      controller.current?.abort()
      const run = new AbortController()
      controller.current = run
      const { signal } = run
      dispatch({ type: 'reset', sides: ['a', 'b'], key: targetKey })
      dispatch({ type: 'phase', phase: 'checking' })
      const expectedToken = getBoostToken()
      const authenticated = Boolean(expectedToken)
      // The landing page may have asked to skip saved copies, or to open them however old; taken once the load starts.
      const intent = compareRefreshKey(target.a, target.b, year)
      const refresh = refreshPending.current || hasRefresh(intent)
      const preferSaved = !refresh && hasSaved(intent)
      const uncached = refresh ? 2 : await countUncached([target.a, target.b], year, {}, preferSaved)
      if (signal.aborted) return
      let budget: BudgetAssessment | null = null
      if (!skipBudget && !authenticated && uncached > 0) {
        budget = assessBudget({ snapshot: await fetchRateLimit(undefined, signal), uncached, authenticated })
        if (signal.aborted) return
      }
      dispatch({ type: 'budget', budget, uncached, authenticated })
      if (budget && !budget.ok) {
        dispatch({ type: 'phase', phase: 'blocked' })
        return
      }
      dispatch({ type: 'phase', phase: 'loading' })
      refreshPending.current = false
      takeRefresh(intent)
      takeSaved(intent)
      const result = await runCompare({
        a: target.a,
        b: target.b,
        year,
        signal,
        ...(refresh ? { refresh } : {}),
        ...(preferSaved ? { preferSaved } : {}),
        onEvent: (event) => {
          if (!signal.aborted) dispatch({ type: 'event', event })
        },
      })
      if (!signal.aborted) {
        countCompletedComparison(result.readySides, result.freshSides, [], expectedToken)
        dispatch({ type: 'phase', phase: 'done' })
      }
    },
    [target, year, targetKey],
  )

  useEffect(() => {
    refreshPending.current = false
    if (demo || !targetKey) {
      dispatch({ type: 'reset', sides: [], key: targetKey })
      return
    }
    void start(false)
    return () => controller.current?.abort()
  }, [targetKey, demo, start])

  const retry = useCallback(
    (sides: readonly Side[]) => {
      if (!target || sides.length === 0 || phaseRef.current === 'loading' || phaseRef.current === 'checking') return
      controller.current?.abort()
      const run = new AbortController()
      controller.current = run
      phaseRef.current = 'loading'
      const alreadyReady = SIDES.filter((side) => !sides.includes(side) && sidesRef.current[side].status === 'ready')
      const expectedToken = getBoostToken()
      // The token may have been added, replaced, or forgotten since the last run; the loader reads it just in time.
      dispatch({ type: 'budget', budget: null, uncached: sides.length, authenticated: Boolean(getBoostToken()) })
      dispatch({ type: 'queue', sides })
      dispatch({ type: 'phase', phase: 'loading' })
      void runCompare({
        a: target.a,
        b: target.b,
        year,
        signal: run.signal,
        sides,
        onEvent: (event) => {
          if (!run.signal.aborted) dispatch({ type: 'event', event })
        },
      }).then((result) => {
        if (!run.signal.aborted) {
          countCompletedComparison(result.readySides, result.freshSides, alreadyReady, expectedToken)
          dispatch({ type: 'phase', phase: 'done' })
        }
      })
    },
    [target, year],
  )

  const retrySide = useCallback((side: Side) => retry([side]), [retry])
  const retryFailed = useCallback(() => retry(SIDES.filter((side) => sidesRef.current[side].status === 'error')), [retry])

  const recheck = useCallback(() => void start(false), [start])
  const proceedAnyway = useCallback(() => void start(true), [start])
  const refresh = useCallback(() => {
    if (phaseRef.current === 'loading' || phaseRef.current === 'checking') return
    refreshPending.current = true
    void start(false)
  }, [start])

  if (demo && demoStats) {
    return {
      ...initialCompareState,
      phase: 'done',
      sides: { a: demoSide(demoStats.a), b: demoSide(demoStats.b) },
      pair: demoStats,
      retrySide: () => undefined,
      retryFailed: () => undefined,
      recheck: () => undefined,
      proceedAnyway: () => undefined,
      refresh: () => undefined,
    }
  }

  // Until the effect above resets for a new pair, the state still holds the previous pair: show it as just starting.
  const current: CompareState =
    state.key === targetKey ? state : { ...initialCompareState, key: targetKey, phase: 'checking', sides: { a: queuedSide, b: queuedSide } }
  const pair = current.sides.a.stats && current.sides.b.stats ? { a: current.sides.a.stats, b: current.sides.b.stats } : null
  return { ...current, pair, retrySide, retryFailed, recheck, proceedAnyway, refresh }
}
