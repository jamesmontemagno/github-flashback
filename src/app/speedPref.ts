/**
 * "Fast" or "Exact" commit counting for profile lookups. Exact (the default) pages through every commit search
 * result to count distinct commits, which can take minutes on a busy profile. Fast reads the first pages and
 * projects the rest. The choice is a non-sensitive preference, so it is kept in this browser's localStorage.
 */
import { useSyncExternalStore } from 'react'

export const SPEED_STORAGE_KEY = 'wrapped:speed'

const listeners = new Set<() => void>()
let memory = false
/** True once a write has failed (a full or blocked store), so the stored value no longer matches the choice. */
let unsaved = false

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

/** True when the visitor chose Fast counting. */
export function getFastPref(): boolean {
  if (unsaved) return memory
  try {
    const store = storage()
    return store ? store.getItem(SPEED_STORAGE_KEY) === 'fast' : memory
  } catch {
    return memory
  }
}

export function setFastPref(fast: boolean): void {
  memory = fast
  try {
    if (fast) storage()?.setItem(SPEED_STORAGE_KEY, 'fast')
    else storage()?.removeItem(SPEED_STORAGE_KEY)
    unsaved = false
  } catch {
    // The store is full or blocked. Reading may still work, so the in-memory choice applies for this visit.
    unsaved = true
  }
  for (const listener of [...listeners]) listener()
}

export function subscribeFastPref(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useFastPref(): boolean {
  return useSyncExternalStore(subscribeFastPref, getFastPref, () => false)
}
