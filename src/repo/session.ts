/**
 * Finished Repository Flashback reports, remembered so revisiting one costs no requests.
 *
 *  - Every finished report is saved in the browser (IndexedDB via `data/cache.ts`), so "Load last Flashback" can
 *    reopen it. They hold public repository data only (Repository Flashback never reads private repositories, even
 *    with a token), so they are shared by every visitor of this browser. Complete ones are kept in memory for this tab
 *    and served on their own while fresh, unless a signed-in visit still needs the linked co-author scan.
 *  - Incomplete snapshots (warnings, contributor numbers GitHub was still computing) are only reopened on request or
 *    as a rate-limit fallback. In memory they last a minute and only for the same kind of visit (with or without a
 *    token), so nobody is trapped on unavailable numbers.
 */
import { getSharedCache, repoReportKey, type WrappedCache } from '../data/cache.ts'
import { assessFreshness, isRetained } from '../data/freshness.ts'
import { CO_AUTHOR_SCAN_VERSION, type RepoStats } from './types.ts'

const MAX_ENTRIES = 6
const PARTIAL_TTL = 60_000

interface MemoryEntry {
  stats: RepoStats
  storedAt: number
  /** Incomplete snapshots only: whether a token collected it. */
  partial: { authenticated: boolean; expires: number } | null
}

const reports = new Map<string, MemoryEntry>()
let persistent: () => WrappedCache | null = getSharedCache

export const repoKey = repoReportKey

export function isCompleteReport(stats: RepoStats): boolean {
  return stats.warnings.length === 0 && !stats.people.truncated && stats.totals.contributors.provenance !== 'unavailable' && stats.people.contributors.provenance !== 'sampled'
}

const usable = (stats: RepoStats, storedAt: number, now: number): boolean =>
  assessFreshness({ year: stats.year, through: stats.through, storedAt }, new Date(now)).usable

const needsCoAuthorScan = (stats: RepoStats, authenticated: boolean): boolean =>
  authenticated && !stats.repo.isEmpty && !stats.notYetCreated && stats.people.coAuthorScanVersion !== CO_AUTHOR_SCAN_VERSION

const needsStarHistory = (stats: RepoStats, authenticated: boolean): boolean =>
  !stats.repo.isEmpty && !stats.notYetCreated &&
  (!stats.starHistory || (authenticated && !stats.budget.authenticated && stats.starHistory.year !== null && !stats.starHistory.lifetime))

/** A remembered report that is still worth showing without asking GitHub, from this tab's memory. */
export function getCachedReport(owner: string, repo: string, year: number, authenticated = false): RepoStats | undefined {
  const key = repoKey(owner, repo, year)
  const entry = reports.get(key)
  if (!entry) return undefined
  const now = Date.now()
  const fresh = entry.partial ? now < entry.partial.expires : usable(entry.stats, entry.storedAt, now)
  if (!fresh) {
    reports.delete(key)
    return undefined
  }
  if (entry.partial ? entry.partial.authenticated !== authenticated :
    needsCoAuthorScan(entry.stats, authenticated) || needsStarHistory(entry.stats, authenticated)) return undefined
  return entry.stats
}

function remember(stats: RepoStats, storedAt: number, partial: MemoryEntry['partial']): void {
  const key = repoKey(stats.repo.owner, stats.repo.name, stats.year)
  reports.delete(key)
  reports.set(key, { stats, storedAt, partial })
  while (reports.size > MAX_ENTRIES) {
    const oldest = reports.keys().next().value
    if (oldest === undefined) break
    reports.delete(oldest)
  }
}

/**
 * A report saved in this browser. By default only one that is still usable (and it is then remembered in memory);
 * `{ fallback: true }` also returns an older one within retention, for when GitHub's rate limit is in the way.
 * Never rejects.
 */
export async function loadSavedReport(
  owner: string,
  repo: string,
  year: number,
  options: { fallback?: boolean; authenticated?: boolean } = {},
): Promise<{ stats: RepoStats; storedAt: number } | undefined> {
  const saved = await Promise.resolve()
    .then(() => persistent()?.repos.get(owner, repo, year))
    .catch(() => undefined)
  if (!saved) return undefined
  const now = Date.now()
  if (isCompleteReport(saved.stats) && !needsCoAuthorScan(saved.stats, !!options.authenticated)
    && !needsStarHistory(saved.stats, !!options.authenticated) && usable(saved.stats, saved.storedAt, now)) {
    remember(saved.stats, saved.storedAt, null)
    return saved
  }
  return options.fallback && isRetained(saved.storedAt, new Date(now)) ? saved : undefined
}

/** Remembers a finished report and saves it in the browser; incomplete ones stay out of automatic reuse. */
export function cacheReport(stats: RepoStats, authenticated: boolean): void {
  const now = Date.now()
  if (isCompleteReport(stats)) remember(stats, now, null)
  else remember(stats, now, { authenticated, expires: now + PARTIAL_TTL })
  void Promise.resolve()
    .then(() => persistent()?.repos.set(stats, now))
    .catch(() => undefined)
}

/** Drops the in-memory copy (the next load asks GitHub again). */
export const forgetCachedReport = (owner: string, repo: string, year: number): void => {
  reports.delete(repoKey(owner, repo, year))
}

export const clearCachedReports = (): void => reports.clear()

/** Test seam: the browser cache to use, or `null` for memory only. */
export function setReportCache(cache: WrappedCache | null): void {
  persistent = cache ? () => cache : () => null
}

export function resetReportCache(): void {
  persistent = getSharedCache
}
