/**
 * One-shot "fetch this again from GitHub" hand-off from the landing pop-up to the screen that loads the report.
 * The screen peeks while it starts and takes the request once its load really begins, so React StrictMode's double
 * effects and a rate-limit heads-up do not lose it. Memory only.
 */
const pending = new Set<string>()

export const profileRefreshKey = (username: string, year: number): string => `profile:${username.toLowerCase()}:${year}`
export const compareRefreshKey = (a: string, b: string, year: number): string =>
  `compare:${a.toLowerCase()}|${b.toLowerCase()}|${year}`
export const repoRefreshKey = (owner: string, repo: string, year: number): string =>
  `repo:${owner.toLowerCase()}/${repo.toLowerCase()}:${year}`

export function requestRefresh(key: string): void {
  pending.add(key)
}

export function hasRefresh(key: string): boolean {
  return pending.has(key)
}

/** True (once) when a refresh was requested for `key`. */
export function takeRefresh(key: string): boolean {
  return pending.delete(key)
}

export function clearRefreshRequests(): void {
  pending.clear()
}
