import { hashSeed, mulberry32 } from '../util/rng.ts'
import { byContributorCommits, COPILOT_NAME } from './compute.ts'
import { isKnown } from './copy.ts'
import type { Contributor, RepoStat, RepoStats } from './types.ts'

export interface ContributorCredit extends Contributor { rank?: number }

export const creditName = (person: Contributor): string => (person.kind === 'copilot' ? COPILOT_NAME : `@${person.login}`)

export const SHUFFLED_CREDITS_NOTE =
  'Individual counts may be incomplete, so we shuffle the credits. More active contributors are more likely to appear early.'

const byCreditName = (a: Contributor, b: Contributor): number =>
  creditName(a).replace(/^@/, '').localeCompare(creditName(b).replace(/^@/, ''), 'en', { sensitivity: 'base' })

const complete = (stat: RepoStat<unknown>) => stat.provenance === 'exact' && !stat.atLeast

/** A precise repository total alone doesn't make sampled author counts comparable. */
export function contributorCredits(stats: RepoStats, format: 'credits' | 'crew' = 'credits'): ContributorCredit[] {
  const { people, totals, copilot } = stats
  if (people.scope !== 'year' || !isKnown(people.contributors)) return []
  const list = people.contributors.value
  if (people.truncated || !complete(people.contributors) || !complete(totals.commits)
    || (!complete(copilot.commits) && list.some((p) => p.kind === 'copilot'))) {
    const random = mulberry32(hashSeed(`credits:${stats.repo.fullName.toLowerCase()}:${stats.year}:${stats.generatedAt}`))
    // One exponential draw per person gives a weighted shuffle without replacement. Square roots
    // soften the advantage of large counts, especially when full histories and samples mix.
    return list
      .map((person) => ({ person, order: -Math.log1p(-random()) / Math.sqrt(Math.max(1, person.commits)) }))
      .sort((a, b) => a.order - b.order)
      .map(({ person }) => person)
  }
  if (format === 'crew') return [...list].sort(byCreditName)
  const ordered = [...list].sort(byContributorCommits)
  let rank = 0
  return ordered.map((p, i) => {
    if (i === 0 || p.commits !== ordered[i - 1]!.commits) rank = i + 1
    return { ...p, rank }
  })
}
