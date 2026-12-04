/** Briefly reuse finished reports in this tab, without trapping visitors on an incomplete snapshot. */
import type { RepoStats } from './types.ts'

const MAX_ENTRIES = 6
const REPORT_TTL = 5 * 60_000
const PARTIAL_TTL = 60_000
const reports = new Map<string, { stats: RepoStats; expires: number }>()

export const repoKey = (owner: string, repo: string, year: number): string => `${owner.toLowerCase()}/${repo.toLowerCase()}:${year}`

export function getCachedReport(owner: string, repo: string, year: number): RepoStats | undefined {
  const key = repoKey(owner, repo, year)
  const report = reports.get(key)
  if (!report) return undefined
  if (Date.now() >= report.expires) {
    reports.delete(key)
    return undefined
  }
  return report.stats
}

export const forgetCachedReport = (owner: string, repo: string, year: number): void => {
  reports.delete(repoKey(owner, repo, year))
}

/** Token-authenticated runs are never stored. */
export function cacheReport(stats: RepoStats, authenticated: boolean): void {
  if (authenticated) return
  const key = repoKey(stats.repo.owner, stats.repo.name, stats.year)
  reports.delete(key)
  const partial = stats.warnings.length > 0 || stats.totals.contributors.provenance === 'unavailable'
    || stats.people.contributors.provenance === 'sampled'
  reports.set(key, { stats, expires: Date.now() + (partial ? PARTIAL_TTL : REPORT_TTL) })
  while (reports.size > MAX_ENTRIES) {
    const oldest = reports.keys().next().value
    if (oldest === undefined) break
    reports.delete(oldest)
  }
}

export const clearCachedReports = (): void => reports.clear()
