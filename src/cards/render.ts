import { type ImageSizeId, type ThemeId, createSurface, imageSizes, loadFonts, makeLayout, surfaceEnv } from '../render/index.ts'
import type { WrappedStats } from '../stats/types.ts'
import { prepareCardAssets } from './assets.ts'
import { altFor, getCard, resolveTheme } from './registry.ts'
import { denoiseSmoothRegions } from './denoise.ts'
import { canvasToPng } from './png.ts'
import type { CardKind } from './types.ts'

export interface RenderCardOptions {
  kind: CardKind
  size: ImageSizeId
  theme: ThemeId
  stats: WrappedStats
  /** Output scale vs the exact `imageSizes` pixels (default 1). Use < 1 for previews. */
  scale?: number
  /** Return an HTMLCanvasElement (for display) instead of an OffscreenCanvas. */
  dom?: boolean
}

export interface RenderedCard {
  canvas: HTMLCanvasElement | OffscreenCanvas
  /** Always encodes the full-resolution (1x) PNG, even when this render was a preview. */
  blob(): Promise<Blob>
  alt: string
  width: number
  height: number
}

function paint(opts: RenderCardOptions, scale: number, dom: boolean): HTMLCanvasElement | OffscreenCanvas {
  const def = getCard(opts.kind)
  const { width, height } = imageSizes[opts.size]
  const surface = createSurface(width, height, { dpr: scale, opaque: true, dom })
  const env = surfaceEnv(surface, resolveTheme(def, opts.theme, opts.stats))
  def.draw(env, opts.stats, makeLayout(env.size))
  return surface.canvas
}

/** Async prep (fonts, avatar) first; drawing itself is synchronous. */
export async function renderCard(opts: RenderCardOptions): Promise<RenderedCard> {
  await Promise.all([loadFonts(), prepareCardAssets(opts.stats)])
  const scale = opts.scale && opts.scale > 0 ? opts.scale : 1
  const canvas = paint(opts, scale, opts.dom ?? false)
  const { width, height } = imageSizes[opts.size]
  return {
    canvas,
    width,
    height,
    alt: altFor(opts.kind, opts.stats),
    blob: async () => {
      if (scale === 1) {
        denoiseSmoothRegions(canvas)
        return canvasToPng(canvas)
      }
      const full = paint(opts, 1, false)
      denoiseSmoothRegions(full)
      return canvasToPng(full)
    },
  }
}
