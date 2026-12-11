import { type ImageSizeId, type ThemeId, createSurface, defaultCardTheme, imageSizes, loadFonts, makeLayout, surfaceEnv } from '../render/index.ts'
import { stampDateFor } from '../render/flashback.ts'
import type { WrappedStats } from '../stats/types.ts'
import { prepareCardAssets } from './assets.ts'
import { altFor, getCard, resolveTheme } from './registry.ts'
import { type PaintedCard, cardBlob, withThemeFx } from './themeFx.ts'
import type { CardKind } from './types.ts'

export interface RenderCardOptions {
  kind: CardKind
  size: ImageSizeId
  theme?: ThemeId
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

function paint(opts: RenderCardOptions, scale: number, dom: boolean): PaintedCard {
  const def = getCard(opts.kind)
  const { width, height } = imageSizes[opts.size]
  const surface = createSurface(width, height, { dpr: scale, opaque: true, dom })
  // The theme is resolved first, so a card that forces its own look (Copilot's pearl) never inherits another fx.
  const env = surfaceEnv(surface, resolveTheme(def, opts.theme ?? defaultCardTheme, opts.stats))
  def.draw(env, opts.stats, makeLayout(env.size))
  return withThemeFx(surface.canvas, env, [opts.stats.username, opts.stats.year, def.kind], {
    date: stampDateFor(opts.stats.year, opts.stats.generatedAt),
  })
}

/** Async prep (fonts, avatar) first; drawing itself is synchronous. */
export async function renderCard(opts: RenderCardOptions): Promise<RenderedCard> {
  await Promise.all([loadFonts(), prepareCardAssets(opts.stats)])
  const scale = opts.scale && opts.scale > 0 ? opts.scale : 1
  const shown = paint(opts, scale, opts.dom ?? false)
  // A themed canvas gets its overlay now; its PNG repaints a clean copy so the overlay is not denoised away.
  shown.applyFx()
  const { width, height } = imageSizes[opts.size]
  return {
    canvas: shown.canvas,
    width,
    height,
    alt: altFor(opts.kind, opts.stats),
    blob: cardBlob(shown, scale, () => paint(opts, 1, false)),
  }
}
