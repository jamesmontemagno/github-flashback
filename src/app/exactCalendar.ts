/**
 * Per-lookup opt-in to the exact calendar.
 *
 * Wrapped builds the calendar from GitHub's own APIs by default. "Use the exact calendar" additionally asks
 * github-contributions-api.jogruber.de, a community service that is not run by GitHub and learns the username.
 * That needs an explicit yes for each lookup, so the answer lives in memory only (never in storage or a URL),
 * is keyed by username and year, and is forgotten when the tab is closed.
 */
import { useSyncExternalStore } from 'react'

const requested = new Set<string>()
const listeners = new Set<() => void>()

const keyOf = (username: string, year: number) => `${username.toLowerCase()}:${year}`

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function hasExactCalendarRequest(username: string, year: number): boolean {
  return requested.has(keyOf(username, year))
}

/** Records the visitor's yes for this lookup; the dashboard then re-runs it with the exact calendar. */
export function requestExactCalendar(username: string, year: number): void {
  const key = keyOf(username, year)
  if (requested.has(key)) return
  requested.add(key)
  for (const listener of [...listeners]) listener()
}

/** Forgets every opt-in (used by tests). */
export function resetExactCalendarRequests(): void {
  if (requested.size === 0) return
  requested.clear()
  for (const listener of [...listeners]) listener()
}

export function useExactCalendarRequest(username: string | null, year: number): boolean {
  return useSyncExternalStore(
    subscribe,
    () => (username ? hasExactCalendarRequest(username, year) : false),
    () => false,
  )
}
