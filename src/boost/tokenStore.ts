/**
 * Memory-only holder for the optional Boost token. The token lives in this module's closure for the lifetime of
 * the tab: never written to storage, never put in a URL, never logged. Reloading the page forgets it.
 */
import { useSyncExternalStore } from 'react'

/** Where the held token came from: a pasted personal access token, or "Sign in with GitHub". */
export type TokenSource = 'pat' | 'github'

let token: string | null = null
let includePrivate = false
let login: string | null = null
let source: TokenSource | null = null
/** Bumps whenever the held token changes (added, replaced or forgotten). Carries no token data. */
let version = 0
const listeners = new Set<() => void>()

const notify = () => {
  for (const listener of [...listeners]) listener()
}

/** The current token, or `null` when the visitor has not added one. Read it just-in-time; do not copy it around. */
export function getBoostToken(): string | null {
  return token
}

export interface SetTokenOptions {
  includePrivate?: boolean
  /** The account the token belongs to, when known (always known after "Sign in with GitHub"). */
  login?: string | null
  source?: TokenSource
}

export function setBoostToken(next: string | null, options: SetTokenOptions = {}): void {
  const cleaned = next?.trim() || null
  const replaced = cleaned !== token
  // The private-contributions choice belongs to a token session: without a token it is always the safe default (off).
  const nextPrivate = cleaned === null ? false : (options.includePrivate ?? includePrivate)
  // Identity follows the token: a new token without identity details is an anonymous PAT.
  const nextLogin = cleaned === null ? null : options.login !== undefined ? options.login : replaced ? null : login
  const nextSource = cleaned === null ? null : (options.source ?? (replaced ? 'pat' : source))
  if (!replaced && nextPrivate === includePrivate && nextLogin === login && nextSource === source) return
  if (replaced) version++
  token = cleaned
  includePrivate = nextPrivate
  login = nextLogin
  source = nextSource
  notify()
}

/** The GitHub login of the held token, when known. */
export function getTokenLogin(): string | null {
  return login
}

export function useTokenLogin(): string | null {
  return useSyncExternalStore(subscribeBoostToken, getTokenLogin, () => null)
}

export function getTokenSource(): TokenSource | null {
  return source
}

export function useTokenSource(): TokenSource | null {
  return useSyncExternalStore(subscribeBoostToken, getTokenSource, () => null)
}

export function clearBoostToken(): void {
  setBoostToken(null)
}

export function subscribeBoostToken(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** True while a token is held. Components should depend on this boolean rather than on the token itself. */
export function useHasBoostToken(): boolean {
  return useSyncExternalStore(
    subscribeBoostToken,
    () => token !== null,
    () => false,
  )
}

/** Changes whenever the held token does. Carries no token data. */
export function getBoostTokenVersion(): number {
  return version
}

/** A counter that changes whenever the token does, so a screen can re-run work after a replaced token. */
export function useBoostTokenVersion(): number {
  return useSyncExternalStore(
    subscribeBoostToken,
    () => version,
    () => 0,
  )
}

/*
 * "Include private contributions": off by default, held in memory only and never alongside the token in any
 * storage. It resets to off whenever the token is forgotten or the page reloads, and a lookup made with it on is a
 * different job (and cache entry) from one made with it off.
 */

/** Whether the visitor allowed private contributions. Always false without a token. */
export function getIncludePrivate(): boolean {
  return token !== null && includePrivate
}

/** Flips the choice for the held token. Does nothing without one: pass it to `setBoostToken` when adding a token. */
export function setIncludePrivate(next: boolean): void {
  if (token === null) return
  setBoostToken(token, { includePrivate: next })
}

export function useIncludePrivate(): boolean {
  return useSyncExternalStore(subscribeBoostToken, getIncludePrivate, () => false)
}

/**
 * Cheap sanity check before spending a request on it: GitHub tokens (`ghp_…`, `github_pat_…`, legacy 40-hex…) are
 * one unbroken run of letters, digits and underscores. This only catches typos and pasted sentences; GitHub is the
 * judge of whether a token actually works.
 */
export function isPlausibleToken(value: string): boolean {
  return /^[A-Za-z0-9_]{20,255}$/.test(value.trim())
}

/*
 * One-shot hand-offs between screens. They carry intent only, never the token, and live in memory like the token.
 */
interface TokenPanelRequest {
  /** Drop the held token as the panel opens (used when GitHub has just rejected it). */
  forget: boolean
}

let panelRequest: TokenPanelRequest | null = null
let unlockPending = false

/** Asks the landing page to open its token panel the next time it mounts. */
export function requestTokenPanel(options: { forget?: boolean } = {}): void {
  panelRequest = { forget: options.forget === true }
  unlockPending = false
}

export function takeTokenPanelRequest(): TokenPanelRequest | null {
  const request = panelRequest
  panelRequest = null
  return request
}

export function peekTokenPanelRequest(): TokenPanelRequest | null {
  return panelRequest
}

/** Marks that a token was just added from the dashboard, so the Boost chapter can scroll into view once it exists. */
export function markBoostUnlock(): void {
  unlockPending = true
}

export function peekBoostUnlock(): boolean {
  return unlockPending
}

export function takeBoostUnlock(): boolean {
  const pending = unlockPending
  unlockPending = false
  return pending
}
