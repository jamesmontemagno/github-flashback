import { getAuthConfig } from '../auth/config.ts'
import { getBoostToken, getTokenLogin, getTokenSource } from '../boost/tokenStore.ts'
import type { WrappedStats } from '../stats/types.ts'
import { routeHref } from '../app/router.ts'
import { brandConfig } from '../brand/brand.config.ts'
import { isPublicWrappedSnapshot, publicSnapshotFor, type PublicWrappedSnapshot } from './publicSnapshot.ts'

interface ShareState {
  /** Public link when a snapshot is live, otherwise null. */
  url: string | null
  /** Content fingerprint of the live snapshot, so unchanged results are not re-uploaded. */
  fingerprint: string | null
  /** The owner said no to publishing during this visit; do not ask again on every click. */
  declined: boolean
}

const states = new Map<string, ShareState>()
const inflight = new Map<string, Promise<ShareState>>()
const keyOf = (username: string, year: number) => `${username.toLowerCase()}:${year}`
const fingerprintOf = ({ generatedAt: _generatedAt, ...rest }: PublicWrappedSnapshot) => JSON.stringify(rest)

/** Test hook: forget cached publish state between cases. */
export function resetPublicShareCacheForTests(): void {
  states.clear()
  inflight.clear()
}

function endpoint(username: string, year: number): string {
  const config = getAuthConfig()
  if (!config) throw new Error('Public sharing is not configured for this site.')
  return `${config.brokerUrl}/api/shares/${encodeURIComponent(username)}/${year}`
}

export function publicShareHref(username: string, year: number): string {
  const base = brandConfig.siteUrl.endsWith('/') ? brandConfig.siteUrl : `${brandConfig.siteUrl}/`
  return `${base}${routeHref({ name: 'shared', username, year })}`
}

export function canPublishPublicShare(username: string): boolean {
  return getTokenSource() === 'github' && getTokenLogin()?.toLowerCase() === username.toLowerCase() && getBoostToken() !== null
}

async function request(url: string, init?: RequestInit): Promise<Response> {
  const config = getAuthConfig()
  if (!config) throw new Error('Public sharing is not configured for this site.')
  const response = await fetch(url, {
    ...init,
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    headers: { Accept: 'application/json', ...init?.headers },
  })
  return response
}

async function readShare(username: string, year: number): Promise<PublicWrappedSnapshot | null> {
  const response = await request(endpoint(username, year))
  if (response.status === 404) return null
  if (!response.ok) throw new Error('Could not check the public share link.')
  const body: unknown = await response.json()
  if (!isPublicWrappedSnapshot(body)) throw new Error('This public Wrapped could not be read.')
  return body
}

function remember(username: string, year: number, patch: Partial<ShareState>): ShareState {
  const key = keyOf(username, year)
  const next = { url: null, fingerprint: null, declined: false, ...states.get(key), ...patch }
  states.set(key, next)
  return next
}

/** Looks up (once per visit) whether a public link already exists, so share clicks need no network round trip. */
export function warmPublicShare(username: string, year: number): Promise<ShareState> {
  const key = keyOf(username, year)
  const known = states.get(key)
  if (known) return Promise.resolve(known)
  if (!getAuthConfig()) return Promise.resolve(remember(username, year, {}))
  let pending = inflight.get(key)
  if (!pending) {
    pending = readShare(username, year)
      .then((snapshot) =>
        remember(username, year, {
          url: snapshot ? publicShareHref(username, year) : null,
          fingerprint: snapshot ? fingerprintOf(snapshot) : null,
        }),
      )
      .finally(() => inflight.delete(key))
    inflight.set(key, pending)
  }
  return pending
}

/** The public link if this visit already knows one; synchronous so share handlers keep their user gesture. */
export function knownPublicShareLink(username: string, year: number): string | null {
  return states.get(keyOf(username, year))?.url ?? null
}

async function upload(stats: WrappedStats, snapshot: PublicWrappedSnapshot): Promise<string> {
  const token = getBoostToken()
  if (!token) throw new Error('Your GitHub sign-in expired. Sign in again to publish.')
  const response = await request(endpoint(stats.username, stats.year), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(snapshot),
  })
  if (!response.ok) throw new Error('Could not publish your Wrapped. Please try again.')
  const url = publicShareHref(stats.username, stats.year)
  remember(stats.username, stats.year, { url, fingerprint: fingerprintOf(snapshot), declined: false })
  return url
}

export const PUBLISH_CONSENT = (year: number) =>
  `Publish your ${year} Wrapped? Anyone with the link can see your public profile name, a few public activity totals, top languages, and a short animated recap. Private Boost data and local Copilot imports are excluded. You can unpublish this link later.`

/** Publishes only for the signed-in GitHub owner; asks for consent only when no snapshot exists yet. */
export async function publishPublicShare(stats: WrappedStats, confirmFirst = true): Promise<string | null> {
  if (!canPublishPublicShare(stats.username)) return null
  const current = await warmPublicShare(stats.username, stats.year)
  if (!current.url && confirmFirst && !window.confirm(PUBLISH_CONSENT(stats.year))) {
    remember(stats.username, stats.year, { declined: true })
    return null
  }
  return upload(stats, publicSnapshotFor(stats))
}

export async function unpublishPublicShare(username: string, year: number): Promise<void> {
  const token = getBoostToken()
  if (!canPublishPublicShare(username) || !token) throw new Error('Sign in to the GitHub account that owns this Wrapped.')
  const response = await request(endpoint(username, year), {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!response.ok && response.status !== 404) throw new Error('Could not unpublish this Wrapped. Please try again.')
  remember(username, year, { url: null, fingerprint: null, declined: true })
}

export async function fetchPublicShare(username: string, year: number): Promise<PublicWrappedSnapshot | null> {
  return readShare(username, year)
}

/**
 * Picks the link a share action should use. Never fails just because a public link can't be made:
 * it falls back to the regular results link (null) so images and posts can still be shared.
 * - Already published: returns the public link at once and refreshes the snapshot in the background if it changed.
 * - Owner, not yet published: asks once per visit, then publishes.
 * - Private-inclusive results are never uploaded; an earlier public link is still reused.
 */
export async function prepareWrappedShare(stats: WrappedStats): Promise<string | null> {
  if (!getAuthConfig()) return null
  let state: ShareState
  try {
    state = await warmPublicShare(stats.username, stats.year)
  } catch {
    return null
  }
  if (!canPublishPublicShare(stats.username)) return state.url
  let snapshot: PublicWrappedSnapshot
  try {
    snapshot = publicSnapshotFor(stats)
  } catch {
    return state.url
  }
  if (state.url) {
    if (state.fingerprint !== fingerprintOf(snapshot)) void upload(stats, snapshot).catch(() => undefined)
    return state.url
  }
  if (state.declined) return null
  if (!window.confirm(PUBLISH_CONSENT(stats.year))) {
    remember(stats.username, stats.year, { declined: true })
    return null
  }
  return upload(stats, snapshot)
}

/** True when this result may be published (owner signed in, public-only data). */
export function canPublishSnapshot(stats: WrappedStats): boolean {
  if (!getAuthConfig() || !canPublishPublicShare(stats.username)) return false
  try {
    publicSnapshotFor(stats)
    return true
  } catch {
    return false
  }
}
