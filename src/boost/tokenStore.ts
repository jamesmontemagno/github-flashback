/**
 * Memory-only holder for the optional Boost token. The token lives in this module's closure for the lifetime of
 * the tab: never written to storage, never put in a URL, never logged. Reloading the page forgets it.
 */
import { useSyncExternalStore } from 'react'

let token: string | null = null
const listeners = new Set<() => void>()

const notify = () => {
  for (const listener of [...listeners]) listener()
}

/** The current token, or `null` when the visitor has not added one. Read it just-in-time; do not copy it around. */
export function getBoostToken(): string | null {
  return token
}

export function setBoostToken(next: string | null): void {
  const cleaned = next?.trim() || null
  if (cleaned === token) return
  token = cleaned
  notify()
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
