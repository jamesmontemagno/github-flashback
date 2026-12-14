/** Top repositories by collected activity (commits + PRs + issues). */
import type { CollectedData, RawRepo } from '../../data/types.ts'
import type { TopRepo } from '../types.ts'
import type { RepoActivity } from '../../data/repoActivity.ts'
import { isOwnRepo } from './shared.ts'

export const MAX_TOP_REPOS = 8

export function repoLookup(repos: readonly RawRepo[]): Map<string, RawRepo> {
  return new Map(repos.map((r) => [r.fullName.toLowerCase(), r]))
}

export function computeTopRepos(data: CollectedData, activity: ReadonlyMap<string, RepoActivity>): TopRepo[] {
  const known = repoLookup(data.repos)
  return [...activity.entries()]
    .map(([key, entry]): TopRepo => {
      const raw = known.get(key)
      const fullName = raw?.fullName ?? entry.fullName
      return {
        fullName,
        url: raw?.url ?? `https://github.com/${fullName}`,
        activity: entry.activity,
        activityComplete: data.activityComplete === true &&
          data.samples.commits.length + data.samples.pullRequests.length + data.samples.issues.length > 0,
        isOwn: isOwnRepo(fullName, data.username),
        language: raw?.language ?? null,
        stars: raw?.stars ?? 0,
      }
    })
    .sort((a, b) => b.activity - a.activity || a.fullName.localeCompare(b.fullName, 'en'))
    .slice(0, MAX_TOP_REPOS)
}
