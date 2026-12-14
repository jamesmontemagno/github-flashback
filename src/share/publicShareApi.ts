import { getAuthConfig } from '../auth/config.ts'
import { getBoostToken, getTokenLogin, getTokenSource } from '../boost/tokenStore.ts'
import type { WrappedStats } from '../stats/types.ts'
import { routeHref } from '../app/router.ts'
import { getFastPref } from '../app/speedPref.ts'
import { brandConfig } from '../brand/brand.config.ts'
import { updateKnownActivityCount } from '../stats/activityApi.ts'
import { isPublicSharingEnabled, setPublicShareBrokerDisabled } from './config.ts'
import { isPrivateInclusive, isPublicWrappedSnapshot, publicSnapshotFor, type PublicWrappedSnapshot } from './publicSnapshot.ts'

interface ShareState {
  /** Public link when a snapshot is live, otherwise null. */
  url: string | null
  /** Content fingerprint of the live snapshot, so unchanged results are not re-uploaded. */
  fingerprint: string | null
  /** The owner said no to publishing during this visit; do not ask again on every click. */
  declined: boolean
}

/** What a running publish is doing right now, so the UI can show more than a spinner. */
export interface PublishProgress {
  label: string
  done: number
  total: number
}

let publishProgress: PublishProgress | null = null
const progressListeners = new Set<() => void>()
function setPublishProgress(next: PublishProgress | null): void {
  publishProgress = next
  progressListeners.forEach((listener) => listener())
}
export const getPublishProgress = (): PublishProgress | null => publishProgress
export function subscribePublishProgress(listener: () => void): () => void {
  progressListeners.add(listener)
  return () => progressListeners.delete(listener)
}

const states = new Map<string, ShareState>()
const inflight = new Map<string, Promise<ShareState>>()
const keyOf = (username: string, year: number) => `${username.toLowerCase()}:${year}`
const fingerprintOf = (snapshot: PublicWrappedSnapshot) => {
  if (snapshot.schemaVersion === 1) {
    const { generatedAt: _generatedAt, ...rest } = snapshot
    return JSON.stringify(rest)
  }
  const { generatedAt: _statsGeneratedAt, ...stats } = snapshot.stats
  return JSON.stringify({ username: snapshot.username, year: snapshot.year, stats })
}

/**
 * Never upload viewer-specific calendars. Collect the public copy with the same request budget, public-only
 * searches, and the signed-out graph.
 */
async function publicSnapshotOf(stats: WrappedStats): Promise<PublicWrappedSnapshot> {
  if (!isPrivateInclusive(stats)) return publicSnapshotFor(stats)
  setPublishProgress({ label: 'Collecting your public-only activity…', done: 0, total: 1 })
  const { runPipeline } = await import('../app/pipeline.ts')
  const publicStats = await runPipeline({
    username: stats.username,
    year: stats.year,
    signal: new AbortController().signal,
    // One extra step for the upload that follows.
    onProgress: (step) => setPublishProgress({ label: step.label, done: step.done, total: step.total + 1 }),
    boost: true,
    fast: getFastPref(),
    includePrivate: false,
    forPublicShare: true,
  })
  if (isPrivateInclusive(publicStats)) throw new Error('Could not make a public-only copy of your Flashback.')
  const collected = publishProgress?.total ?? 1
  setPublishProgress({ label: 'Publishing your public link…', done: collected - 1, total: collected })
  return publicSnapshotFor(publicStats)
}

/** Test hook: forget cached publish state between cases. */
export function resetPublicShareCacheForTests(): void {
  setPublishProgress(null)
  states.clear()
  inflight.clear()
}

function endpoint(username: string, year: number): string {
  const config = getAuthConfig()
  if (!config) throw new Error('Public sharing is not configured for this site.')
  return `${config.brokerUrl}/api/shares/${encodeURIComponent(username)}/${year}`
}

export function publicShareHref(username: string, year: number): string {
  return brandConfig.siteUrl + routeHref({ name: 'shared', username, year })
}

export function canPublishPublicShare(username: string): boolean {
  return isPublicSharingEnabled() && getTokenSource() === 'github' && getTokenLogin()?.toLowerCase() === username.toLowerCase() && getBoostToken() !== null
}

async function request(url: string, init?: RequestInit): Promise<Response> {
  if (!isPublicSharingEnabled()) throw new Error('Public snapshot links are disabled.')
  const response = await fetch(url, {
    ...init,
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    headers: { Accept: 'application/json', ...init?.headers },
  })
  if (response.status === 404) {
    const body: unknown = await response.json().catch(() => null)
    if (body && typeof body === 'object' && 'error' in body && body.error === 'public_sharing_disabled') {
      setPublicShareBrokerDisabled(true)
      throw new Error('Public snapshot links are disabled.')
    }
  }
  return response
}

async function readShare(username: string, year: number): Promise<PublicWrappedSnapshot | null> {
  const response = await request(endpoint(username, year))
  if (response.status === 404) return null
  if (!response.ok) throw new Error('Could not check the public share link.')
  const body: unknown = await response.json()
  if (!isPublicWrappedSnapshot(body)) throw new Error('This public Flashback could not be read.')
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
  if (!isPublicSharingEnabled()) return Promise.resolve({ url: null, fingerprint: null, declined: false })
  const key = keyOf(username, year)
  const known = states.get(key)
  if (known) return Promise.resolve(known)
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
  if (!isPublicSharingEnabled()) return null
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
  if (!response.ok) throw new Error('Could not publish your Flashback. Please try again.')
  const result: unknown = await response.json().catch(() => null)
  if (
    typeof result === 'object' &&
    result !== null &&
    'created' in result &&
    result.created === true &&
    'sharedCount' in result &&
    typeof result.sharedCount === 'number' &&
    Number.isSafeInteger(result.sharedCount) &&
    result.sharedCount >= 0
  ) {
    updateKnownActivityCount('shared', result.sharedCount)
  }
  const url = publicShareHref(stats.username, stats.year)
  remember(stats.username, stats.year, { url, fingerprint: fingerprintOf(snapshot), declined: false })
  return url
}

export const PUBLISH_CONSENT = (year: number) =>
  `Publish your ${year} Flashback? Anyone with the link can watch your full video and see your public stats. The calendar may include private contribution counts you show on your profile. Private repository details, Copilot billing, and local Copilot imports are left out. You can unpublish this link later.`

/** Publishes only for the signed-in GitHub owner; asks for consent only when no snapshot exists yet. */
export async function publishPublicShare(stats: WrappedStats, confirmFirst = true): Promise<string | null> {
  if (!canPublishPublicShare(stats.username)) return null
  const current = await warmPublicShare(stats.username, stats.year)
  if (!current.url && confirmFirst && !window.confirm(PUBLISH_CONSENT(stats.year))) {
    remember(stats.username, stats.year, { declined: true })
    return null
  }
  try {
    return await upload(stats, await publicSnapshotOf(stats))
  } finally {
    setPublishProgress(null)
  }
}

export async function unpublishPublicShare(username: string, year: number): Promise<void> {
  if (!isPublicSharingEnabled()) throw new Error('Public snapshot links are disabled.')
  const token = getBoostToken()
  if (!canPublishPublicShare(username) || !token) throw new Error('Sign in to the GitHub account that owns this Flashback.')
  const response = await request(endpoint(username, year), {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!response.ok && response.status !== 404) throw new Error('Could not unpublish this Flashback. Please try again.')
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
 * - Private-inclusive results are never uploaded as they are: a public-only copy is collected and published instead.
 *   An existing link is reused without that slower refresh.
 */
export async function prepareWrappedShare(stats: WrappedStats): Promise<string | null> {
  if (!isPublicSharingEnabled()) return null
  let state: ShareState
  try {
    state = await warmPublicShare(stats.username, stats.year)
  } catch {
    return null
  }
  if (!isPublicSharingEnabled()) return null
  if (!canPublishPublicShare(stats.username)) return state.url
  if (state.url) {
    if (!isPrivateInclusive(stats)) {
      try {
        const snapshot = publicSnapshotFor(stats)
        if (state.fingerprint !== fingerprintOf(snapshot)) void upload(stats, snapshot).catch(() => undefined)
      } catch {
        /* keep the existing link */
      }
    }
    return state.url
  }
  if (state.declined) return null
  if (!window.confirm(PUBLISH_CONSENT(stats.year))) {
    remember(stats.username, stats.year, { declined: true })
    return null
  }
  try {
    return await upload(stats, await publicSnapshotOf(stats))
  } catch {
    return null
  } finally {
    setPublishProgress(null)
  }
}

/** True when the signed-in owner may publish this result (private runs publish a public-only copy). */
export function canPublishSnapshot(stats: WrappedStats): boolean {
  return canPublishPublicShare(stats.username)
}
