/** Tiny in-memory store for exported videos so the studio and the share panel can hand a prepared file to each other. */
import type { VideoAspectId } from '../render/types.ts'

export interface PreparedVideo {
  blob: Blob
  fileName: string
  aspect: VideoAspectId
  /** Who produced it; the share panel says "ready from the studio" for 'studio'. */
  source?: 'studio' | 'share'
}

/**
 * `flavor` keeps videos made from different data apart: '' is the public-data video, 'local' also carries the visitor's
 * own Copilot export, 'copilot' is the Copilot-only video. The offline ZIP only ever picks up the public one.
 */
export type VideoFlavor = '' | 'local' | 'copilot'

/** The flavor of the main video for these stats: it carries Copilot scenes only when an export is blended in. */
export const mainFlavor = (stats: { localCopilot?: unknown }): VideoFlavor => (stats.localCopilot ? 'local' : '')

export const videoKey = (username: string, year: number, aspect: VideoAspectId, flavor: VideoFlavor = ''): string =>
  `${username.toLowerCase()}:${year}:${aspect}${flavor ? `:${flavor}` : ''}`

const items = new Map<string, PreparedVideo>()
const urls = new Map<string, string>()
const listeners = new Set<() => void>()
let version = 0

function revoke(key: string): void {
  const url = urls.get(key)
  if (url) URL.revokeObjectURL(url)
  urls.delete(key)
}

function emit(): void {
  version++
  for (const fn of [...listeners]) fn()
}

export function getPrepared(key: string): PreparedVideo | undefined {
  return items.get(key)
}

export function setPrepared(key: string, video: PreparedVideo): void {
  revoke(key)
  items.set(key, video)
  emit()
}

/** Object URL for previewing/downloading; created on demand and revoked when the entry is replaced or cleared. */
export function urlFor(key: string): string | undefined {
  const video = items.get(key)
  if (!video) return undefined
  let url = urls.get(key)
  if (!url) {
    url = URL.createObjectURL(video.blob)
    urls.set(key, url)
  }
  return url
}

export function subscribe(fn: () => void): () => void {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

/** Monotonic counter for `useSyncExternalStore`. */
export function getVersion(): number {
  return version
}

/** Revokes cached object URLs without dropping the videos (they are re-created on demand). */
export function releaseUrls(): void {
  for (const k of [...urls.keys()]) revoke(k)
}

/** Drops one entry, or everything when no key is given. */
export function clear(key?: string): void {
  if (key === undefined) {
    for (const k of [...urls.keys()]) revoke(k)
    if (items.size === 0) return
    items.clear()
  } else {
    if (!items.has(key)) return
    revoke(key)
    items.delete(key)
  }
  emit()
}
