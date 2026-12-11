/**
 * Token broker for "Sign in with GitHub" on the static GitHub Flashback site (an independent, unofficial project).
 *
 * GitHub's code-for-token exchange needs the app's client secret and is not callable from a browser, so this
 * function performs that one exchange (and an optional revoke) on the site's behalf. It is deliberately stateless:
 * it never stores, logs, or echoes tokens, it only answers allow-listed browser origins, and it only forwards
 * allow-listed redirect URIs with a PKCE verifier.
 */

export interface BrokerConfig {
  clientId: string
  clientSecret: string
  allowedOrigins: ReadonlySet<string>
  allowedRedirectUris: ReadonlySet<string>
}

export interface BrokerRequest {
  method: string
  origin: string | null
  contentType: string | null
  body: string
}

export interface BrokerResponse {
  status: number
  headers: Record<string, string>
  body?: string
}

export type Fetch = (input: string, init: RequestInit) => Promise<Response>

const GITHUB_TOKEN_URL = 'https://github.com/login/oauth/access_token'
const GITHUB_API = 'https://api.github.com'
const MAX_BODY_BYTES = 4096
const UPSTREAM_TIMEOUT_MS = 10_000
const USER_AGENT = 'github-wrapped-auth-broker'

const CODE_PATTERN = /^[A-Za-z0-9_-]{8,128}$/
// RFC 7636: 43-128 characters from the unreserved set.
const VERIFIER_PATTERN = /^[A-Za-z0-9._~-]{43,128}$/
const TOKEN_PATTERN = /^[A-Za-z0-9_]{20,255}$/

const splitList = (value: string | undefined): Set<string> =>
  new Set(
    (value ?? '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  )

/** Reads the broker settings, or `null` when any required one is missing (the functions then answer 503). */
export function readConfig(env: Record<string, string | undefined>): BrokerConfig | null {
  const clientId = env.GITHUB_CLIENT_ID?.trim() ?? ''
  const clientSecret = env.GITHUB_CLIENT_SECRET?.trim() ?? ''
  const allowedOrigins = splitList(env.ALLOWED_ORIGINS)
  const allowedRedirectUris = splitList(env.ALLOWED_REDIRECT_URIS)
  // An unresolved Key Vault reference arrives as the literal reference text: treat it as missing.
  if (!clientId || !clientSecret || clientSecret.startsWith('@Microsoft.KeyVault(')) return null
  if (allowedOrigins.size === 0 || allowedRedirectUris.size === 0) return null
  return { clientId, clientSecret, allowedOrigins, allowedRedirectUris }
}

const baseHeaders = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin' }

/**
 * CORS response headers come from the Functions platform (site CORS, or `Host.CORS` locally), set to the same list
 * as ALLOWED_ORIGINS: the host answers preflights itself before this code runs, and adding them here as well would
 * duplicate them. The allow-list below is a second check that turns away other origins before any GitHub call.
 * Behind Front Door, cacheable public GETs (stats, shares) get `Access-Control-Allow-Origin: *` from an edge rule
 * instead, so one cached copy serves every origin.
 */
function corsHeaders(_origin: string): Record<string, string> {
  return baseHeaders
}

function json(status: number, origin: string | null, payload: unknown): BrokerResponse {
  return {
    status,
    headers: { ...(origin ? corsHeaders(origin) : baseHeaders), 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }
}

const failure = (status: number, origin: string | null, error: string) => json(status, origin, { error })

/**
 * Shared gatekeeping for both endpoints: configuration, origin allow-list, preflight, method, content type, and body
 * size. Returns either a finished response or the parsed JSON body.
 */
function admit(
  request: BrokerRequest,
  config: BrokerConfig | null,
): { response: BrokerResponse } | { origin: string; config: BrokerConfig; payload: Record<string, unknown> } {
  if (!config) return { response: failure(503, null, 'not_configured') }
  const origin = request.origin
  if (!origin || !config.allowedOrigins.has(origin)) return { response: failure(403, null, 'origin_not_allowed') }
  if (request.method === 'OPTIONS') return { response: { status: 204, headers: corsHeaders(origin) } }
  if (request.method !== 'POST') return { response: failure(405, origin, 'method_not_allowed') }
  if (!request.contentType?.toLowerCase().startsWith('application/json')) {
    return { response: failure(415, origin, 'expected_json') }
  }
  if (Buffer.byteLength(request.body, 'utf8') > MAX_BODY_BYTES) return { response: failure(413, origin, 'too_large') }
  let payload: unknown
  try {
    payload = JSON.parse(request.body)
  } catch {
    return { response: failure(400, origin, 'invalid_json') }
  }
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    return { response: failure(400, origin, 'invalid_json') }
  }
  return { origin, config, payload: payload as Record<string, unknown> }
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '')

/** `POST /api/github/token` with `{ code, code_verifier, redirect_uri }`: returns `{ access_token, expires_in }`. */
export async function exchangeCode(request: BrokerRequest, config: BrokerConfig | null, fetcher: Fetch): Promise<BrokerResponse> {
  const admitted = admit(request, config)
  if ('response' in admitted) return admitted.response
  const { origin, payload } = admitted
  const code = text(payload.code)
  const verifier = text(payload.code_verifier)
  const redirectUri = text(payload.redirect_uri)
  if (!CODE_PATTERN.test(code)) return failure(400, origin, 'invalid_code')
  // PKCE is mandatory here even though GitHub would accept a plain exchange.
  if (!VERIFIER_PATTERN.test(verifier)) return failure(400, origin, 'invalid_code_verifier')
  if (!admitted.config.allowedRedirectUris.has(redirectUri)) return failure(400, origin, 'redirect_uri_not_allowed')

  let upstream: Response
  try {
    upstream = await fetcher(GITHUB_TOKEN_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': USER_AGENT,
      },
      body: new URLSearchParams({
        client_id: admitted.config.clientId,
        client_secret: admitted.config.clientSecret,
        code,
        code_verifier: verifier,
        redirect_uri: redirectUri,
      }).toString(),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    })
  } catch {
    return failure(502, origin, 'github_unreachable')
  }
  let result: Record<string, unknown>
  try {
    result = (await upstream.json()) as Record<string, unknown>
  } catch {
    return failure(502, origin, 'github_bad_response')
  }
  if (!upstream.ok) return failure(502, origin, 'github_error')
  const accessToken = text(result.access_token)
  if (!accessToken) {
    // GitHub reports exchange problems as 200 + { error }: pass the short error code on, never the description.
    const error = /^[a-z_]{1,64}$/.test(text(result.error)) ? text(result.error) : 'exchange_failed'
    return failure(400, origin, error)
  }
  // The refresh token is dropped on purpose: the site keeps sessions in memory only, so it would never be used.
  const expiresIn = typeof result.expires_in === 'number' ? result.expires_in : undefined
  return json(200, origin, {
    access_token: accessToken,
    token_type: text(result.token_type) || 'bearer',
    ...(expiresIn !== undefined ? { expires_in: expiresIn } : {}),
  })
}

/** `POST /api/github/revoke` with `{ access_token }`: asks GitHub to revoke it. Always answers 204 for a valid shape. */
export async function revokeToken(request: BrokerRequest, config: BrokerConfig | null, fetcher: Fetch): Promise<BrokerResponse> {
  const admitted = admit(request, config)
  if ('response' in admitted) return admitted.response
  const { origin, payload } = admitted
  const token = text(payload.access_token)
  if (!TOKEN_PATTERN.test(token)) return failure(400, origin, 'invalid_token')
  const basic = Buffer.from(`${admitted.config.clientId}:${admitted.config.clientSecret}`).toString('base64')
  try {
    const upstream = await fetcher(`${GITHUB_API}/applications/${encodeURIComponent(admitted.config.clientId)}/token`, {
      method: 'DELETE',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/json',
        'User-Agent': USER_AGENT,
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify({ access_token: token }),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    })
    // 204 revoked, 404 already gone or not ours: either way the token no longer works for this app.
    if (upstream.status !== 204 && upstream.status !== 404) return failure(502, origin, 'github_error')
  } catch {
    return failure(502, origin, 'github_unreachable')
  }
  return { status: 204, headers: corsHeaders(origin) }
}
