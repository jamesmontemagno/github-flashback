/**
 * Language mix. Each repo contributes its primary language, weighted by the user's sampled activity in that
 * repo. Repos the user worked on but we know nothing about (other people's repos) carry no language, so when
 * no active repo has a language we fall back to counting the user's own repos (preferring ones pushed in the year).
 */
import type { CollectedData } from '../../data/types.ts'
import { languageColor } from '../../brand/languageColors.ts'
import type { LanguageShare } from '../types.ts'
import type { RepoActivity } from './repos.ts'
import { repoLookup } from './repos.ts'
import { isOwnRepo } from './shared.ts'

export const MAX_LANGUAGES = 6
export const OTHER_LANGUAGE = 'Other'

interface Bucket {
  name: string
  weight: number
  repoCount: number
}

function addTo(buckets: Map<string, Bucket>, name: string, weight: number): void {
  const bucket = buckets.get(name)
  if (bucket) {
    bucket.weight += weight
    bucket.repoCount += 1
  } else {
    buckets.set(name, { name, weight, repoCount: 1 })
  }
}

function weightedByActivity(data: CollectedData, activity: ReadonlyMap<string, RepoActivity>): Map<string, Bucket> {
  const known = repoLookup(data.repos)
  const buckets = new Map<string, Bucket>()
  for (const [key, entry] of activity) {
    const language = known.get(key)?.language
    if (language) addTo(buckets, language, entry.activity)
  }
  return buckets
}

function weightedByRepoCount(data: CollectedData): Map<string, Bucket> {
  const own = data.repos.filter((r) => r.language && !r.fork && isOwnRepo(r.fullName, data.username))
  const pushedThisYear = own.filter((r) => r.pushedAt?.startsWith(String(data.year)))
  const buckets = new Map<string, Bucket>()
  for (const repo of pushedThisYear.length > 0 ? pushedThisYear : own) addTo(buckets, repo.language as string, 1)
  return buckets
}

export function computeLanguages(data: CollectedData, activity: ReadonlyMap<string, RepoActivity>): LanguageShare[] {
  let buckets = weightedByActivity(data, activity)
  if (buckets.size === 0) buckets = weightedByRepoCount(data)

  const ranked = [...buckets.values()].sort((a, b) => b.weight - a.weight || a.name.localeCompare(b.name, 'en'))
  const total = ranked.reduce((sum, b) => sum + b.weight, 0)
  if (total <= 0) return []

  const rest = ranked.slice(MAX_LANGUAGES)
  // A lone leftover language is shown by name rather than hidden in "Other".
  const named = rest.length === 1 ? ranked : ranked.slice(0, MAX_LANGUAGES)
  const shares: LanguageShare[] = named.map((b) => ({
    name: b.name,
    share: b.weight / total,
    color: languageColor(b.name),
    repoCount: b.repoCount,
  }))
  if (rest.length > 1) {
    shares.push({
      name: OTHER_LANGUAGE,
      share: rest.reduce((sum, b) => sum + b.weight, 0) / total,
      color: languageColor(null),
      repoCount: rest.reduce((sum, b) => sum + b.repoCount, 0),
    })
  }
  return shares
}
