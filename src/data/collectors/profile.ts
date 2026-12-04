import type { GitHubClient } from '../client.ts'
import { HttpError, UnsupportedAccountError, UserNotFoundError } from '../errors.ts'
import { expectArray, expectRecord, num, str, strOr } from '../json.ts'
import type { RawProfile } from '../types.ts'

function parseProfile(json: unknown): { profile: RawProfile; accountType: string } {
  const user = expectRecord(json, 'user')
  const login = str(user.login)
  if (!login) throw new TypeError('user has no login')
  const id = num(user.id, Number.NaN)
  if (!Number.isSafeInteger(id) || id < 1) throw new TypeError('user has no valid numeric id')
  const accountType = strOr(user.type, 'User')
  const profile: RawProfile = {
    login,
    id,
    name: str(user.name),
    avatarUrl: strOr(user.avatar_url, ''),
    htmlUrl: strOr(user.html_url, `https://github.com/${login}`),
    bio: str(user.bio),
    company: str(user.company),
    location: str(user.location),
    createdAt: strOr(user.created_at, ''),
    followers: num(user.followers),
    following: num(user.following),
    publicRepos: num(user.public_repos),
    publicGists: num(user.public_gists),
    type: accountType === 'Organization' ? 'Organization' : 'User',
  }
  return { profile, accountType }
}

/** `GET /users/{u}`. 404 -> `UserNotFoundError`; organizations (and bots) -> `UnsupportedAccountError`. */
export async function fetchProfile(client: GitHubClient, username: string): Promise<RawProfile> {
  try {
    const { profile, accountType } = await client.get(`/users/${encodeURIComponent(username)}`, parseProfile)
    if (accountType !== 'User') throw new UnsupportedAccountError(profile.login, accountType)
    return profile
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) throw new UserNotFoundError(username)
    throw error
  }
}

/** `GET /users/{u}/orgs`: public memberships only. */
export function fetchOrgs(client: GitHubClient, login: string): Promise<{ login: string; avatarUrl: string }[]> {
  return client.get(`/users/${encodeURIComponent(login)}/orgs?per_page=100`, (json) =>
    expectArray(json, 'orgs').flatMap((entry) => {
      const org = expectRecord(entry, 'org')
      const orgLogin = str(org.login)
      return orgLogin ? [{ login: orgLogin, avatarUrl: strOr(org.avatar_url, '') }] : []
    }),
  )
}
