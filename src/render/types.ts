/** Shared rendering contract: sizes + the one-function-per-surface API used by cards and video. */
import type { Theme } from './themes.ts'

export type ImageSizeId = 'landscape' | 'square' | 'portrait' | 'story'

export interface Size {
  width: number
  height: number
}

export const imageSizes: Record<ImageSizeId, Size & { label: string; note: string }> = {
  landscape: { width: 1200, height: 630, label: 'Landscape', note: 'X, LinkedIn, Open Graph' },
  square: { width: 1080, height: 1080, label: 'Square', note: 'Instagram, Mastodon, Threads' },
  portrait: { width: 1080, height: 1350, label: 'Portrait', note: 'Instagram, LinkedIn feed' },
  story: { width: 1080, height: 1920, label: 'Story', note: 'Stories, Reels, TikTok' },
}

export type VideoAspectId = 'vertical' | 'landscape' | 'square'

export const videoSizes: Record<VideoAspectId, Size & { label: string }> = {
  vertical: { width: 1080, height: 1920, label: '9:16 Vertical' },
  landscape: { width: 1920, height: 1080, label: '16:9 Landscape' },
  square: { width: 1080, height: 1080, label: '1:1 Square' },
}

/** Anything we can draw on: a visible canvas, OffscreenCanvas, or a test double. */
export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

export interface RenderEnv {
  ctx: Ctx2D
  size: Size
  theme: Theme
  /** Device pixel ratio multiplier already applied to ctx by the caller; renderers draw in `size` units. */
  dpr: number
}
