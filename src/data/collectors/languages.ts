import type { CollectedData } from '../types.ts'
import type { CollectContext } from './context.ts'
import { isFatal, settleAll } from './context.ts'
import { dig, num, str } from '../json.ts'
import { parseRepoLanguageBytes, type RepoLanguageBytes } from '../languages.ts'

export const MAX_LANGUAGE_REPOS = 8

function activeRepos(samples: CollectedData['samples']): { key: string; fullName: string; activity: number }[] {
  const activity = new Map<string, { fullName: string; activity: number }>()
  const bump = (fullName: string) => {
    const key = fullName.toLowerCase()
    const entry = activity.get(key)
    if (entry) entry.activity += 1
    else activity.set(key, { fullName, activity: 1 })
  }
  for (const commit of samples.commits) bump(commit.repo)
  for (const pr of samples.pullRequests) bump(pr.repo)
  for (const issue of samples.issues) bump(issue.repo)
  if (activity.size === 0) {
    for (const thread of samples.reviewedThreads) bump(thread.repo)
    for (const thread of samples.commentedThreads) bump(thread.repo)
  }
  return [...activity.entries()]
    .map(([key, entry]) => ({ key, ...entry }))
    .sort((a, b) => b.activity - a.activity || a.fullName.localeCompare(b.fullName, 'en'))
    .slice(0, MAX_LANGUAGE_REPOS)
}

function languagePath(fullName: string): string | null {
  const parts = fullName.split('/')
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null
  return `/repos/${encodeURIComponent(parts[0])}/${encodeURIComponent(parts[1])}/languages`
}

/** One aliased GraphQL query for every candidate repo. Inaccessible repos come back null and are skipped. */
async function graphqlLanguages(
  ctx: CollectContext,
  candidates: { key: string; owner: string; name: string }[],
): Promise<Record<string, RepoLanguageBytes>> {
  const params = candidates.map((_, index) => `$o${index}:String!,$n${index}:String!`).join(',')
  const fields = candidates
    .map((_, index) => `r${index}: repository(owner:$o${index},name:$n${index}){ languages(first:100,orderBy:{field:SIZE,direction:DESC}){ edges{ size node{ name } } } }`)
    .join(' ')
  const variables: Record<string, unknown> = {}
  candidates.forEach(({ owner, name }, index) => {
    variables[`o${index}`] = owner
    variables[`n${index}`] = name
  })
  const { data } = await ctx.client.graphql(`query(${params}){ ${fields} }`, variables, (raw) => raw, { step: 'languages' })
  const result: Record<string, RepoLanguageBytes> = {}
  candidates.forEach(({ key }, index) => {
    const edges = dig(data, `r${index}`, 'languages', 'edges')
    if (!Array.isArray(edges)) return
    const languages: RepoLanguageBytes = {}
    for (const edge of edges) {
      const language = str(dig(edge, 'node', 'name'))
      if (language) languages[language] = num(dig(edge, 'size'))
    }
    result[key] = languages
  })
  return result
}

/** Fetch byte-level language breakdowns for the most active repos, with a hard cap on core API requests. */
export async function collectRepoLanguages(
  ctx: CollectContext,
  samples: CollectedData['samples'],
): Promise<Record<string, RepoLanguageBytes>> {
  const candidates = activeRepos(samples)
    .map((repo) => ({ ...repo, path: languagePath(repo.fullName) }))
    .filter((repo): repo is typeof repo & { path: string } => repo.path !== null)
  if (ctx.searchBatch && candidates.length > 0) {
    try {
      return await graphqlLanguages(
        ctx,
        candidates.map(({ key, fullName }) => {
          const [owner, name] = fullName.split('/')
          return { key, owner, name }
        }),
      )
    } catch (error) {
      if (isFatal(error)) throw error
    }
  }
  const { values } = await settleAll(
    ctx,
    'language breakdowns for your most active repositories',
    candidates.map(async ({ key, path }) => ({
      key,
      languages: await ctx.client.get(path, parseRepoLanguageBytes, { step: 'languages' }),
    })),
  )
  return Object.fromEntries(values.map(({ key, languages }) => [key, languages]))
}
