import type { GitHubClient } from '../client.ts'
import { expectArray, expectRecord, bool, num, str, strOr } from '../json.ts'
import type { Counted, RawRepo } from '../types.ts'
import { attempt, failedCount, type CollectContext } from './context.ts'

const PAGE_SIZE = 100
const MAX_PAGES = 2

function parseRepos(json: unknown): RawRepo[] {
  return expectArray(json, 'repos').flatMap((entry) => {
    const repo = expectRecord(entry, 'repo')
    const fullName = str(repo.full_name)
    if (!fullName) return []
    return [
      {
        fullName,
        url: strOr(repo.html_url, `https://github.com/${fullName}`),
        stars: num(repo.stargazers_count),
        language: str(repo.language),
        createdAt: strOr(repo.created_at, ''),
        pushedAt: str(repo.pushed_at),
        fork: bool(repo.fork),
        archived: bool(repo.archived),
      },
    ]
  })
}

export interface ReposResult {
  repos: RawRepo[]
  /** false when the account has more repos than the pages we fetched. */
  complete: boolean
}

/** The user's own public repos, most recently pushed first, forks included (and flagged). Up to 200 repos. */
export async function fetchRepos(client: GitHubClient, login: string): Promise<ReposResult> {
  const base = `/users/${encodeURIComponent(login)}/repos?per_page=${PAGE_SIZE}&sort=pushed`
  const repos: RawRepo[] = []
  for (let page = 1; page <= MAX_PAGES; page++) {
    const batch = await client.get(`${base}&page=${page}`, parseRepos)
    repos.push(...batch)
    if (batch.length < PAGE_SIZE) return { repos, complete: true }
  }
  return { repos, complete: false }
}

function parseMemberPage(json: unknown) {
  const entries = expectArray(json, 'member repositories')
  const repos = entries.flatMap((entry) => {
    const repo = expectRecord(entry, 'member repository')
    if (repo.private === true || repo.visibility === 'private' || repo.visibility === 'internal') return []
    const name = str(repo.full_name)?.toLowerCase()
    const stars = num(repo.stargazers_count, -1)
    if ((repo.private !== false && repo.visibility !== 'public') || !name?.includes('/') || !Number.isSafeInteger(stars) || stars < 0) {
      throw new TypeError('Invalid public member repository')
    }
    return [{ name, stars }]
  })
  return { length: entries.length, repos }
}

/** Keep memberships separate: they must not change owned-repo, language, or new-repository stats. */
export async function fetchCollaboratorStars(ctx: CollectContext): Promise<Counted> {
  const base = `/users/${encodeURIComponent(ctx.login)}/repos?type=member&per_page=${PAGE_SIZE}&sort=full_name`
  const owner = `${ctx.login.toLowerCase()}/`
  const seen = new Set<string>()
  let total = 0
  for (let page = 1; page <= MAX_PAGES; page++) {
    const batch = await attempt(ctx, 'stars on repositories you collaborate on', () =>
      ctx.client.get(`${base}&page=${page}`, parseMemberPage, { step: 'repos' }),
    )
    if (!batch) return page === 1 ? failedCount() : { total, ok: true, incomplete: true }
    for (const { name, stars } of batch.repos) {
      if (name.startsWith(owner) || seen.has(name)) continue
      seen.add(name)
      total += stars
    }
    if (batch.length < PAGE_SIZE) return { total, ok: true, incomplete: false }
  }
  return { total, ok: true, incomplete: true }
}
