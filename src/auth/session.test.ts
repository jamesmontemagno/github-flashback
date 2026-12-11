import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearBoostToken, getBoostToken, getIncludePrivate, getTokenLogin, getTokenSource } from '../boost/tokenStore.ts'
import { setAuthConfigForTests } from './config.ts'
import { challengeFor } from './pkce.ts'
import { beginSignIn, completeSignInFromUrl, getSignInStatus, signOut } from './session.ts'

const config = { clientId: 'Iv23liTEST', brokerUrl: 'https://broker.example' }
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

/** Runs beginSignIn and returns the GitHub authorize URL it would have navigated to. */
async function begin(returnHash = '#/compare?year=2025', now = 1_000): Promise<URL> {
  let target = ''
  await beginSignIn(returnHash, { assign: (url) => (target = url), now: () => now })
  return new URL(target)
}

function arriveWith(query: string) {
  window.history.replaceState(null, '', `${import.meta.env.BASE_URL}${query}`)
}

describe('sign-in session', () => {
  beforeEach(() => {
    setAuthConfigForTests(config)
    sessionStorage.clear()
    clearBoostToken()
  })
  afterEach(() => {
    setAuthConfigForTests(null)
    clearBoostToken()
    window.history.replaceState(null, '', '/')
  })

  it('PKCE challenge matches the RFC 7636 example', async () => {
    expect(await challengeFor('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    )
  })

  it('sends the visitor to GitHub with PKCE and remembers where they were', async () => {
    const url = await begin()
    expect(url.origin + url.pathname).toBe('https://github.com/login/oauth/authorize')
    expect(url.searchParams.get('client_id')).toBe(config.clientId)
    expect(url.searchParams.get('redirect_uri')).toBe(new URL(import.meta.env.BASE_URL, window.location.origin).href)
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    const pending = JSON.parse(sessionStorage.getItem('wrapped.auth.pending') ?? '{}')
    expect(url.searchParams.get('state')).toBe(pending.state)
    expect(url.searchParams.get('code_challenge')).toBe(await challengeFor(pending.verifier))
    expect(pending.returnHash).toBe('#/compare?year=2025')
  })

  it('does not remember non-route hashes', async () => {
    await begin('#javascript:alert(1)')
    expect(JSON.parse(sessionStorage.getItem('wrapped.auth.pending') ?? '{}').returnHash).toBe('')
  })

  it('returns null when the page is not a sign-in callback', () => {
    arriveWith('?year=2025')
    expect(completeSignInFromUrl()).toBeNull()
  })

  it('exchanges the code, looks up the login, and restores the route', async () => {
    const url = await begin('#/compare?year=2025')
    arriveWith(`?code=abc&state=${url.searchParams.get('state')}`)
    const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === 'https://broker.example/api/github/token') {
        const body = JSON.parse(String(init?.body))
        expect(body.code).toBe('abc')
        expect(body.code_verifier).toHaveLength(43)
        return json(200, { access_token: 'ghu_token' })
      }
      expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer ghu_token')
      return json(200, { login: 'Octocat' })
    })
    await completeSignInFromUrl({ fetch: fetch as typeof globalThis.fetch, now: () => 2_000 })
    expect(window.location.search).toBe('')
    expect(window.location.hash).toBe('#/compare?year=2025')
    expect(getBoostToken()).toBe('ghu_token')
    expect(getTokenLogin()).toBe('Octocat')
    expect(getTokenSource()).toBe('github')
    expect(getIncludePrivate()).toBe(false)
    expect(getSignInStatus()).toEqual({ kind: 'idle' })
    expect(sessionStorage.getItem('wrapped.auth.pending')).toBeNull()
  })

  it('rejects a mismatched state without calling the broker', async () => {
    await begin()
    arriveWith('?code=abc&state=forged')
    const fetch = vi.fn()
    await completeSignInFromUrl({ fetch, now: () => 2_000 })
    expect(fetch).not.toHaveBeenCalled()
    expect(getBoostToken()).toBeNull()
    expect(getSignInStatus().kind).toBe('error')
    expect(window.location.search).toBe('')
  })

  it('rejects a stale attempt', async () => {
    const url = await begin('#/', 0)
    arriveWith(`?code=abc&state=${url.searchParams.get('state')}`)
    const fetch = vi.fn()
    await completeSignInFromUrl({ fetch, now: () => 11 * 60 * 1000 })
    expect(fetch).not.toHaveBeenCalled()
    expect(getSignInStatus().kind).toBe('error')
  })

  it('explains a cancelled sign-in', async () => {
    const url = await begin()
    arriveWith(`?error=access_denied&state=${url.searchParams.get('state')}`)
    await completeSignInFromUrl({ now: () => 2_000 })
    expect(getSignInStatus()).toEqual({ kind: 'error', message: 'Sign-in was cancelled on GitHub.' })
  })

  it('keeps no token when the broker refuses', async () => {
    const url = await begin()
    arriveWith(`?code=abc&state=${url.searchParams.get('state')}`)
    const fetch = vi.fn(async () => json(400, { error: 'bad_verification_code' }))
    await completeSignInFromUrl({ fetch: fetch as typeof globalThis.fetch, now: () => 2_000 })
    expect(getBoostToken()).toBeNull()
    expect(getSignInStatus().kind).toBe('error')
  })

  it('signing out forgets the token and asks the broker to revoke it', async () => {
    const url = await begin()
    arriveWith(`?code=abc&state=${url.searchParams.get('state')}`)
    const ok = vi.fn(async (input: RequestInfo | URL) =>
      String(input).endsWith('/token') ? json(200, { access_token: 'ghu_token' }) : json(200, { login: 'octocat' }),
    )
    await completeSignInFromUrl({ fetch: ok as typeof globalThis.fetch, now: () => 2_000 })
    const revoke = vi.fn(async () => new Response(null, { status: 204 }))
    signOut({ fetch: revoke as typeof globalThis.fetch })
    expect(getBoostToken()).toBeNull()
    expect(getTokenLogin()).toBeNull()
    expect(revoke).toHaveBeenCalledWith('https://broker.example/api/github/revoke', expect.objectContaining({ method: 'POST' }))
  })
})
