/** Finished reports kept for this tab so going back or reloading the same repository costs no requests. */
import type { RepoStats } from './types.ts'

const MAX_ENTRIES = 6
const reports = new Map<string, RepoStats>()

export const repoKey = (owner: string, repo: string, year: number): string => `${owner.toLowerCase()}/${repo.toLowerCase()}:${year}`

export const getCachedReport = (owner: string, repo: string, year: number): RepoStats | undefined => reports.get(repoKey(owner, repo, year))

/** Token-authenticated runs are never stored. */
export function cacheReport(stats: RepoStats, authenticated: boolean): void {
  if (authenticated) return
  const key = repoKey(stats.repo.owner, stats.repo.name, stats.year)
  reports.delete(key)
  reports.set(key, stats)
  while (reports.size > MAX_ENTRIES) {
    const oldest = reports.keys().next().value
    if (oldest === undefined) break
    reports.delete(oldest)
  }
}

export const clearCachedReports = (): void => reports.clear()
