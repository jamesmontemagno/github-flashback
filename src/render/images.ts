/** Cached image loading that keeps canvases untainted, plus cover/contain drawing helpers. */
import type { Ctx2D } from './types.ts'

export type ImageSource = ImageBitmap | HTMLImageElement

export interface LoadImageOptions {
  /** Set 'anonymous' for cross-origin images you will draw to a canvas you later export (avoids tainting). */
  crossOrigin?: 'anonymous' | 'use-credentials'
}

const cache = new Map<string, Promise<ImageSource>>()

function loadViaElement(url: string, crossOrigin?: string): Promise<ImageSource> {
  return new Promise<ImageSource>((resolve, reject) => {
    const img = new Image()
    if (crossOrigin) img.crossOrigin = crossOrigin
    img.decoding = 'async'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`loadImage: failed to load ${url}`))
    img.src = url
  })
}

async function loadViaFetch(url: string, crossOrigin?: string): Promise<ImageSource> {
  const res = await fetch(url, { mode: crossOrigin ? 'cors' : 'same-origin' })
  if (!res.ok) throw new Error(`loadImage: ${res.status} for ${url}`)
  return createImageBitmap(await res.blob())
}

/**
 * Loads an image once and caches the promise (same URL + crossOrigin = same object). Uses `<img>` in a window and
 * fetch + createImageBitmap in workers. Rejections are NOT cached, so a later call can retry.
 */
export function loadImage(url: string, opts: LoadImageOptions = {}): Promise<ImageSource> {
  const key = `${opts.crossOrigin ?? ''}|${url}`
  const hit = cache.get(key)
  if (hit) return hit
  const p = typeof Image === 'undefined' ? loadViaFetch(url, opts.crossOrigin) : loadViaElement(url, opts.crossOrigin)
  cache.set(key, p)
  p.catch(() => cache.delete(key))
  return p
}

/** Drops every cached image (tests / memory pressure). */
export function clearImageCache(): void {
  cache.clear()
}

/** Intrinsic pixel size of a loaded image. */
export function imageSize(img: ImageSource): { width: number; height: number } {
  return 'naturalWidth' in img ? { width: img.naturalWidth || img.width, height: img.naturalHeight || img.height } : { width: img.width, height: img.height }
}

/** Draws `img` scaled to COVER the rect (centre-cropped, aspect preserved). */
export function drawImageCover(ctx: Ctx2D, img: ImageSource, x: number, y: number, w: number, h: number): void {
  const { width: iw, height: ih } = imageSize(img)
  if (!iw || !ih) return
  const scale = Math.max(w / iw, h / ih)
  const sw = w / scale
  const sh = h / scale
  ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h)
}

/** Draws `img` scaled to fit INSIDE the rect (letterboxed, aspect preserved), centred. Returns the drawn size. */
export function drawImageContain(ctx: Ctx2D, img: ImageSource, x: number, y: number, w: number, h: number): { w: number; h: number } {
  const { width: iw, height: ih } = imageSize(img)
  if (!iw || !ih) return { w: 0, h: 0 }
  const scale = Math.min(w / iw, h / ih)
  const dw = iw * scale
  const dh = ih * scale
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh)
  return { w: dw, h: dh }
}
