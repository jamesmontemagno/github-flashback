import { test } from 'node:test'
import assert from 'node:assert/strict'
import { exchangeCode, readConfig, revokeToken, type BrokerRequest, type Fetch } from './broker.js'

const ORIGIN = 'https://jamesmontemagno.github.io'
const REDIRECT = 'https://jamesmontemagno.github.io/wrapped/'
const config = readConfig({
  GITHUB_CLIENT_ID: 'Iv23liClient',
  GITHUB_CLIENT_SECRET: 'shh-secret',
  ALLOWED_ORIGINS: `${ORIGIN}, http://localhost:5173`,
  ALLOWED_REDIRECT_URIS: REDIRECT,
})
const VERIFIER = 'a'.repeat(43)

const post = (payload: unknown, overrides: Partial<BrokerRequest> = {}): BrokerRequest => ({
  method: 'POST',
  origin: ORIGIN,
  contentType: 'application/json',
  body: JSON.stringify(payload),
  ...overrides,
})

function fakeFetch(status: number, payload: unknown) {
  const calls: { url: string; init: RequestInit }[] = []
  const fetcher: Fetch = async (url, init) => {
    calls.push({ url, init })
    return new Response(payload === undefined ? null : JSON.stringify(payload), { status })
  }
  return { fetcher, calls }
}

const neverFetch: Fetch = async () => {
  throw new Error('should not reach GitHub')
}

test('readConfig rejects missing settings and unresolved Key Vault references', () => {
  assert.equal(readConfig({}), null)
  assert.equal(
    readConfig({
      GITHUB_CLIENT_ID: 'id',
      GITHUB_CLIENT_SECRET: '@Microsoft.KeyVault(SecretUri=https://kv/secrets/x)',
      ALLOWED_ORIGINS: ORIGIN,
      ALLOWED_REDIRECT_URIS: REDIRECT,
    }),
    null,
  )
  assert.deepEqual([...config!.allowedOrigins], [ORIGIN, 'http://localhost:5173'])
})

test('unconfigured broker answers 503', async () => {
  const response = await exchangeCode(post({}), null, neverFetch)
  assert.equal(response.status, 503)
})

test('unknown origins get 403 before any GitHub call', async () => {
  const response = await exchangeCode(post({}, { origin: 'https://evil.example' }), config, neverFetch)
  assert.equal(response.status, 403)
  assert.equal(response.headers['Access-Control-Allow-Origin'], undefined)
})

test('preflight from an allowed origin answers 204, leaving CORS headers to the platform', async () => {
  const response = await exchangeCode(post({}, { method: 'OPTIONS', body: '' }), config, neverFetch)
  assert.equal(response.status, 204)
  assert.equal(response.headers['Access-Control-Allow-Origin'], undefined)
  assert.equal(response.headers.Vary, 'Origin')
})

test('rejects bad content type, oversized and malformed bodies', async () => {
  assert.equal((await exchangeCode(post({}, { contentType: 'text/plain' }), config, neverFetch)).status, 415)
  assert.equal((await exchangeCode(post({}, { body: 'x'.repeat(5000) }), config, neverFetch)).status, 413)
  assert.equal((await exchangeCode(post({}, { body: '{nope' }), config, neverFetch)).status, 400)
  assert.equal((await exchangeCode(post({}, { body: '[]' }), config, neverFetch)).status, 400)
})

test('requires a valid code, PKCE verifier and allow-listed redirect', async () => {
  const base = { code: 'abc123def456', code_verifier: VERIFIER, redirect_uri: REDIRECT }
  const check = async (payload: object, error: string) => {
    const response = await exchangeCode(post(payload), config, neverFetch)
    assert.equal(response.status, 400)
    assert.equal(JSON.parse(response.body!).error, error)
  }
  await check({ ...base, code: 'bad code!' }, 'invalid_code')
  await check({ ...base, code_verifier: undefined }, 'invalid_code_verifier')
  await check({ ...base, code_verifier: 'short' }, 'invalid_code_verifier')
  await check({ ...base, redirect_uri: 'https://evil.example/' }, 'redirect_uri_not_allowed')
})

test('exchanges the code and returns only the access token fields', async () => {
  const { fetcher, calls } = fakeFetch(200, {
    access_token: 'ghu_token',
    token_type: 'bearer',
    expires_in: 28800,
    refresh_token: 'ghr_refresh',
    refresh_token_expires_in: 15897600,
    scope: '',
  })
  const response = await exchangeCode(
    post({ code: 'abc123def456', code_verifier: VERIFIER, redirect_uri: REDIRECT }),
    config,
    fetcher,
  )
  assert.equal(response.status, 200)
  assert.equal(response.headers['Cache-Control'], 'no-store')
  assert.deepEqual(JSON.parse(response.body!), { access_token: 'ghu_token', token_type: 'bearer', expires_in: 28800 })
  const sent = new URLSearchParams(String(calls[0].init.body))
  assert.equal(calls[0].url, 'https://github.com/login/oauth/access_token')
  assert.equal(sent.get('client_secret'), 'shh-secret')
  assert.equal(sent.get('code_verifier'), VERIFIER)
  assert.equal(sent.get('redirect_uri'), REDIRECT)
})

test('passes GitHub exchange error codes through without descriptions', async () => {
  const { fetcher } = fakeFetch(200, { error: 'bad_verification_code', error_description: 'The code is wrong <b>' })
  const response = await exchangeCode(
    post({ code: 'abc123def456', code_verifier: VERIFIER, redirect_uri: REDIRECT }),
    config,
    fetcher,
  )
  assert.equal(response.status, 400)
  assert.deepEqual(JSON.parse(response.body!), { error: 'bad_verification_code' })
})

test('reports GitHub outages as 502', async () => {
  const response = await exchangeCode(
    post({ code: 'abc123def456', code_verifier: VERIFIER, redirect_uri: REDIRECT }),
    config,
    async () => {
      throw new Error('network down')
    },
  )
  assert.equal(response.status, 502)
})

test('revoke calls GitHub with app basic auth and treats 404 as done', async () => {
  const { fetcher, calls } = fakeFetch(404, undefined)
  const response = await revokeToken(post({ access_token: 'ghu_abcdefghijklmnopqrstuvwxyz' }), config, fetcher)
  assert.equal(response.status, 204)
  assert.equal(calls[0].url, 'https://api.github.com/applications/Iv23liClient/token')
  assert.equal(calls[0].init.method, 'DELETE')
  const auth = (calls[0].init.headers as Record<string, string>).Authorization
  assert.equal(auth, `Basic ${Buffer.from('Iv23liClient:shh-secret').toString('base64')}`)
})

test('revoke rejects malformed tokens before calling GitHub', async () => {
  const response = await revokeToken(post({ access_token: 'not a token' }), config, neverFetch)
  assert.equal(response.status, 400)
})
