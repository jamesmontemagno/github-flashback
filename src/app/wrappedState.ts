/** State machine for loading a Wrapped: idle | loading(progress) | ready(stats) | error(kind). Pure, so it is unit-tested. */
import type { CollectProgress } from '../data/types.ts'
import {
  AbortedError,
  InvalidTokenError,
  NetworkError,
  RateLimitError,
  UnsupportedAccountError,
  UserNotFoundError,
} from '../data/errors.ts'
import type { WrappedStats } from '../stats/types.ts'

export type ErrorKind = 'not-found' | 'unsupported' | 'rate-limit' | 'invalid-token' | 'network' | 'unknown'

export interface ErrorInfo {
  kind: ErrorKind
  message: string
  /** Account name the error is about, when known. */
  username?: string
  /** `User`, `Organization`, ... for unsupported accounts. */
  accountType?: string
  /** Epoch seconds when GitHub will accept requests again (rate limit). */
  resetAt?: number | null
  authenticated?: boolean
}

export type WrappedState =
  | { status: 'idle' }
  | { status: 'loading'; key: string; progress: CollectProgress | null }
  | { status: 'ready'; key: string; stats: WrappedStats; fromCache: boolean }
  | { status: 'error'; key: string; error: ErrorInfo }

export type WrappedAction =
  | { type: 'reset' }
  | { type: 'start'; key: string }
  | { type: 'progress'; key: string; progress: CollectProgress }
  | { type: 'success'; key: string; stats: WrappedStats; fromCache?: boolean }
  | { type: 'failure'; key: string; error: ErrorInfo }

export const initialWrappedState: WrappedState = { status: 'idle' }

const BOOST_SUFFIX = ':boost'
const PRIVATE_SUFFIX = ':private'
const EXACT_SUFFIX = ':exact'

/** Per-run choices that change what a lookup fetches, so each combination is its own result. */
export interface RunOptions {
  /** Token runs only: also count private repositories. Off means strictly public numbers. */
  includePrivate?: boolean
  /** Opt-in: also ask the community calendar service (jogruber) for the exact calendar. */
  exactCalendar?: boolean
}

/**
 * `boost` marks a token-authenticated run so a public result is never reused for it (and vice versa).
 * `includePrivate` (token runs only) and `exactCalendar` add their own marker, so a strictly public run and a
 * private-inclusive one, or an estimated calendar and an exact one, never share a result or an in-flight job.
 */
export function wrappedKey(username: string, year: number, boost = false, options: RunOptions = {}): string {
  const privateMarker = boost && options.includePrivate === true ? PRIVATE_SUFFIX : ''
  const exactMarker = options.exactCalendar === true ? EXACT_SUFFIX : ''
  return `${username.toLowerCase()}:${year}${boost ? BOOST_SUFFIX : ''}${privateMarker}${exactMarker}`
}

export function isBoostKey(key: string): boolean {
  return /:boost(:|$)/.test(key)
}

export function wrappedReducer(state: WrappedState, action: WrappedAction): WrappedState {
  switch (action.type) {
    case 'reset':
      return initialWrappedState
    case 'start':
      return { status: 'loading', key: action.key, progress: null }
    case 'progress': {
      // Ignore late events from a superseded request, and never move progress backwards.
      if (state.status !== 'loading' || state.key !== action.key) return state
      const prev = state.progress
      if (prev && action.progress.done < prev.done) return { ...state, progress: { ...action.progress, done: prev.done } }
      return { ...state, progress: action.progress }
    }
    case 'success':
      return { status: 'ready', key: action.key, stats: action.stats, fromCache: action.fromCache ?? false }
    case 'failure':
      return { status: 'error', key: action.key, error: action.error }
  }
}

function looksOffline(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true
  // fetch() rejects with a bare TypeError when the network is unreachable.
  return error instanceof TypeError
}

export function classifyError(error: unknown, username?: string): ErrorInfo {
  if (error instanceof UserNotFoundError) return { kind: 'not-found', message: error.message, username: error.username }
  if (error instanceof UnsupportedAccountError) {
    return { kind: 'unsupported', message: error.message, username: error.username, accountType: error.accountType }
  }
  if (error instanceof RateLimitError) {
    return {
      kind: 'rate-limit',
      message: error.message,
      resetAt: error.resetAt,
      authenticated: error.authenticated,
      ...(username ? { username } : {}),
    }
  }
  if (error instanceof InvalidTokenError) return { kind: 'invalid-token', message: error.message }
  if (error instanceof NetworkError || looksOffline(error)) {
    return { kind: 'network', message: error instanceof Error ? error.message : 'Network error', ...(username ? { username } : {}) }
  }
  return {
    kind: 'unknown',
    message: error instanceof Error ? error.message : 'Something unexpected happened.',
    ...(username ? { username } : {}),
  }
}

export function isAbort(error: unknown): boolean {
  return error instanceof AbortedError || (error instanceof DOMException && error.name === 'AbortError')
}

/** 0..1 completion, tolerant of `total` growing when fallbacks kick in. */
export function progressFraction(progress: CollectProgress | null): number {
  if (!progress || progress.total <= 0) return 0
  return Math.max(0, Math.min(1, progress.done / progress.total))
}

/**
 * Pull "waiting 12s" style countdowns out of a progress message such as "Rate limit: waiting 12s".
 * Returns whole seconds or null when the message is not a rate-limit wait.
 */
export function parseWaitSeconds(message: string | undefined): number | null {
  if (!message || !/rate|limit|wait|throttl/i.test(message)) return null
  const minutes = /(\d+)\s*(?:m|min|minutes?)\b/i.exec(message)
  const seconds = /(\d+)\s*(?:s|sec|seconds?)\b/i.exec(message)
  if (!minutes && !seconds) return null
  return (minutes ? Number(minutes[1]) * 60 : 0) + (seconds ? Number(seconds[1]) : 0)
}
