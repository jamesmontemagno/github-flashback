/**
 * Who owns the held token? Saved Boost results are keyed by this login, so they are only ever shown again to the
 * same GitHub account. "Sign in with GitHub" already knows it; a pasted token is asked once (`GET /user`, on the
 * token's own budget) and the answer is kept in memory for that token only. Nothing here is persisted.
 */
import { getBoostToken, getBoostTokenVersion, getTokenLogin } from './tokenStore.ts'

let memo: { version: number; login: Promise<string | null> } | null = null

async function fetchViewer(token: string, fetchImpl: typeof fetch): Promise<string | null> {
  try {
    const response = await fetchImpl('https://api.github.com/user', {
      headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', Authorization: `Bearer ${token}` },
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
    if (!response.ok) return null
    const body = (await response.json()) as { login?: unknown }
    return typeof body.login === 'string' && body.login ? body.login : null
  } catch {
    return null
  }
}

/** The held token's login, or `null` without a token or when GitHub would not say. Never rejects. */
export function resolveTokenViewer(deps: { fetch?: typeof fetch } = {}): Promise<string | null> {
  const token = getBoostToken()
  if (!token) return Promise.resolve(null)
  const known = getTokenLogin()
  if (known) return Promise.resolve(known)
  const version = getBoostTokenVersion()
  if (memo?.version !== version) {
    const login = fetchViewer(token, deps.fetch ?? ((input, init) => globalThis.fetch(input, init)))
    memo = { version, login }
    // A failed lookup is retried next time rather than remembered.
    void login.then((value) => {
      if (value === null && memo?.login === login) memo = null
    })
  }
  return memo.login
}

/** Test seam. */
export function resetTokenViewer(): void {
  memo = null
}
