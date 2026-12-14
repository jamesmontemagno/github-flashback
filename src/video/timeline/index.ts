/** Preview, still slides, and export all seek through the same drive. */
import { loadAvatar, loadFonts, loadLogo, videoSizes, weeklyContributions, type Theme, type VideoAspectId } from '../../render/index.ts'
import { loadCopilotHead } from '../../render/mascot.ts'
import { hashSeed } from '../../util/rng.ts'
import type { WrappedStats } from '../../stats/types.ts'
import { createDrive } from '../drive.ts'
import { profileRide } from '../ride.ts'
import { VIDEO_FPS, type VideoProject } from '../types.ts'
import { type VideoKind, buildCues, planScenes, resolveKind } from './cues.ts'
import { SCENE_DRAW } from './scenes.ts'

export { TRANSITION, buildCues, hasScene, planScenes, resolveKind, sceneLength } from './cues.ts'
export type { SceneId, VideoKind } from './cues.ts'

export interface BuildOptions {
  aspect: VideoAspectId
  theme?: Theme
  /** `copilot` builds the short Copilot-only cut when the stats carry an export; otherwise it is the full year. */
  kind?: VideoKind
}

export function buildVideoProject(stats: WrappedStats, opts: BuildOptions): VideoProject {
  const { width, height } = videoSizes[opts.aspect]
  const size = { width, height }
  const kind = resolveKind(stats, opts.kind)
  const { scenes, ids, duration } = planScenes(stats, kind, opts.aspect)
  const cues = buildCues(stats, scenes)
  const seed = hashSeed(`${stats.username}:${stats.year}`)
  const drive = createDrive({
    size,
    seed,
    scenes,
    ride: kind === 'main' ? profileRide(stats, seed) : undefined,
    year: stats.year,
    theme: opts.theme,
    cassette: `@${stats.username}`,
    label: `@${stats.username}  /  ${stats.year}${kind === 'copilot' ? '  /  AI usage' : ''}`,
  })
  const weekly = weeklyContributions(stats.calendar.days)
  let avatar: Awaited<ReturnType<typeof loadAvatar>> = null
  async function preload(): Promise<void> {
    const [image] = await Promise.all([
      loadAvatar(stats.profile.avatarUrl, { size: 320 }),
      loadFonts(),
      loadLogo(),
      ids.includes('copilot') ? loadCopilotHead() : null,
    ])
    avatar = image
  }
  return {
    aspect: opts.aspect,
    size,
    duration,
    fps: VIDEO_FPS,
    scenes,
    cues,
    seed,
    musicStyle: kind === 'copilot' ? 'afterglow' : stats.archetype?.id,
    preload,
    renderFrame: (ctx, t) => drive(ctx, t, (frame) => SCENE_DRAW[ids[frame.index]]({ ...frame, stats, weekly, avatar, kind })),
  }
}
