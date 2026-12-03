import type { GitHubClient } from '../client.ts'
import { expectArray, expectRecord, bool, num, str, strOr } from '../json.ts'
import type { RawRepo } from '../types.ts'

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
