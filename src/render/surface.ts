/**
 * Drawing surfaces. `createSurface(w, h)` returns an OffscreenCanvas (or an HTMLCanvasElement when unavailable)
 * with a 2D context already scaled by `dpr`, so every renderer draws in logical size units.
 */
import type { Ctx2D, RenderEnv, Size } from './types.ts'
import type { Theme } from './themes.ts'

export type AnyCanvas = HTMLCanvasElement | OffscreenCanvas

export interface Surface {
  canvas: AnyCanvas
  ctx: Ctx2D
  /** Logical width: what renderers draw in. Backing store is `width * dpr` px. */
  width: number
  height: number
  dpr: number
}

export interface SurfaceOptions {
  /** Device pixel ratio (default 1). The context is pre-scaled so callers still draw in logical units. */
  dpr?: number
  /** Opaque backing store (default true when you will paint a full background: faster, no alpha blending). */
  opaque?: boolean
  /** Force an HTMLCanvasElement (e.g. to attach to the DOM). */
  dom?: boolean
  /** Keep a repeatedly sampled source on a stable raster backend. */
  willReadFrequently?: boolean
}

/** Creates a surface of `width x height` logical px. Context state: origin top-left, scaled by `dpr`. */
export function createSurface(width: number, height: number, opts: SurfaceOptions = {}): Surface {
  const dpr = opts.dpr && opts.dpr > 0 ? opts.dpr : 1
  const pw = Math.max(1, Math.round(width * dpr))
  const ph = Math.max(1, Math.round(height * dpr))
  const useDom = opts.dom === true || typeof OffscreenCanvas === 'undefined'
  const attrs: CanvasRenderingContext2DSettings = { alpha: opts.opaque !== true }
  if (opts.willReadFrequently) attrs.willReadFrequently = true
  let canvas: AnyCanvas
  let ctx: Ctx2D | null
  if (useDom) {
    if (typeof document === 'undefined') throw new Error('createSurface: no OffscreenCanvas or document available')
    const el = document.createElement('canvas')
    el.width = pw
    el.height = ph
    canvas = el
    ctx = el.getContext('2d', attrs)
  } else {
    const off = new OffscreenCanvas(pw, ph)
    canvas = off
    ctx = off.getContext('2d', attrs)
  }
  if (!ctx) throw new Error('createSurface: 2D context unavailable')
  ctx.scale(pw / width, ph / height)
  return { canvas, ctx, width, height, dpr }
}

/** `RenderEnv` for a surface and theme (the argument every primitive takes). */
export function surfaceEnv(surface: Pick<Surface, 'ctx' | 'width' | 'height' | 'dpr'>, theme: Theme): RenderEnv {
  const size: Size = { width: surface.width, height: surface.height }
  return { ctx: surface.ctx, size, theme, dpr: surface.dpr }
}

/** Encodes any canvas (DOM or Offscreen) to a Blob. `quality` applies to jpeg/webp (0..1). */
export function canvasToBlob(canvas: AnyCanvas, type = 'image/png', quality?: number): Promise<Blob> {
  if ('convertToBlob' in canvas) return canvas.convertToBlob({ type, quality })
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('canvasToBlob: encoding failed (tainted or empty canvas?)'))),
      type,
      quality,
    )
  })
}

/** Snapshots a canvas into an ImageBitmap (e.g. to cache a pre-rendered layer or feed a VideoFrame). */
export function canvasToImageBitmap(canvas: AnyCanvas): Promise<ImageBitmap> {
  return createImageBitmap(canvas)
}
