/**
 * Real data pipeline: collect from GitHub, then compute stats. Both modules are loaded lazily so the landing
 * page stays small.
 */
import { AbortedError } from '../data/errors.ts'
import { getBoostToken } from '../boost/tokenStore.ts'
import { resolveTokenViewer } from '../boost/viewer.ts'
import type { Runner } from './wrappedStore.ts'

/** Makes sure an error can never carry the token into a message the UI might render or a log might capture. */
function scrub(error: unknown, token: string): void {
  if (!(error instanceof Error)) return
  if (error.message.includes(token)) error.message = error.message.split(token).join('[token]')
  if (error.stack?.includes(token)) error.stack = error.stack.split(token).join('[token]')
}

export const runPipeline: Runner = async ({ username, year, signal, settle, onProgress, onFresh, onCutShort, boost, includePrivate, fast, forPublicShare, refresh, preferSaved }) => {
  // Read the token only here, just in time; a public run never sees it.
  const token = boost ? getBoostToken() : null
  // The visitor forgot the token between subscribing and starting: nothing to run, and nothing to show.
  if (boost && !token) throw new AbortedError()
  const [{ collectAll }, { computeStats }, viewer] = await Promise.all([
    import('../data/collect.ts'),
    import('../stats/compute/index.ts'),
    // Saved Boost results belong to the token's owner; without a known owner they are neither read nor saved.
    token ? resolveTokenViewer() : Promise.resolve(null),
  ])
  try {
    let fresh = false
    const data = await collectAll({
      username,
      year,
      signal,
      onProgress,
      ...(settle ? { settle } : {}),
      fast,
      ...(refresh ? { refresh: true } : {}),
      ...(preferSaved ? { preferSaved: true } : {}),
      ...(forPublicShare ? { forPublicShare: true } : {}),
      onFresh: () => {
        fresh = true
      },
      ...(onCutShort ? { onCutShort } : {}),
      ...(token ? { token, includePrivate: includePrivate === true, viewer } : {}),
    })
    const stats = computeStats(data)
    if (fresh && !signal.aborted) onFresh?.()
    return stats
  } catch (error) {
    if (token) scrub(error, token)
    throw error
  }
}
