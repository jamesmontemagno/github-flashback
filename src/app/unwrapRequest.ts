/**
 * One-shot "flash back on this account" hand-off from anywhere (the header's account link) to the landing page, so the
 * landing page can run its usual checks and offer the optional power-ups before opening the results.
 */
import { useSyncExternalStore } from 'react'

let pending: string | null = null
let version = 0
const listeners = new Set<() => void>()

export function requestUnwrap(username: string): void {
  pending = username
  version++
  for (const fn of [...listeners]) fn()
}

export function takeUnwrapRequest(): string | null {
  const username = pending
  pending = null
  return username
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function useUnwrapRequestVersion(): number {
  return useSyncExternalStore(subscribe, () => version, () => 0)
}
