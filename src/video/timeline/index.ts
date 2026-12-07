/** Builds the playable/exportable Wrapped video for a stats object. `renderFrame` is a pure function of `t`. */
import {
  type Theme,
  drawBackground,
  createSurface,
  drawBrandHeader,
  drawGlow,
  easeInOutCubic,
  fillRoundRect,
  loadAvatar,
  loadFonts,
  loadLogo,
  loadMascot,
  makeLayout,
  progress,
  themeForAccent,
  themes,
  videoSizes,
  withAlpha,
} from '../../render/index.ts'
import type { Ctx2D, VideoAspectId } from '../../render/types.ts'
import { hashSeed } from '../../util/rng.ts'
import type { WrappedStats } from '../../stats/types.ts'
import { VIDEO_FPS, type VideoProject } from '../types.ts'
import { type SceneId, type VideoKind, buildCues, isCopilotScene, planScenes, resolveKind } from './cues.ts'
import { type Assets, SCENE_DRAW } from './scenes.ts'

export { buildCues, hasScene, planScenes, resolveKind, sceneLength } from './cues.ts'
export type { SceneId, VideoKind } from './cues.ts'

/** Total cross-dissolve centred on every scene boundary, in seconds. */
export const TRANSITION = 0.5

export interface BuildOptions {
  aspect: VideoAspectId
  theme?: Theme
  /** `copilot` builds the short Copilot-only cut when the stats carry an export; otherwise it is the full year. */
  kind?: VideoKind
}

/** Copilot chapters paint on the pearl theme, whatever the rest of the video uses. */
const isPearlScene = (id: string): boolean => id === 'copilot' || isCopilotScene(id)

export function buildVideoProject(stats: WrappedStats, opts: BuildOptions): VideoProject {
  const size = videoSizes[opts.aspect]
  const dims = { width: size.width, height: size.height }
  const kind = resolveKind(stats, opts.kind)
  const baseTheme = kind === 'copilot' ? themes.pearl : (opts.theme ?? themes.dark)
  const sceneTheme = (id: string): Theme => isPearlScene(id)
    ? themes.pearl
    : id === 'archetype' ? themeForAccent(stats.archetype.accent) : baseTheme
  const { scenes, duration } = planScenes(stats, kind, opts.aspect)
  const cues = buildCues(stats, scenes)
  const seed = hashSeed(`${stats.username}:${stats.year}`)
  const layout = makeLayout(dims)
  const assets: Assets = { avatar: null, collaborators: [], mascot: null }

  /** Static background layer (gradient, dot grid, vignette) cached per theme; only the drifting glows are painted live. */
  const bgCache = new Map<Theme, ReturnType<typeof createSurface>>()
  function paintBackground(ctx: Ctx2D, theme: Theme, t: number, dots: number, vignette: number, bgSeed: number): void {
    let layer = bgCache.get(theme)
    if (!layer) {
      layer = createSurface(dims.width, dims.height, { dpr: 1, opaque: true })
      drawBackground({ ctx: layer.ctx, size: dims, theme, dpr: 1 }, { glow: 0, grain: 0, dots, vignette, seed: bgSeed })
      bgCache.set(theme, layer)
    }
    ctx.drawImage(layer.canvas as CanvasImageSource, 0, 0, dims.width, dims.height)
    const short = Math.min(dims.width, dims.height)
    const env = { ctx, size: dims, theme, dpr: 1 }
    theme.glows.forEach((g, i) => {
      const phase = i * 2.1
      const dx = Math.sin(t * 0.21 + phase) * 0.03
      const dy = Math.cos(t * 0.17 + phase) * 0.03
      drawGlow(env, (g.x + dx) * dims.width, (g.y + dy) * dims.height, g.r * short, g.color, Math.min(1, g.alpha), 'cosine')
    })
  }

  async function preload(): Promise<void> {
    await Promise.allSettled([
      loadFonts(),
      loadLogo(),
      loadMascot('pearl').then((img) => {
        assets.mascot = img
      }),
      loadAvatar(stats.profile.avatarUrl, { size: 320 }).then((img) => {
        assets.avatar = img
      }),
      Promise.all(stats.collaborators.slice(0, 5).map((p) => loadAvatar(p.avatarUrl, { size: 160 }))).then((imgs) => {
        assets.collaborators = imgs
      }),
    ])
  }

  function renderFrame(ctx: Ctx2D, t: number): void {
    const tt = Math.max(0, Math.min(duration, t))
    ctx.save()
    ctx.globalAlpha = 1
    paintBackground(ctx, baseTheme, tt, 0.16, 0.5, seed)

    const half = TRANSITION / 2
    scenes.forEach((scene, i) => {
      const first = i === 0
      const last = i === scenes.length - 1
      const a0 = first ? 1 : easeInOutCubic(progress(tt, scene.start - half, scene.start + half))
      const a1 = last ? 1 : 1 - easeInOutCubic(progress(tt, scene.end - half, scene.end + half))
      const alpha = Math.min(a0, a1)
      if (alpha <= 0.001) return
      const id = scene.id as SceneId
      const theme = sceneTheme(id)
      const env = { ctx, size: dims, theme, dpr: 1 }
      ctx.save()
      ctx.globalAlpha = alpha
      if (theme !== baseTheme) paintBackground(ctx, theme, tt, 0.12, 0.3, seed + 3)
      const lift = (1 - a0) * layout.s(26) - (1 - a1) * layout.s(26)
      ctx.translate(0, lift)
      SCENE_DRAW[id]({ env, L: layout, stats, lt: tt - scene.start, dur: scene.end - scene.start, seed, assets, baseTheme, kind })
      ctx.restore()
    })

    const current = scenes.find((sc) => tt < sc.end) ?? scenes[scenes.length - 1]
    drawBrandHeader({ ctx, theme: current ? sceneTheme(current.id) : baseTheme }, layout, { label: String(stats.year) })

    const p = duration > 0 ? tt / duration : 0
    const h = layout.s(6)
    ctx.fillStyle = withAlpha(baseTheme.text, 0.12)
    ctx.fillRect(0, 0, dims.width, h)
    fillRoundRect(ctx, { x: 0, y: 0, w: Math.max(h, dims.width * p), h }, 0, baseTheme.accent)
    ctx.restore()
  }

  return { aspect: opts.aspect, size: dims, duration, fps: VIDEO_FPS, scenes, cues, seed, musicStyle: stats.archetype?.id, preload, renderFrame }
}


