/**
 * Token runs only: profile, owned public repositories, and starred dates in one GraphQL query (plus cursor pages for
 * long lists), instead of `GET /users/{u}`, `/repos`, and up to five `/starred` pages. Shapes match the REST collectors
 * in `profile.ts`, `repos.ts`, and `starred.ts`, which remain the fallback. Organizations stay on REST: only
 * `/users/{u}/orgs` is limited to public memberships.
 */
import type { GitHubClient } from '../client.ts'
import { utcDate } from '../dates.ts'
import { HttpError } from '../errors.ts'
import { bool, dig, isRecord, num, str, strOr } from '../json.ts'
import type { CollectedData, RawProfile, RawRepo } from '../types.ts'
import { attempt, type CollectContext } from './context.ts'
import type { ReposResult } from './repos.ts'
import { STAR_MAX_PAGES, STAR_PAGE_SIZE } from './starred.ts'

const REPO_PAGE_SIZE = 100
const REPO_MAX_PAGES = 2

const PAGE_INFO = 'pageInfo{ hasNextPage endCursor }'
const REPOS_FIELD = `repositories(first:${REPO_PAGE_SIZE},after:$repoAfter,privacy:PUBLIC,ownerAffiliations:[OWNER],orderBy:{field:PUSHED_AT,direction:DESC}){
  totalCount ${PAGE_INFO}
  nodes{ nameWithOwner url stargazerCount primaryLanguage{ name } createdAt pushedAt isFork isArchived }
}`
const STARS_FIELD = `starredRepositories(first:${STAR_PAGE_SIZE},after:$starAfter,orderBy:{field:STARRED_AT,direction:DESC}){
  ${PAGE_INFO}
  edges{ starredAt node{ isPrivate } }
}`

const ACCOUNT_QUERY = `query($login:String!,$repoAfter:String,$starAfter:String){
  user(login:$login){
    login databaseId name avatarUrl url bio company location createdAt
    followers{ totalCount } following{ totalCount } gists(privacy:PUBLIC){ totalCount }
    ${REPOS_FIELD}
    ${STARS_FIELD}
  }
}`
const REPOS_QUERY = `query($login:String!,$repoAfter:String){ user(login:$login){ ${REPOS_FIELD} } }`
const STARS_QUERY = `query($login:String!,$starAfter:String){ user(login:$login){ ${STARS_FIELD} } }`

interface Page<T> {
  items: T[]
  next: string | null
}

interface StarEdge {
  date: string
  isPrivate: boolean
}

export interface AccountBundle {
  profile: RawProfile
  repos: () => Promise<ReposResult>
  starsGiven: (ctx: CollectContext) => Promise<CollectedData['starsGiven']>
}

function readPage<T>(connection: unknown, key: 'nodes' | 'edges', parse: (item: unknown) => T | null): Page<T> {
  const list = dig(connection, key)
  if (!Array.isArray(list)) throw new TypeError(`Expected ${key} to be an array`)
  const next = dig(connection, 'pageInfo', 'hasNextPage') === true ? str(dig(connection, 'pageInfo', 'endCursor')) : null
  return { items: list.flatMap((item) => parse(item) ?? []), next }
}

function parseRepo(node: unknown): RawRepo | null {
  if (!isRecord(node)) return null
  const fullName = str(node.nameWithOwner)
  if (!fullName) return null
  return {
    fullName,
    url: strOr(node.url, `https://github.com/${fullName}`),
    stars: num(node.stargazerCount),
    language: str(dig(node, 'primaryLanguage', 'name')),
    createdAt: strOr(node.createdAt, ''),
    pushedAt: str(node.pushedAt),
    fork: bool(node.isFork),
    archived: bool(node.isArchived),
  }
}

function parseStar(edge: unknown): StarEdge | null {
  const starredAt = str(dig(edge, 'starredAt'))
  const date = starredAt ? utcDate(starredAt) : null
  return date ? { date, isPrivate: dig(edge, 'node', 'isPrivate') !== false } : null
}

function parseProfile(user: Record<string, unknown>): RawProfile {
  const login = str(user.login)
  if (!login) throw new TypeError('user has no login')
  const id = num(user.databaseId, Number.NaN)
  if (!Number.isSafeInteger(id) || id < 1) throw new TypeError('user has no valid numeric id')
  return {
    login,
    id,
    name: str(user.name),
    avatarUrl: strOr(user.avatarUrl, ''),
    htmlUrl: strOr(user.url, `https://github.com/${login}`),
    bio: str(user.bio),
    company: str(user.company),
    location: str(user.location),
    createdAt: strOr(user.createdAt, ''),
    followers: num(dig(user, 'followers', 'totalCount')),
    following: num(dig(user, 'following', 'totalCount')),
    publicRepos: num(dig(user, 'repositories', 'totalCount')),
    publicGists: num(dig(user, 'gists', 'totalCount')),
    type: 'User',
  }
}

/**
 * Fetches the bundle. Throws `HttpError(404)` when the login is not a user (unknown account or an organization):
 * callers fall back to `fetchProfile`, which turns that into the right user-facing error.
 */
export async function fetchAccountBundle(client: GitHubClient, login: string): Promise<AccountBundle> {
  const { data } = await client.graphql(ACCOUNT_QUERY, { login }, (raw) => raw, { step: 'profile' })
  const user = dig(data, 'user')
  if (!isRecord(user)) throw new HttpError(404, '/graphql', 'No such user.')
  const profile = parseProfile(user)
  const firstRepos = readPage(user.repositories, 'nodes', parseRepo)
  const firstStars = readPage(user.starredRepositories, 'edges', parseStar)

  const page = async <T>(query: string, cursorKey: string, field: string, key: 'nodes' | 'edges', after: string, parse: (item: unknown) => T | null, step: string) => {
    const result = await client.graphql(query, { login: profile.login, [cursorKey]: after }, (raw) => raw, { step })
    return readPage(dig(result.data, 'user', field), key, parse)
  }

  return {
    profile,
    repos: async () => {
      const repos = [...firstRepos.items]
      let next = firstRepos.next
      for (let pageNo = 2; next && pageNo <= REPO_MAX_PAGES; pageNo++) {
        const batch = await page(REPOS_QUERY, 'repoAfter', 'repositories', 'nodes', next, parseRepo, 'repos')
        repos.push(...batch.items)
        next = batch.next
      }
      return { repos, complete: next === null }
    },
    // Same paging rules as `fetchStarsGiven`; strictly public runs also drop stars on private repositories.
    starsGiven: async (ctx) => {
      const result = await attempt(ctx, 'the repositories you starred', async () => {
        let total = 0
        let reachedYear = false
        let current: Page<StarEdge> = firstStars
        for (let pageNo = 1; pageNo <= STAR_MAX_PAGES; pageNo++) {
          if (pageNo > 1) current = await page(STARS_QUERY, 'starAfter', 'starredRepositories', 'edges', current.next ?? '', parseStar, 'stars')
          for (const star of current.items) {
            if (star.date > ctx.span.to) continue
            reachedYear = true
            if (star.date >= ctx.span.from && !(ctx.publicOnly && star.isPrivate)) total++
          }
          const oldest = current.items.at(-1)?.date
          if (current.next === null || (oldest !== undefined && oldest < ctx.span.from)) {
            return { total, ok: true, incomplete: false }
          }
        }
        return { total, ok: reachedYear, incomplete: true }
      })
      return result ?? { total: 0, ok: false, incomplete: false }
    },
  }
}
