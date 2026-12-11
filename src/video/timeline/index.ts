/** Builds the playable/exportable Flashback video for a stats object. `renderFrame` is a pure function of `t`. */
import {
  type Theme,
  drawLockup,
  drawText,
  easeInOutCubic,
  fillRoundRect,
  loadAvatar,
  loadFonts,
  loadLogo,
  makeLayout,
  progress,
  themes,
  videoSizes,
  withAlpha,
} from '../../render/index.ts'
import type { Ctx2D, VideoAspectId } from '../../render/types.ts'
import { hashSeed } from '../../util/rng.ts'
import { appd } from '../../brand/colors.ts'
import type { WrappedStats } from '../../stats/types.ts'
import { VIDEO_FPS, type VideoProject } from '../types.ts'
import { TRANSITION, type SceneId, type VideoKind, buildCues, planScenes, resolveKind } from './cues.ts'
import { type Assets, SCENE_DRAW } from './scenes.ts'
import { createScrubber, drawVideoHud, scrubAt } from './tape.ts'

export { TRANSITION, buildCues, hasScene, planScenes, resolveKind, sceneLength } from './cues.ts'
export type { SceneId, VideoKind } from './cues.ts'

export interface BuildOptions {
  aspect: VideoAspectId
  theme?: Theme
  /** `copilot` builds the short Copilot-only cut when the stats carry an export; otherwise it is the full year. */
  kind?: VideoKind
}

/** Canvas counterpart of the neutral Primer page theme; color is reserved for small artwork accents. */
export const campaignVideoTheme: Theme = {
  ...themes.dark,
  bg: appd.ink,
  text: appd.canvasLight,
  textMuted: appd.mutedDark,
  card: appd.panelDark,
  cardBorder: appd.dividerDark,
  accent: appd.canvasLight,
  accentSoft: appd.mutedDark,
  glows: [],
  gradient: null,
}

export function buildVideoProject(stats: WrappedStats, opts: BuildOptions): VideoProject {
  const size = videoSizes[opts.aspect]
  const dims = { width: size.width, height: size.height }
  const kind = resolveKind(stats, opts.kind)
  const baseTheme = opts.theme ?? campaignVideoTheme
  const { scenes, duration } = planScenes(stats, kind, opts.aspect)
  const cues = buildCues(stats, scenes)
  const seed = hashSeed(`${stats.username}:${stats.year}`)
  const layout = makeLayout(dims)
  const assets: Assets = { avatar: null }
  const boundaries = scenes.slice(1).map((s) => s.start)
  const scrub = createScrubber(dims, seed, layout.s)

  async function preload(): Promise<void> {
    await Promise.allSettled([
      loadFonts(),
      loadLogo(),
      loadAvatar(stats.profile.avatarUrl, { size: 320 }).then((img) => {
        assets.avatar = img
      }),
    ])
  }

  function renderFrame(ctx: Ctx2D, t: number): void {
    const tt = Math.max(0, Math.min(duration, t))
    ctx.save()
    ctx.globalAlpha = 1
    ctx.fillStyle = baseTheme.bg
    ctx.fillRect(0, 0, dims.width, dims.height)

    const half = TRANSITION / 2
    scenes.forEach((scene, i) => {
      const first = i === 0
      const last = i === scenes.length - 1
      const a0 = first ? 1 : easeInOutCubic(progress(tt, scene.start - half, scene.start + half))
      const a1 = last ? 1 : 1 - easeInOutCubic(progress(tt, scene.end - half, scene.end + half))
      const alpha = Math.min(a0, a1)
      if (alpha <= 0.001) return
      const id = scene.id as SceneId
      const theme = baseTheme
      const env = { ctx, size: dims, theme, dpr: 1 }
      ctx.save()
      ctx.globalAlpha = alpha
      const lift = (1 - a0) * layout.s(26) - (1 - a1) * layout.s(26)
      ctx.translate(0, lift)
      SCENE_DRAW[id]({ env, L: layout, stats, lt: tt - scene.start, dur: scene.end - scene.start, seed, assets, baseTheme, kind })
      ctx.restore()
    })

    const scrubbing = scrubAt(tt, boundaries)
    if (scrubbing) scrub(ctx, baseTheme, scrubbing, tt)

    const env = { ctx, theme: baseTheme }
    drawLockup(env, layout.safe.x, layout.safe.y, layout.s(32))
    drawText(env, kind === 'copilot' ? 'AI usage' : 'Year in review', layout.safe.x + layout.safe.w, layout.safe.y + layout.s(24), {
      size: layout.s(28), weight: 500, color: baseTheme.textMuted, align: 'right',
    })
    drawVideoHud(ctx, baseTheme, layout, tt, duration, VIDEO_FPS)

    const p = duration > 0 ? tt / duration : 0
    const h = layout.s(6)
    ctx.fillStyle = withAlpha(baseTheme.text, 0.12)
    ctx.fillRect(0, 0, dims.width, h)
    fillRoundRect(ctx, { x: 0, y: 0, w: Math.max(h, dims.width * p), h }, 0, baseTheme.accent)
    ctx.restore()
  }

  return { aspect: opts.aspect, size: dims, duration, fps: VIDEO_FPS, scenes, cues, seed, musicStyle: stats.archetype?.id, preload, renderFrame }
}


