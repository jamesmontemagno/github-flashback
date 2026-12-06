import { getAuthConfig } from '../auth/config.ts'
import { getBoostToken } from '../boost/tokenStore.ts'

export type ActivityKind = 'wrapped' | 'compare' | 'repo' | 'shared'
export type ActivityCounts = Record<ActivityKind, number>

let counts: ActivityCounts | null = null
let expiresAt = 0
let revision = 0
let pending: Promise<ActivityCounts | null> | null = null
const listeners = new Set<() => void>()
const CACHE_MS = 60_000

const notify = () => listeners.forEach((listener) => listener())

export const getActivityCounts = (): ActivityCounts | null => counts
export function subscribeActivityCounts(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function updateKnownActivityCount(kind: ActivityKind, count: number): void {
  if (!Number.isSafeInteger(count) || count < 0) return
  revision++
  if (!counts) {
    expiresAt = 0
    if (pending) void pending.finally(() => void loadActivityCounts())
    else void loadActivityCounts()
    return
  }
  counts = { ...counts, [kind]: Math.max(counts[kind], count) }
  expiresAt = Date.now() + CACHE_MS
  notify()
}

function validCounts(value: unknown): value is ActivityCounts {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  return ['wrapped', 'compare', 'repo', 'shared'].every(
    (key) => typeof record[key] === 'number' && Number.isSafeInteger(record[key]) && (record[key] as number) >= 0,
  )
}

function endpoint(): string | null {
  const config = getAuthConfig()
  return config ? `${config.brokerUrl}/api/stats` : null
}

export function loadActivityCounts(): Promise<ActivityCounts | null> {
  const url = endpoint()
  if (!url) return Promise.resolve(null)
  if (counts && Date.now() < expiresAt) return Promise.resolve(counts)
  if (pending) return pending
  const atRevision = revision
  pending = fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', headers: { Accept: 'application/json' } })
    .then(async (response) => {
      if (!response.ok) return null
      const body: unknown = await response.json()
      return validCounts(body) ? body : null
    })
    .then((next) => {
      if (next && revision === atRevision) {
        counts = next
        expiresAt = Date.now() + CACHE_MS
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
  const url = endpoint()
  if (!url || !expectedToken || getBoostToken() !== expectedToken) return
  try {
    const response = await fetch(`${url}/${kind}`, {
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
