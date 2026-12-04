/**
 * Minimal GitHub REST client for the browser.
 *
 *  - Core calls run through a small concurrency lane; Search calls are strictly serial and paced, because the
 *    Search API has a tiny primary budget (10/min anonymous, 30/min with a token) *and* an undocumented
 *    secondary limit that trips on bursts even when the primary budget is not exhausted.
 *  - Primary limits are waited out when the reset is close (<= maxWaitMs), otherwise surfaced as `RateLimitError`.
 *    Secondary limits honour `retry-after`, else back off 10s / 20s / 40s, then give up and trip a breaker so the
 *    rest of the run degrades quickly instead of stalling.
 *  - Waits are reported through `onWait` (with a ~1s countdown) so the UI can say "Waiting for GitHub's rate limit... 12s".
 *  - Conditional requests (ETag) are used for token-less core calls when a cache is supplied. The cache is never
 *    used with a token, and the token is only ever sent to api.github.com. Nothing here logs or stores headers.
 */
import { Lane, sleep as defaultSleep } from './async.ts'
import type { HttpCache } from './cache.ts'
import { AbortedError, HttpError, InvalidTokenError, NetworkError, RateLimitError } from './errors.ts'
import { dig, isRecord, str } from './json.ts'
import type { CollectedData } from './types.ts'

export const API_ORIGIN = 'https://api.github.com'
export const API_VERSION = '2022-11-28'
export const JSON_ACCEPT = 'application/vnd.github+json'

export type Resource = 'core' | 'search' | 'graphql'
export type WaitReason = 'search-window' | 'core-window' | 'secondary-limit'

export interface WaitNotice {
  reason: WaitReason
  /** Whole seconds left; 0 means the wait is over. */
  seconds: number
  /** The collector step that issued the request, when known. */
  step?: string
}

export interface ClientOptions {
  token?: string
  signal?: AbortSignal
  fetch?: typeof fetch
  /** Epoch milliseconds. Injectable for tests. */
  now?: () => number
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>
  /** ETag cache for token-less core requests. Ignored when a token is set. */
  cache?: HttpCache | null
  onWait?: (notice: WaitNotice) => void
  coreConcurrency?: number
  /** Longest wait we are willing to sit through before giving up with `RateLimitError`. */
  maxWaitMs?: number
}

export interface RequestOptions {
  resource?: Resource
  accept?: string
  /** Collector step, forwarded to `onWait` so the UI can attribute the pause. */
  step?: string
  /** Set to false to skip the ETag cache for this request (default: cached for core requests). */
  cache?: boolean
  /** Overrides `X-GitHub-Api-Version` for endpoints that only exist in a newer API version. */
  apiVersion?: string
}

/** One entry of a GraphQL `errors` array (type and message only; GitHub never echoes credentials). */
export interface GraphQLIssue {
  type: string | null
  message: string
}

export interface GraphQLResult<T> {
  data: T
  /** Non-fatal errors that came with usable data, e.g. SAML-protected organizations the token cannot read. */
  errors: GraphQLIssue[]
}

interface LimitState {
  limit: number | null
  remaining: number | null
  /** epoch seconds */
  reset: number | null
}

const GRAPHQL_PATH = '/graphql'
/** GraphQL queries are heavy and slow (seconds each); a separate lane keeps them from starving REST calls. */
const GRAPHQL_CONCURRENCY = 3
const DEFAULT_CORE_CONCURRENCY = 3
const DEFAULT_MAX_WAIT_MS = 90_000
const EXTERNAL_CONCURRENCY = 2
/** Pause between Search requests. Doubles (up to the cap) every time GitHub's secondary limit fires. */
const BASE_SEARCH_GAP_MS = 1_200
const MAX_SEARCH_GAP_MS = 8_000
const SECONDARY_BACKOFF_SECONDS = [10, 20, 40]
/** Used for `RateLimitError.resetAt` when GitHub gives no `retry-after`. */
const DEFAULT_SECONDARY_RESET_SECONDS = 60
const MAX_PRIMARY_WAITS = 2
const SERVER_ERROR_RETRY_DELAY_MS = 1_000
/** Short pacing pauses are silent; only real waits are announced. */
const ANNOUNCE_THRESHOLD_MS = 1_500
const COUNTDOWN_TICK_MS = 1_000
/** Margin after a window's reset time before we try again. */
const RESET_MARGIN_MS = 1_000

function intHeader(headers: Headers, name: string): number | null {
  const raw = headers.get(name)
  if (raw === null) return null
  const parsed = Number.parseInt(raw, 10)
  return Number.isNaN(parsed) ? null : parsed
}

export function isAbortError(error: unknown): boolean {
  return error instanceof AbortedError || (isRecord(error) && error.name === 'AbortError')
}

export class GitHubClient {
  private readonly token: string | null
  private readonly signal: AbortSignal | undefined
  private readonly fetchImpl: typeof fetch
  private readonly now: () => number
  private readonly sleepImpl: (ms: number, signal?: AbortSignal) => Promise<void>
  private readonly cache: HttpCache | null
  private readonly onWait: ((notice: WaitNotice) => void) | undefined
  private readonly maxWaitMs: number

  private readonly coreLane: Lane
  private readonly searchLane = new Lane(1)
  private readonly graphqlLane = new Lane(GRAPHQL_CONCURRENCY)
  private readonly externalLane = new Lane(EXTERNAL_CONCURRENCY)

  private readonly limits = new Map<string, LimitState>()
  private readonly pauseUntil: Record<Resource, number> = { core: 0, search: 0, graphql: 0 }
  private readonly tripped: Partial<Record<Resource, RateLimitError>> = {}
  /** Once GitHub rejects the token, queued requests fail immediately instead of repeating the 401. */
  private invalidToken: InvalidTokenError | null = null
  private nextSearchAt = 0
  private searchGapMs = BASE_SEARCH_GAP_MS
  private requests = 0

  constructor(options: ClientOptions = {}) {
    this.token = options.token?.trim() ? options.token.trim() : null
    this.signal = options.signal
    this.fetchImpl = options.fetch ?? ((input, init) => globalThis.fetch(input, init))
    this.now = options.now ?? (() => Date.now())
    this.sleepImpl = options.sleep ?? defaultSleep
    // Authenticated search results can include private repositories: never share them through a cache.
    this.cache = this.token ? null : (options.cache ?? null)
    this.onWait = options.onWait
    this.maxWaitMs = options.maxWaitMs ?? DEFAULT_MAX_WAIT_MS
    this.coreLane = new Lane(options.coreConcurrency ?? DEFAULT_CORE_CONCURRENCY)
  }

  get authenticated(): boolean {
    return this.token !== null
  }

  /** Number of HTTP requests sent to api.github.com (including conditional requests and retries). */
  get requestsMade(): number {
    return this.requests
  }

  /** Budget snapshot for `CollectedData.rateLimit`. */
  rateLimit(): CollectedData['rateLimit'] {
    const core = this.limits.get('core')
    const search = this.limits.get('search')
    return {
      remaining: core?.remaining ?? null,
      limit: core?.limit ?? null,
      resetAt: core?.reset ?? null,
      requestsMade: this.requests,
      ...(search ? { search: { remaining: search.remaining, limit: search.limit, resetAt: search.reset } } : {}),
    }
  }

  /** GET an api.github.com path and map the JSON body with `parse` (which should throw on a wrong shape). */
  get<T>(path: string, parse: (json: unknown) => T, options: RequestOptions = {}): Promise<T> {
    const resource = options.resource ?? 'core'
    const lane = resource === 'search' ? this.searchLane : this.coreLane
    return lane.run(() => this.execute(path, parse, resource, options), this.signal)
  }

  /**
   * POST a GraphQL query to api.github.com. Pacing, retries, rate limits and the 401 -> `InvalidTokenError`
   * mapping match `get`. Partial data is returned with its `errors`; a response without any data throws `HttpError`.
   */
  graphql<T>(
    query: string,
    variables: Record<string, unknown>,
    parse: (data: unknown) => T,
    options: Pick<RequestOptions, 'step'> = {},
  ): Promise<GraphQLResult<T>> {
    const body = JSON.stringify({ query, variables })
    return this.graphqlLane.run(
      () => this.execute(GRAPHQL_PATH, (json) => readGraphQL(json, parse), 'graphql', { ...options, cache: false }, body),
      this.signal,
    )
  }

  /**
   * GET JSON from a third-party host (e.g. the community contribution-calendar API). Never carries the token,
   * cookies or any GitHub headers, and does not touch GitHub rate-limit accounting.
   */
  getExternal<T>(url: string, parse: (json: unknown) => T): Promise<T> {
    return this.externalLane.run(async () => {
      const response = await this.send(url, { headers: { Accept: 'application/json' }, credentials: 'omit' })
      if (!response.ok) throw new HttpError(response.status, new URL(url).pathname)
      return this.parseBody(await this.readText(response), url, response.status, parse)
    }, this.signal)
  }

  private async execute<T>(
    path: string,
    parse: (json: unknown) => T,
    resource: Resource,
    options: RequestOptions,
    body?: string,
  ): Promise<T> {
    const accept = options.accept ?? JSON_ACCEPT
    const cacheKey = this.cache && resource === 'core' && options.cache !== false ? `${accept}|${path}` : null
    const cached = cacheKey && this.cache ? await this.cache.get(cacheKey).catch(() => undefined) : undefined

    let primaryWaits = 0
    let secondaryHits = 0
    let serverErrors = 0

    for (;;) {
      await this.waitForBudget(resource, options.step)

      const headers: Record<string, string> = { Accept: accept, 'X-GitHub-Api-Version': options.apiVersion ?? API_VERSION }
      if (this.token) headers.Authorization = `Bearer ${this.token}`
      if (cached) headers['If-None-Match'] = cached.etag
      if (body !== undefined) headers['Content-Type'] = 'application/json'

      this.requests++
      const response = await this.send(`${API_ORIGIN}${path}`, body === undefined ? { headers } : { method: 'POST', headers, body })
      this.recordLimits(response.headers, resource)
      if (resource === 'search') this.nextSearchAt = this.now() + this.searchGapMs

      if (response.status === 304 && cached) return cached.value as T
      let failure: Failure
      if (response.ok) {
        const text = await this.readText(response)
        // GraphQL reports an exhausted primary budget as HTTP 200 with a RATE_LIMITED error.
        if (body === undefined || !isGraphqlRateLimited(text)) {
          const value = this.parseBody(text, path, response.status, parse)
          const etag = response.headers.get('etag')
          if (cacheKey && this.cache && etag) {
            await this.cache.set(cacheKey, { etag, value, storedAt: this.now() }).catch(() => undefined)
          }
          return value
        }
        failure = { kind: 'primary', resetEpoch: intHeader(response.headers, 'x-ratelimit-reset') }
      } else {
        failure = await this.classifyFailure(response)
      }

      if (failure.kind === 'invalid-token') {
        this.invalidToken = new InvalidTokenError()
        throw this.invalidToken
      }

      if (failure.kind === 'primary') {
        const waitMs = failure.resetEpoch !== null ? failure.resetEpoch * 1000 - this.now() + RESET_MARGIN_MS : null
        if (waitMs === null || waitMs > this.maxWaitMs || ++primaryWaits > MAX_PRIMARY_WAITS) {
          throw this.trip(resource, new RateLimitError(failure.resetEpoch, this.authenticated))
        }
        await this.wait(Math.max(0, waitMs), resource === 'search' ? 'search-window' : 'core-window', options.step)
        continue
      }

      if (failure.kind === 'secondary') {
        const attempt = secondaryHits++
        const waitSeconds = failure.retryAfter ?? SECONDARY_BACKOFF_SECONDS[attempt]
        if (attempt >= SECONDARY_BACKOFF_SECONDS.length || waitSeconds === undefined || waitSeconds * 1000 > this.maxWaitMs) {
          const resetAt = Math.ceil(this.now() / 1000) + (failure.retryAfter ?? DEFAULT_SECONDARY_RESET_SECONDS)
          throw this.trip(resource, new RateLimitError(resetAt, this.authenticated))
        }
        this.searchGapMs = Math.min(this.searchGapMs * 2, MAX_SEARCH_GAP_MS)
        this.pauseUntil[resource] = this.now() + waitSeconds * 1000
        continue
      }

      if (failure.kind === 'server' && serverErrors++ < 1) {
        await this.sleepImpl(SERVER_ERROR_RETRY_DELAY_MS, this.signal)
        continue
      }

      throw new HttpError(response.status, path)
    }
  }

  private async classifyFailure(response: Response): Promise<Failure> {
    const { status, headers } = response
    if (status === 401) return this.token ? { kind: 'invalid-token' } : { kind: 'other' }
    if (status >= 500) return { kind: 'server' }
    if (status !== 403 && status !== 429) return { kind: 'other' }

    const message = await this.readErrorMessage(response)
    const remaining = intHeader(headers, 'x-ratelimit-remaining')
    const retryAfter = intHeader(headers, 'retry-after')
    const isSecondary = /secondary rate limit|abuse/i.test(message)

    if (isSecondary || (retryAfter !== null && remaining !== 0)) return { kind: 'secondary', retryAfter }
    if (remaining === 0 || /rate limit exceeded/i.test(message)) {
      return { kind: 'primary', resetEpoch: intHeader(headers, 'x-ratelimit-reset') }
    }
    if (status === 429) return { kind: 'secondary', retryAfter }
    return { kind: 'other' }
  }

  private trip(resource: Resource, error: RateLimitError): RateLimitError {
    this.tripped[resource] = error
    return error
  }

  /** Waits for everything that must happen before the next request on `resource` may be sent. */
  private async waitForBudget(resource: Resource, step: string | undefined): Promise<void> {
    for (;;) {
      if (this.invalidToken) throw this.invalidToken
      const tripped = this.tripped[resource]
      if (tripped) throw tripped

      const now = this.now()
      let waitMs = 0
      let reason: WaitReason = resource === 'search' ? 'search-window' : 'core-window'

      const secondaryPause = this.pauseUntil[resource] - now
      if (secondaryPause > 0) {
        waitMs = secondaryPause
        reason = 'secondary-limit'
      }

      const state = this.limits.get(resource)
      if (state && state.remaining !== null && state.remaining <= 0 && state.reset !== null) {
        const untilReset = state.reset * 1000 - now + RESET_MARGIN_MS
        if (untilReset > this.maxWaitMs) throw this.trip(resource, new RateLimitError(state.reset, this.authenticated))
        if (untilReset > waitMs) {
          waitMs = untilReset
          reason = resource === 'search' ? 'search-window' : 'core-window'
        }
      }

      const pacing = resource === 'search' ? this.nextSearchAt - now : 0
      if (waitMs <= 0 && pacing <= 0) return
      if (waitMs <= 0) {
        await this.sleepImpl(pacing, this.signal)
        continue
      }
      await this.wait(waitMs, reason, step)
      // The window has rolled over: forget the stale zero so we do not wait twice.
      if (state && reason !== 'secondary-limit') state.remaining = state.limit
    }
  }

  private async wait(ms: number, reason: WaitReason, step: string | undefined): Promise<void> {
    const announce = ms >= ANNOUNCE_THRESHOLD_MS
    let left = ms
    while (left > 0) {
      if (announce) this.onWait?.({ reason, seconds: Math.ceil(left / 1000), step })
      const chunk = Math.min(left, COUNTDOWN_TICK_MS)
      await this.sleepImpl(chunk, this.signal)
      left -= chunk
    }
    if (announce) this.onWait?.({ reason, seconds: 0, step })
  }

  private recordLimits(headers: Headers, requested: Resource): void {
    const remaining = intHeader(headers, 'x-ratelimit-remaining')
    const limit = intHeader(headers, 'x-ratelimit-limit')
    const reset = intHeader(headers, 'x-ratelimit-reset')
    if (remaining === null && limit === null && reset === null) return
    const resource = headers.get('x-ratelimit-resource') ?? requested
    this.limits.set(resource, { remaining, limit, reset })
  }

  private async send(url: string, init: RequestInit): Promise<Response> {
    if (this.signal?.aborted) throw new AbortedError()
    try {
      return await this.fetchImpl(url, { ...init, signal: this.signal })
    } catch (error) {
      if (this.signal?.aborted || isAbortError(error)) throw new AbortedError()
      throw new NetworkError('Could not reach GitHub. Check your connection and try again.', { cause: error })
    }
  }

  private async readText(response: Response): Promise<string> {
    try {
      return await response.text()
    } catch (error) {
      if (this.signal?.aborted || isAbortError(error)) throw new AbortedError()
      throw new NetworkError('The connection to GitHub dropped mid-response.', { cause: error })
    }
  }

  private async readErrorMessage(response: Response): Promise<string> {
    const text = await this.readText(response).catch((error: unknown) => {
      if (error instanceof AbortedError) throw error
      return ''
    })
    try {
      return str(dig(JSON.parse(text), 'message')) ?? text
    } catch {
      return text
    }
  }

  private parseBody<T>(text: string, path: string, status: number, parse: (json: unknown) => T): T {
    try {
      return parse(JSON.parse(text))
    } catch (error) {
      if (error instanceof HttpError) throw error
      throw new HttpError(status, path, `Unexpected response from ${path}`, { cause: error })
    }
  }
}

const GRAPHQL_STATUS: Record<string, number> = { FORBIDDEN: 403, INSUFFICIENT_SCOPES: 403, NOT_FOUND: 404 }

function graphqlIssues(json: unknown): GraphQLIssue[] {
  const errors = isRecord(json) && Array.isArray(json.errors) ? json.errors : []
  return errors.filter(isRecord).map((error) => ({ type: str(error.type), message: str(error.message) ?? '' }))
}

function isGraphqlRateLimited(text: string): boolean {
  try {
    return graphqlIssues(JSON.parse(text)).some((issue) => issue.type === 'RATE_LIMITED')
  } catch {
    return false
  }
}

function readGraphQL<T>(json: unknown, parse: (data: unknown) => T): GraphQLResult<T> {
  const errors = graphqlIssues(json)
  const data = isRecord(json) ? json.data : null
  if (!isRecord(data)) {
    const type = errors[0]?.type ?? null
    throw new HttpError(
      GRAPHQL_STATUS[type ?? ''] ?? 400,
      GRAPHQL_PATH,
      `GitHub could not run the GraphQL query${type ? ` (${type})` : ''}.`,
    )
  }
  return { data: parse(data), errors }
}

type Failure =
  | { kind: 'invalid-token' }
  | { kind: 'primary'; resetEpoch: number | null }
  | { kind: 'secondary'; retryAfter: number | null }
  | { kind: 'server' }
  | { kind: 'other' }
