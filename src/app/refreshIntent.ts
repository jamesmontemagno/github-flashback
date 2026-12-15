/**
 * One-shot hand-offs from the landing page to the screen that loads the report. "Refresh" fetches it again from
 * GitHub; "saved" opens the copy saved in this browser even when `data/freshness.ts` would fetch it again (the visitor
 * pressed "Load last Flashback" and saw its date). The screen peeks while it starts and takes the request once its
 * load really begins, so React StrictMode's double effects and a rate-limit heads-up do not lose it. Memory only.
 */
const pending = new Set<string>()
const savedPending = new Set<string>()

export const profileRefreshKey = (username: string, year: number): string => `profile:${username.toLowerCase()}:${year}`
export const compareRefreshKey = (a: string, b: string, year: number): string =>
  `compare:${a.toLowerCase()}|${b.toLowerCase()}|${year}`
export const repoRefreshKey = (owner: string, repo: string, year: number): string =>
  `repo:${owner.toLowerCase()}/${repo.toLowerCase()}:${year}`

export function requestRefresh(key: string): void {
  savedPending.delete(key)
  pending.add(key)
}

export function hasRefresh(key: string): boolean {
  return pending.has(key)
}

/** True (once) when a refresh was requested for `key`. */
export function takeRefresh(key: string): boolean {
  return pending.delete(key)
}

export function requestSaved(key: string): void {
  pending.delete(key)
  savedPending.add(key)
}

export function hasSaved(key: string): boolean {
  return savedPending.has(key)
}

/** True (once) when the saved copy was asked for `key`. */
export function takeSaved(key: string): boolean {
  return savedPending.delete(key)
}

export function clearRefreshRequests(): void {
  pending.clear()
  savedPending.clear()
}
