import { getAuthConfig } from '../auth/config.ts'
import { getBoostToken, getTokenLogin, getTokenSource } from '../boost/tokenStore.ts'
import type { WrappedStats } from '../stats/types.ts'
import { routeHref } from '../app/router.ts'
import { publicSnapshotFor, type PublicWrappedSnapshot } from './publicSnapshot.ts'

function endpoint(username: string, year: number): string {
  const config = getAuthConfig()
  if (!config) throw new Error('Public sharing is not configured for this site.')
  return `${config.brokerUrl}/api/shares/${encodeURIComponent(username)}/${year}`
}

export function publicShareHref(username: string, year: number): string {
  const base = new URL(import.meta.env.BASE_URL, window.location.origin)
  return `${base.toString()}${routeHref({ name: 'shared', username, year })}`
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
  return (await response.json()) as PublicWrappedSnapshot
}

/** Publishes only for the signed-in GitHub owner; asks for consent only when no snapshot exists yet. */
export async function publishPublicShare(stats: WrappedStats, confirmFirst = true): Promise<string | null> {
  if (!canPublishPublicShare(stats.username)) return null
  const url = endpoint(stats.username, stats.year)
  const current = await readShare(stats.username, stats.year)
  if (!current && confirmFirst) {
    const allowed = window.confirm(
      `Publish your ${stats.year} Wrapped? Anyone with the link can see your public profile name, a few public activity totals, top languages, and a short animated recap. Private Boost data and local Copilot imports are excluded. You can unpublish this link later.`,
    )
    if (!allowed) return null
  }
  const token = getBoostToken()
  if (!token) throw new Error('Your GitHub sign-in expired. Sign in again to publish.')
  const snapshot = publicSnapshotFor(stats)
  const response = await request(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(snapshot),
  })
  if (!response.ok) throw new Error('Could not publish your Wrapped. Please try again.')
  return publicShareHref(stats.username, stats.year)
}

export async function unpublishPublicShare(username: string, year: number): Promise<void> {
  const token = getBoostToken()
  if (!canPublishPublicShare(username) || !token) throw new Error('Sign in to the GitHub account that owns this Wrapped.')
  const response = await request(endpoint(username, year), {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!response.ok && response.status !== 404) throw new Error('Could not unpublish this Wrapped. Please try again.')
}

export async function fetchPublicShare(username: string, year: number): Promise<PublicWrappedSnapshot | null> {
  return readShare(username, year)
}

/** Returns the public route when already published, publishes for the owner, or leaves the legacy link unchanged. */
export async function prepareWrappedShare(stats: WrappedStats): Promise<string | null> {
  if (!getAuthConfig()) return null
  if (canPublishPublicShare(stats.username)) {
    const published = await publishPublicShare(stats)
    if (!published) throw new Error('Sharing cancelled. This Wrapped has not been published.')
    return published
  }
  const existing = await readShare(stats.username, stats.year)
  return existing ? publicShareHref(stats.username, stats.year) : null
}
