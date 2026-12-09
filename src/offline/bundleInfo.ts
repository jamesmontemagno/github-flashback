/** Small helpers the page can use without loading the ZIP builder (fflate stays in the lazy pack chunk). */
import type { VideoAspectId } from '../render/types.ts'
import { getPrepared, videoKey, type PreparedVideo } from '../share/exportStore.ts'
import type { WrappedStats } from '../stats/types.ts'

/** The video the studio and the share panel prefer to hand out first. */
const videoOrder: VideoAspectId[] = ['vertical', 'square', 'landscape']

export const offlineFileName = (stats: Pick<WrappedStats, 'year' | 'username'>): string =>
  `github-unwrapped-${stats.year}-${stats.username.toLowerCase().replace(/[^a-z0-9-]+/g, '-')}-offline.zip`

/** A video rendered earlier in this session, if any. Never starts a render. */
export function findRenderedVideo(stats: Pick<WrappedStats, 'year' | 'username'>): PreparedVideo | undefined {
  for (const aspect of videoOrder) {
    const found = getPrepared(videoKey(stats.username, stats.year, aspect))
    if (found) return found
  }
  return undefined
}
