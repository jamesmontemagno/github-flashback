import { getAuthConfig, getPublicBrokerUrl } from '../auth/config.ts'
import { getBoostToken } from '../boost/tokenStore.ts'

export type ActivityKind = 'wrapped' | 'compare' | 'repo' | 'shared'
export type ActivityCounts = Record<ActivityKind, number>

let counts: ActivityCounts | null = null
let expiresAt = 0
let revision = 0
let pending: Promise<ActivityCounts | null> | null = null
const listeners = new Set<() => void>()
const CACHE_MS = 5 * 60_000
export const ACTIVITY_COUNTS_STORAGE_KEY = 'wrapped:activity-counts:v1'

const notify = () => listeners.forEach((listener) => listener())

export const getActivityCounts = (): ActivityCounts | null => counts
export function subscribeActivityCounts(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function updateKnownActivityCount(kind: ActivityKind, count: number): void {
  if (!Number.isSafeInteger(count) || count < 0) return
  revision++
  const brokerUrl = getPublicBrokerUrl()
  if (!counts && brokerUrl) restoreActivityCounts(brokerUrl, false)
  if (!counts) {
    expiresAt = 0
    if (pending) void pending.finally(() => void loadActivityCounts())
    else void loadActivityCounts()
    return
  }
  counts = { ...counts, [kind]: Math.max(counts[kind], count) }
  expiresAt = Date.now() + CACHE_MS
  saveActivityCounts()
  notify()
}

function saveActivityCounts(): void {
  try {
    window.localStorage.setItem(ACTIVITY_COUNTS_STORAGE_KEY, JSON.stringify({
      brokerUrl: getPublicBrokerUrl(),
      counts,
      expiresAt,
    }))
  } catch {
    // Like report caching, blocked or full browser storage leaves the in-memory cache available.
  }
}

function restoreActivityCounts(brokerUrl: string, notifyListeners = true): void {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(ACTIVITY_COUNTS_STORAGE_KEY) ?? 'null')
    if (typeof saved !== 'object' || saved === null) return
    if (!('brokerUrl' in saved) || saved.brokerUrl !== brokerUrl) return
    if (!('counts' in saved) || !validCounts(saved.counts)) return
    if (!('expiresAt' in saved) || typeof saved.expiresAt !== 'number') return
    const remaining = saved.expiresAt - Date.now()
    if (!Number.isFinite(remaining) || remaining <= 0 || remaining > CACHE_MS) return
    counts = saved.counts
    expiresAt = saved.expiresAt
    if (notifyListeners) notify()
  } catch {
    // Invalid or unavailable storage is a cache miss; the public API remains the source of truth.
  }
}

function validCounts(value: unknown): value is ActivityCounts {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  return ['wrapped', 'compare', 'repo', 'shared'].every(
    (key) => typeof record[key] === 'number' && Number.isSafeInteger(record[key]) && (record[key] as number) >= 0,
  )
}

export function loadActivityCounts(): Promise<ActivityCounts | null> {
  const brokerUrl = getPublicBrokerUrl()
  if (!brokerUrl) return Promise.resolve(null)
  if (!counts) restoreActivityCounts(brokerUrl)
  if (counts && Date.now() < expiresAt) return Promise.resolve(counts)
  if (pending) return pending
  const atRevision = revision
  pending = fetch(`${brokerUrl}/api/stats`, { credentials: 'omit', referrerPolicy: 'no-referrer', headers: { Accept: 'application/json' } })
    .then(async (response) => {
      if (!response.ok) return null
      const body: unknown = await response.json()
      return validCounts(body) ? body : null
    })
    .then((next) => {
      if (next && revision === atRevision) {
        counts = next
        expiresAt = Date.now() + CACHE_MS
        saveActivityCounts()
        notify()
      }
      return counts
    })
    .catch(() => counts)
    .finally(() => {
      pending = null
    })
  return pending
}

/** Best-effort; report generation must never depend on the counter service. */
export async function recordActivity(kind: Exclude<ActivityKind, 'shared'>, expectedToken: string): Promise<void> {
  const config = getAuthConfig()
  if (!config || !expectedToken || getBoostToken() !== expectedToken) return
  try {
    const response = await fetch(`${config.brokerUrl}/api/stats/${kind}`, {
      method: 'POST',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: { Accept: 'application/json', Authorization: `Bearer ${expectedToken}` },
    })
    if (!response.ok || getBoostToken() !== expectedToken) return
    const body: unknown = await response.json()
    if (typeof body !== 'object' || body === null || !('count' in body)) return
    const count = body.count
    if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) return
    updateKnownActivityCount(kind, count)
  } catch {
    // Counter updates are deliberately non-blocking and are never retried after an ambiguous response.
  }
}

export function resetActivityCountsForTests(): void {
  counts = null
  expiresAt = 0
  revision++
  pending = null
  listeners.clear()
}
