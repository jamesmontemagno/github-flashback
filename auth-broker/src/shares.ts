import type { BrokerConfig, BrokerRequest, BrokerResponse, Fetch } from './broker.js'

/** Successful public reads are identical for every caller, so browsers and the Front Door edge may cache them briefly. */
export const PUBLIC_CACHE_CONTROL = 'public, max-age=30, s-maxage=60'

export interface PublicSnapshotV1 {
  schemaVersion: 1
  username: string
  year: number
  generatedAt: string
  displayName: string | null
  avatarUrl: string
  totals: {
    contributions: number
    commits: number
    pullRequests: number
    issuesOpened: number
    activeDays: number
    longestStreakDays: number
  }
  languages: { name: string; share: number; color: string }[]
  archetype: { title: string; tagline: string }
}

/** Full public-only stats, so the shared page can play the whole video. */
export interface PublicSnapshotV2 {
  schemaVersion: 2
  username: string
  year: number
  generatedAt: string
  stats: Record<string, unknown> & { username: string; year: number }
}

export type PublicSnapshot = PublicSnapshotV1 | PublicSnapshotV2

export interface ShareStore {
  get(username: string, year: number): Promise<PublicSnapshot | null>
  /** Returns true only for the request that created this account/year row. */
  put(username: string, year: number, snapshot: PublicSnapshot): Promise<boolean>
  delete(username: string, year: number): Promise<void>
}

export interface ShareRequest extends BrokerRequest {
  authorization: string | null
  username: string
  year: string
}

const USERNAME = /^[A-Za-z0-9-]{1,39}$/
const TOKEN = /^[A-Za-z0-9_]{20,255}$/
const COLOR = /^#[0-9a-f]{6}$/i
export const MAX_SNAPSHOT_BYTES = 131_072
const AVATAR = /^https:\/\/(avatars\.githubusercontent\.com|github\.com)\//
const SAFE_URL = /^https:\/\/(github\.com|avatars\.githubusercontent\.com)\//
const API = 'https://api.github.com'
const UA = 'github-wrapped-share-api'
const jsonHeaders = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  Vary: 'Origin',
}

const json = (status: number, body: unknown, extraHeaders: Record<string, string> = {}): BrokerResponse => ({
  status,
  headers: { ...jsonHeaders, ...extraHeaders },
  body: JSON.stringify(body),
})

const failure = (status: number, error: string): BrokerResponse => json(status, { error })

function validRoute(username: string, rawYear: string): number | null {
  const year = Number(rawYear)
  if (!USERNAME.test(username) || !Number.isInteger(year) || year < 2008 || year > new Date().getUTCFullYear() + 1) return null
  return year
}

function onlyKeys(value: object, keys: string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key))
}

function nonNegativeInt(value: unknown): value is number {
  return Number.isSafeInteger(value) && typeof value === 'number' && value >= 0
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Bounded depth, array, and string sizes; every `*url` field must point at GitHub. Free text is left alone. */
function safeTree(value: unknown, key: string, depth: number): boolean {
  if (depth > 10) return false
  if (typeof value === 'string') return value.length <= 2000 && (!/url$/i.test(key) || SAFE_URL.test(value))
  if (value === null || typeof value === 'boolean') return true
  if (typeof value === 'number') return Number.isFinite(value)
  if (Array.isArray(value)) return value.length <= 1000 && value.every((item) => safeTree(item, key, depth + 1))
  if (isRecord(value)) return Object.entries(value).every(([k, v]) => safeTree(v, k, depth + 1))
  return false
}

function validYear(year: unknown): year is number {
  return Number.isInteger(year) && (year as number) >= 2008 && (year as number) <= new Date().getUTCFullYear() + 1
}

export function isPublicSnapshotV2(value: unknown): value is PublicSnapshotV2 {
  if (!isRecord(value) || !onlyKeys(value, ['schemaVersion', 'username', 'year', 'generatedAt', 'stats'])) return false
  const { schemaVersion, username, year, generatedAt, stats } = value
  if (
    schemaVersion !== 2 ||
    typeof username !== 'string' ||
    !USERNAME.test(username) ||
    !validYear(year) ||
    typeof generatedAt !== 'string' ||
    !Number.isFinite(Date.parse(generatedAt)) ||
    !isRecord(stats)
  ) {
    return false
  }
  const { profile, copilot } = stats
  return (
    stats.schemaVersion === 1 &&
    typeof stats.username === 'string' &&
    stats.username.toLowerCase() === username.toLowerCase() &&
    stats.year === year &&
    stats.mode === 'public' &&
    stats.boost === null &&
    !('localCopilot' in stats) &&
    isRecord(profile) &&
    typeof profile.avatarUrl === 'string' &&
    AVATAR.test(profile.avatarUrl) &&
    isRecord(stats.totals) &&
    isRecord(stats.calendar) &&
    Array.isArray(stats.languages) &&
    isRecord(stats.archetype) &&
    isRecord(copilot) &&
    copilot.premium === null &&
    !('credits' in copilot) &&
    safeTree(stats, 'stats', 0)
  )
}

export function isPublicSnapshot(value: unknown): value is PublicSnapshot {
  return isPublicSnapshotV1(value) || isPublicSnapshotV2(value)
}

function isPublicSnapshotV1(value: unknown): value is PublicSnapshotV1 {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const snapshot = value as Partial<PublicSnapshotV1>
  if (
    !onlyKeys(snapshot, [
      'schemaVersion',
      'username',
      'year',
      'generatedAt',
      'displayName',
      'avatarUrl',
      'totals',
      'languages',
      'archetype',
    ]) ||
    snapshot.schemaVersion !== 1 ||
    typeof snapshot.username !== 'string' ||
    !USERNAME.test(snapshot.username) ||
    !Number.isInteger(snapshot.year) ||
    (snapshot.year as number) < 2008 ||
    (snapshot.year as number) > new Date().getUTCFullYear() + 1 ||
    typeof snapshot.generatedAt !== 'string' ||
    !Number.isFinite(Date.parse(snapshot.generatedAt)) ||
    (snapshot.displayName !== null && (typeof snapshot.displayName !== 'string' || snapshot.displayName.length > 100)) ||
    typeof snapshot.avatarUrl !== 'string' ||
    !/^https:\/\/(avatars\.githubusercontent\.com|github\.com)\//.test(snapshot.avatarUrl) ||
    !snapshot.totals ||
    typeof snapshot.totals !== 'object' ||
    !snapshot.languages ||
    !Array.isArray(snapshot.languages) ||
    snapshot.languages.length > 5 ||
    !snapshot.archetype ||
    typeof snapshot.archetype.title !== 'string' ||
    snapshot.archetype.title.length > 80 ||
    typeof snapshot.archetype.tagline !== 'string' ||
    snapshot.archetype.tagline.length > 180
  ) {
    return false
  }
  const totals = snapshot.totals
  if (!onlyKeys(totals, ['contributions', 'commits', 'pullRequests', 'issuesOpened', 'activeDays', 'longestStreakDays'])) return false
  if (
    !nonNegativeInt(totals.contributions) ||
    !nonNegativeInt(totals.commits) ||
    !nonNegativeInt(totals.pullRequests) ||
    !nonNegativeInt(totals.issuesOpened) ||
    !nonNegativeInt(totals.activeDays) ||
    !nonNegativeInt(totals.longestStreakDays)
  ) {
    return false
  }
  return (
    snapshot.languages.every(
      (language) =>
        typeof language === 'object' &&
        language !== null &&
        onlyKeys(language, ['name', 'share', 'color']) &&
        typeof language.name === 'string' &&
        language.name.length > 0 &&
        language.name.length <= 40 &&
        typeof language.share === 'number' &&
        Number.isFinite(language.share) &&
        language.share >= 0 &&
        language.share <= 1 &&
        typeof language.color === 'string' &&
        COLOR.test(language.color),
    ) && onlyKeys(snapshot.archetype, ['title', 'tagline'])
  )
}

export function admitted(request: Pick<ShareRequest, 'method' | 'origin'>, config: BrokerConfig | null, methods: string[]): BrokerResponse | null {
  if (!config) return failure(503, 'not_configured')
  if (!request.origin || !config.allowedOrigins.has(request.origin)) return failure(403, 'origin_not_allowed')
  if (request.method === 'OPTIONS') return { status: 204, headers: jsonHeaders }
  if (!methods.includes(request.method)) return failure(405, 'method_not_allowed')
  return null
}

/** Check the snapshot route before reading a body or opening either table. Stats use their own routes. */
export function admitShareRoute(
  request: Pick<ShareRequest, 'method' | 'origin'>,
  config: BrokerConfig | null,
  enabledSetting: string | undefined,
): BrokerResponse | null {
  if (request.method === 'OPTIONS') return admitted(request, config, ['GET', 'POST', 'DELETE'])
  return enabledSetting === 'true' ? null : failure(404, 'public_sharing_disabled')
}

export async function authenticatedLogin(
  request: Pick<ShareRequest, 'authorization'>,
  fetcher: Fetch,
): Promise<{ login: string } | { error: BrokerResponse }> {
  const match = /^Bearer ([A-Za-z0-9_]{20,255})$/.exec(request.authorization ?? '')
  if (!match || !TOKEN.test(match[1])) return { error: failure(401, 'authentication_required') }
  try {
    const response = await fetcher(`${API}/user`, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${match[1]}`,
        'User-Agent': UA,
        'X-GitHub-Api-Version': '2022-11-28',
      },
      signal: AbortSignal.timeout(10_000),
    })
    if (response.status === 401 || response.status === 403) return { error: failure(401, 'authentication_required') }
    if (!response.ok) return { error: failure(502, 'github_error') }
    const profile = (await response.json()) as { login?: unknown }
    if (typeof profile.login !== 'string' || !USERNAME.test(profile.login)) return { error: failure(502, 'github_bad_response') }
    return { login: profile.login }
  } catch {
    return { error: failure(502, 'github_unreachable') }
  }
}

async function authorizeOwner(request: ShareRequest, fetcher: Fetch): Promise<string | BrokerResponse> {
  const result = await authenticatedLogin(request, fetcher)
  if ('error' in result) return result.error
  const { login } = result
  if (login.toLowerCase() !== request.username.toLowerCase()) return failure(403, 'owner_mismatch')
  return login
}

export async function readShare(request: ShareRequest, config: BrokerConfig | null, store: ShareStore): Promise<BrokerResponse> {
  if (!config) return failure(503, 'not_configured')
  if (request.origin && !config.allowedOrigins.has(request.origin)) return failure(403, 'origin_not_allowed')
  if (request.method !== 'GET') return failure(405, 'method_not_allowed')
  const year = validRoute(request.username, request.year)
  if (year === null) return failure(400, 'invalid_share')
  try {
    const snapshot = await store.get(request.username, year)
    // Cached at the edge for up to a minute, so an unpublished share can linger that long (see README "Auth broker at scale").
    return snapshot
      ? { ...json(200, snapshot), headers: { 'Content-Type': 'application/json', 'Cache-Control': PUBLIC_CACHE_CONTROL, 'X-Content-Type-Options': 'nosniff' } }
      : failure(404, 'not_found')
  } catch {
    return failure(503, 'storage_unavailable')
  }
}

export async function writeShare(
  request: ShareRequest,
  config: BrokerConfig | null,
  fetcher: Fetch,
  store: ShareStore,
  stats?: { increment(kind: 'shared'): Promise<number> },
  onStatsError?: () => void,
): Promise<BrokerResponse> {
  const rejected = admitted(request, config, ['POST'])
  if (rejected) return rejected
  const year = validRoute(request.username, request.year)
  if (year === null) return failure(400, 'invalid_share')
  if (!request.contentType?.toLowerCase().startsWith('application/json')) return failure(415, 'expected_json')
  if (Buffer.byteLength(request.body, 'utf8') > MAX_SNAPSHOT_BYTES) return failure(413, 'too_large')
  let payload: unknown
  try {
    payload = JSON.parse(request.body)
  } catch {
    return failure(400, 'invalid_json')
  }
  if (!isPublicSnapshot(payload)) return failure(400, 'invalid_snapshot')
  if (payload.username.toLowerCase() !== request.username.toLowerCase() || payload.year !== year) {
    return failure(400, 'share_identity_mismatch')
  }
  const owner = await authorizeOwner(request, fetcher)
  if (typeof owner !== 'string') return owner
  try {
    const stored: PublicSnapshot =
      payload.schemaVersion === 2
        ? { ...payload, username: owner, stats: { ...payload.stats, username: owner } }
        : { ...payload, username: owner }
    const created = await store.put(owner, year, stored)
    let sharedCount: number | undefined
    if (created && stats) {
      try {
        sharedCount = await stats.increment('shared')
      } catch {
        onStatsError?.()
      }
    }
    return json(200, { ok: true, ...(created ? { created: true } : {}), ...(sharedCount === undefined ? {} : { sharedCount }) })
  } catch {
    return failure(503, 'storage_unavailable')
  }
}

export async function deleteShare(
  request: ShareRequest,
  config: BrokerConfig | null,
  fetcher: Fetch,
  store: ShareStore,
): Promise<BrokerResponse> {
  const rejected = admitted(request, config, ['DELETE'])
  if (rejected) return rejected
  const year = validRoute(request.username, request.year)
  if (year === null) return failure(400, 'invalid_share')
  const owner = await authorizeOwner(request, fetcher)
  if (typeof owner !== 'string') return owner
  try {
    await store.delete(owner, year)
    return { status: 204, headers: jsonHeaders }
  } catch {
    return failure(503, 'storage_unavailable')
  }
}
