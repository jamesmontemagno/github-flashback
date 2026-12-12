import { type ImageSource, loadAvatar } from '../render/index.ts'
import { loadCopilotHead } from '../render/mascot.ts'
import type { WrappedStats } from '../stats/types.ts'

/** Sync cache for images the draw functions need. Populated by `prepareCardAssets` before any drawing. */
const avatars = new Map<string, ImageSource | null>()

export function cachedAvatar(url: string): ImageSource | null {
  return avatars.get(url) ?? null
}

/** Loads the avatar (CORS-clean, null on failure) and the Copilot head once. Never throws. */
export async function prepareCardAssets(stats: WrappedStats): Promise<void> {
  const url = stats.profile.avatarUrl
  const jobs: Promise<unknown>[] = [loadCopilotHead()]
  if (url && !avatars.has(url)) {
    jobs.push(
      loadAvatar(url, { size: 512 }).then(
        (img) => void avatars.set(url, img),
        () => void avatars.set(url, null),
      ),
    )
  }
  await Promise.all(jobs)
}

/** Test/harness hook: forget cached avatars (e.g. to exercise the missing-avatar fallback). */
export function clearCardAssets(): void {
  avatars.clear()
}
