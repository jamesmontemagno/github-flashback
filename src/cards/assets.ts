import { type ImageSource, loadAvatar, loadMascot } from '../render/index.ts'
import type { WrappedStats } from '../stats/types.ts'

/** Sync cache for images the draw functions need. Populated by `prepareCardAssets` before any drawing. */
const avatars = new Map<string, ImageSource | null>()
let pearlMascot: ImageSource | null = null
let mascotReady = false

export function cachedAvatar(url: string): ImageSource | null {
  return avatars.get(url) ?? null
}

export function cachedPearlMascot(): ImageSource | null {
  return pearlMascot
}

/** Loads the avatar (CORS-clean, null on failure) and the pearl mascot slot once. Never throws. */
export async function prepareCardAssets(stats: WrappedStats): Promise<void> {
  const url = stats.profile.avatarUrl
  const jobs: Promise<void>[] = []
  if (url && !avatars.has(url)) {
    jobs.push(
      loadAvatar(url, { size: 512 }).then(
        (img) => void avatars.set(url, img),
        () => void avatars.set(url, null),
      ),
    )
  }
  if (!mascotReady) {
    mascotReady = true
    jobs.push(
      loadMascot('pearl').then(
        (img) => void (pearlMascot = img),
        () => void (pearlMascot = null),
      ),
    )
  }
  await Promise.all(jobs)
}

/** Test/harness hook: forget cached avatars (e.g. to exercise the missing-avatar fallback). */
export function clearCardAssets(): void {
  avatars.clear()
}
