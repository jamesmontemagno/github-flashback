/**
 * "Sign in with GitHub" for a static site: the authorization-code flow with PKCE, where the one step that needs the
 * GitHub App's client secret (code → token) is done by the tiny token broker. The resulting user token is held
 * in memory only, exactly like a pasted token: reloading the page means a quick bounce through GitHub again.
 *
 * Only the short-lived sign-in attempt (random state, PKCE verifier, route to return to) touches sessionStorage,
 * and it is removed as soon as GitHub sends the visitor back.
 */
import { useSyncExternalStore } from 'react'
import { clearBoostToken, getBoostToken, getTokenSource, setBoostToken } from '../boost/tokenStore.ts'
import { getAuthConfig, redirectUri } from './config.ts'
import { challengeFor, createVerifier, randomUrlSafe } from './pkce.ts'

const PENDING_KEY = 'wrapped.auth.pending'
/** A sign-in attempt older than this is ignored (GitHub's codes expire after ten minutes anyway). */
const PENDING_TTL_MS = 10 * 60 * 1000

interface PendingSignIn {
  state: string
  verifier: string
  returnHash: string
  createdAt: number
}

export type SignInStatus =
  | { kind: 'idle' }
  | { kind: 'redirecting' }
  | { kind: 'working' }
  | { kind: 'error'; message: string }

let status: SignInStatus = { kind: 'idle' }
const listeners = new Set<() => void>()

function setStatus(next: SignInStatus): void {
  status = next
  for (const listener of [...listeners]) listener()
}

export function getSignInStatus(): SignInStatus {
  return status
}

export function subscribeSignInStatus(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useSignInStatus(): SignInStatus {
  return useSyncExternalStore(subscribeSignInStatus, getSignInStatus, getSignInStatus)
}

/** Clears a shown error (e.g. when the visitor dismisses it). */
export function resetSignInStatus(): void {
  if (status.kind === 'error') setStatus({ kind: 'idle' })
}

function readPending(): PendingSignIn | null {
  try {
    const raw = sessionStorage.getItem(PENDING_KEY)
    sessionStorage.removeItem(PENDING_KEY)
    if (!raw) return null
    const value = JSON.parse(raw) as Partial<PendingSignIn>
    if (typeof value.state !== 'string' || typeof value.verifier !== 'string' || typeof value.createdAt !== 'number') {
      return null
    }
    return {
      state: value.state,
      verifier: value.verifier,
      returnHash: typeof value.returnHash === 'string' && value.returnHash.startsWith('#') ? value.returnHash : '',
      createdAt: value.createdAt,
    }
  } catch {
    return null
  }
}

/** Only in-app routes are restored after sign-in. */
const safeReturnHash = (hash: string): string => (/^#\/[^\s]*$/.test(hash) ? hash : '')

interface BeginDeps {
  assign?: (url: string) => void
  now?: () => number
}

/** Sends the visitor to GitHub to approve the app, remembering where to bring them back to. */
export async function beginSignIn(returnHash: string = window.location.hash, deps: BeginDeps = {}): Promise<void> {
  const config = getAuthConfig()
  if (!config) return
  setStatus({ kind: 'redirecting' })
  try {
    const verifier = createVerifier()
    const pending: PendingSignIn = {
      state: randomUrlSafe(16),
      verifier,
      returnHash: safeReturnHash(returnHash),
      createdAt: (deps.now ?? Date.now)(),
    }
    sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending))
    const url = new URL('https://github.com/login/oauth/authorize')
    url.searchParams.set('client_id', config.clientId)
    url.searchParams.set('redirect_uri', redirectUri())
    url.searchParams.set('state', pending.state)
    url.searchParams.set('code_challenge', await challengeFor(verifier))
    url.searchParams.set('code_challenge_method', 'S256')
    url.searchParams.set('allow_signup', 'true')
    ;(deps.assign ?? ((target) => window.location.assign(target)))(url.toString())
  } catch {
    setStatus({ kind: 'error', message: 'Your browser blocked the sign-in. Allow site storage and try again.' })
  }
}

interface CompleteDeps {
  fetch?: typeof fetch
  now?: () => number
  replaceUrl?: (url: string) => void
}

const SIGN_IN_FAILED = 'GitHub sign-in did not finish. Please try again.'

/**
 * Call once at startup, before the router reads the URL. When GitHub has just sent the visitor back
 * (`?code=…&state=…`), this removes those parameters from the address bar straight away, restores the route they
 * started from, and finishes the sign-in in the background. Returns `null` when the URL is not a sign-in callback.
 */
export function completeSignInFromUrl(deps: CompleteDeps = {}): Promise<void> | null {
  const params = new URLSearchParams(window.location.search)
  const code = params.get('code')
  const state = params.get('state')
  const error = params.get('error')
  if (!state || (!code && !error)) return null

  const pending = readPending()
  const cleanUrl = `${window.location.pathname}${pending?.returnHash || window.location.hash}`
  ;(deps.replaceUrl ?? ((url) => window.history.replaceState(window.history.state, '', url)))(cleanUrl)

  const config = getAuthConfig()
  const now = (deps.now ?? Date.now)()
  if (!config || !pending || pending.state !== state || now - pending.createdAt > PENDING_TTL_MS) {
    setStatus({ kind: 'error', message: SIGN_IN_FAILED })
    return Promise.resolve()
  }
  if (error || !code) {
    setStatus({
      kind: 'error',
      message: error === 'access_denied' ? 'Sign-in was cancelled on GitHub.' : SIGN_IN_FAILED,
    })
    return Promise.resolve()
  }

  setStatus({ kind: 'working' })
  const fetcher = deps.fetch ?? fetch
  return (async () => {
    try {
      const exchange = await fetcher(`${config.brokerUrl}/api/github/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, code_verifier: pending.verifier, redirect_uri: redirectUri() }),
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      })
      const result = (await exchange.json().catch(() => ({}))) as { access_token?: unknown }
      const token = typeof result.access_token === 'string' ? result.access_token : ''
      if (!exchange.ok || !token) throw new Error('exchange failed')

      const user = await fetcher('https://api.github.com/user', {
        headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}` },
        credentials: 'omit',
      })
      const profile = (await user.json().catch(() => ({}))) as { login?: unknown }
      if (!user.ok || typeof profile.login !== 'string') throw new Error('profile failed')

      setBoostToken(token, { login: profile.login, source: 'github', includePrivate: false })
      setStatus({ kind: 'idle' })
    } catch {
      setStatus({ kind: 'error', message: SIGN_IN_FAILED })
    }
  })()
}

/** Forgets the session in this tab and asks GitHub to revoke the token, without waiting for the answer. */
export function signOut(deps: { fetch?: typeof fetch } = {}): void {
  const token = getBoostToken()
  const fromGitHub = getTokenSource() === 'github'
  clearBoostToken()
  setStatus({ kind: 'idle' })
  const config = getAuthConfig()
  if (!token || !fromGitHub || !config) return
  void (deps.fetch ?? fetch)(`${config.brokerUrl}/api/github/revoke`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ access_token: token }),
    credentials: 'omit',
    keepalive: true,
  }).catch(() => undefined)
}
