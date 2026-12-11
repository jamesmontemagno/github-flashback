/**
 * Shared PNG export path for every still card (profile, compare, repo): denoise the smooth areas first, THEN paint the
 * theme's Flashback overlay, because denoising would smooth the scanlines and grain away again.
 */
import type { DrawEnv } from '../render/env.ts'
import { drawThemeFxFrame, fxSeedFor, type ThemeFxOptions } from '../render/flashback.ts'
import type { Size } from '../render/types.ts'
import { denoiseSmoothRegions } from './denoise.ts'
import { canvasToPng } from './png.ts'

export interface PaintedCard {
  canvas: HTMLCanvasElement | OffscreenCanvas
  /** Paints the theme overlay onto `canvas`; a no-op for themes without `fx`. */
  applyFx: () => void
  /** True when `theme.fx` is set, i.e. the display canvas must not be denoised in place. */
  hasFx: boolean
}

/** Binds a finished card to its overlay. `seedParts` identify the card so each one gets its own fixed timecode. */
export function withThemeFx(
  canvas: PaintedCard['canvas'],
  env: DrawEnv & { size: Size },
  seedParts: (string | number)[],
  fx: ThemeFxOptions = {},
): PaintedCard {
  const seed = fxSeedFor(...seedParts)
  return { canvas, applyFx: () => drawThemeFxFrame(env, seed, fx), hasFx: env.theme.fx !== undefined }
}

/**
 * Returns the `blob()` of a rendered card. `shown` is what is on screen; `paintFull` repaints a clean 1x copy. Cards
 * without an overlay keep the original behaviour (denoise the 1x display canvas in place).
 */
export function cardBlob(shown: PaintedCard, scale: number, paintFull: () => PaintedCard): () => Promise<Blob> {
  return async () => {
    if (scale === 1 && !shown.hasFx) {
      denoiseSmoothRegions(shown.canvas)
      return canvasToPng(shown.canvas)
    }
    const full = paintFull()
    denoiseSmoothRegions(full.canvas)
    full.applyFx()
    return canvasToPng(full.canvas)
  }
}
