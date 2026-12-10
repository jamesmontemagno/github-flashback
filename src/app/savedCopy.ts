/**
 * Is there a copy saved in this browser that a report would show instead of asking GitHub? The landing pop-up uses
 * this to offer "Use saved copy" or "Refresh from GitHub". Only copies `data/freshness.ts` calls usable count: older
 * ones are fetched again anyway. Each lookup uses the same saved-result scope as the run it stands in for, so a
 * private-inclusive copy never answers for a public-only run (or the other way round). The data modules load lazily
 * and every lookup resolves to `null` on any failure.
 */
import { getBoostToken } from '../boost/tokenStore.ts'
import type { ResultScope } from '../data/cache.ts'

export interface SavedCopy {
  /** When the (oldest) saved copy was stored, epoch milliseconds. */
  storedAt: number
  /** Compare only: how many of the two people have a saved copy. */
  count?: number
}

async function profileScope(includePrivate: boolean): Promise<ResultScope | null> {
  if (!getBoostToken()) return { mode: 'public' }
  const { resolveTokenViewer } = await import('../boost/viewer.ts')
  const viewer = await resolveTokenViewer()
  // Token results without a known owner are never saved, so there is nothing to find.
  return viewer ? { mode: includePrivate ? 'boost-private' : 'boost', viewer } : null
}

async function usableResult(login: string, year: number, scope: ResultScope): Promise<number | null> {
  const [{ getSharedCache }, { assessFreshness, isRetained }] = await Promise.all([
    import('../data/cache.ts'),
    import('../data/freshness.ts'),
  ])
  const stored = await getSharedCache().results.get(login, year, scope)
  if (!stored) return null
  const now = new Date()
  if (!isRetained(stored.storedAt, now)) return null
  return assessFreshness({ year, through: stored.data.through, storedAt: stored.storedAt }, now).usable ? stored.storedAt : null
}

/** `includePrivate`: the run will include private contributions (signed in, own account, opted in). */
export async function findSavedProfile(username: string, year: number, includePrivate: boolean): Promise<SavedCopy | null> {
  try {
    const scope = await profileScope(includePrivate)
    if (!scope) return null
    const storedAt = await usableResult(username, year, scope)
    return storedAt === null ? null : { storedAt }
  } catch {
    return null
  }
}

/** Compare runs are always strictly public numbers (saved per token owner while signed in). */
export async function findSavedComparison(a: string, b: string, year: number): Promise<SavedCopy | null> {
  try {
    const scope = await profileScope(false)
    if (!scope) return null
    const found = (await Promise.all([a, b].map((login) => usableResult(login, year, scope)))).filter(
      (storedAt): storedAt is number => storedAt !== null,
    )
    return found.length === 0 ? null : { storedAt: Math.min(...found), count: found.length }
  } catch {
    return null
  }
}

export async function findSavedRepo(owner: string, repo: string, year: number): Promise<SavedCopy | null> {
  try {
    const { loadSavedReport } = await import('../repo/session.ts')
    const saved = await loadSavedReport(owner, repo, year)
    return saved ? { storedAt: saved.storedAt } : null
  } catch {
    return null
  }
}
