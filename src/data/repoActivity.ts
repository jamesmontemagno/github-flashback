import type { CollectedData } from './types.ts'

export interface RepoActivity {
  fullName: string
  activity: number
}

/** Shared weights for repository rankings, language lookups, and language shares. */
export function activityByRepo(samples: CollectedData['samples'], repoCommitCounts?: Record<string, number>): Map<string, RepoActivity> {
  const map = new Map<string, RepoActivity>()
  const bump = (fullName: string) => {
    const key = fullName.toLowerCase()
    const entry = map.get(key)
    if (entry) entry.activity++
    else map.set(key, { fullName, activity: 1 })
  }
  for (const commit of samples.commits) bump(commit.repo)
  // Contribution totals and commit search overlap, but GitHub's attribution rules differ. Never add them.
  for (const [fullName, count] of Object.entries(repoCommitCounts ?? {})) {
    const key = fullName.toLowerCase()
    if (count > (map.get(key)?.activity ?? 0)) map.set(key, { fullName, activity: count })
  }
  for (const pr of samples.pullRequests) bump(pr.repo)
  for (const issue of samples.issues) bump(issue.repo)
  if (!map.size) {
    for (const thread of samples.reviewedThreads) bump(thread.repo)
    for (const thread of samples.commentedThreads) bump(thread.repo)
  }
  return map
}
