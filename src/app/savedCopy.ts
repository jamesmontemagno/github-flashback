/**
 * Is there a copy saved in this browser that a report would show instead of asking GitHub? The landing forms use
 * this to offer "Load last Flashback" under the main button, which then fetches from GitHub again. Only copies
 * `data/freshness.ts` calls usable count: older
 * ones are fetched again anyway. Each lookup uses the same saved-result scope as the run it stands in for, so a
 * private-inclusive copy never answers for a public-only run (or the other way round). The data modules load lazily
 * and every lookup resolves to `null` on any failure. A copy with a Fast estimate only answers a Fast request, and a
 * quick comparison copy only ever answers a comparison.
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

/** The newest usable copy across `scopes`, skipping Fast estimates unless `fast` accepts them. */
async function usableResult(login: string, year: number, scopes: readonly ResultScope[], fast: boolean): Promise<number | null> {
  const [{ getSharedCache }, { assessFreshness, isRetained }, { hasFastEstimate }] = await Promise.all([
    import('../data/cache.ts'),
    import('../data/freshness.ts'),
    import('../data/commitEstimate.ts'),
  ])
  const now = new Date()
  const stored = await Promise.all(scopes.map((scope) => getSharedCache().results.get(login, year, scope)))
  const usable = stored.filter(
    (entry) =>
      !!entry &&
      isRetained(entry.storedAt, now) &&
      (fast || !hasFastEstimate(entry.data)) &&
      assessFreshness({ year, through: entry.data.through, storedAt: entry.storedAt }, now).usable,
  )
  return usable.length === 0 ? null : Math.max(...usable.map((entry) => entry!.storedAt))
}

/**
 * `includePrivate`: the run will include private contributions (signed in, own account, opted in).
 * `fast`: the run projects commit counts, so a saved Fast estimate is as good as an exact count.
 */
export async function findSavedProfile(username: string, year: number, includePrivate: boolean, fast = false): Promise<SavedCopy | null> {
  try {
    const scope = await profileScope(includePrivate)
    if (!scope) return null
    const storedAt = await usableResult(username, year, [scope], fast)
    return storedAt === null ? null : { storedAt }
  } catch {
    return null
  }
}

/**
 * Compare runs are always strictly public numbers (saved per token owner while signed in). They accept either a full
 * profile copy or a quick comparison copy, and their commit counts are estimates anyway.
 */
export async function findSavedComparison(a: string, b: string, year: number): Promise<SavedCopy | null> {
  try {
    const scope = await profileScope(false)
    if (!scope) return null
    const found = (await Promise.all([a, b].map((login) => usableResult(login, year, [scope, { ...scope, quick: true }], true)))).filter(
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
