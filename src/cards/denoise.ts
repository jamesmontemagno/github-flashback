/**
 * Removes the per-pixel dither the browser adds to canvas gradients, but only in smooth regions (backgrounds, glows,
 * panels). Edges, text, and artwork are left untouched. This makes exported PNGs far smaller without visible banding.
 */
export function denoiseSmoothRegions(canvas: HTMLCanvasElement | OffscreenCanvas): void {
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null
  if (!ctx) return
  const w = canvas.width
  const h = canvas.height
  const img = ctx.getImageData(0, 0, w, h)
  const src = img.data
  const n = w * h
  const smooth = new Uint8Array(n)
  const limit = 8
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4
      let ok = 1
      for (let dy = -1; dy <= 1 && ok; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const j = i + (dy * w + dx) * 4
          if (Math.abs((src[j] ?? 0) - (src[i] ?? 0)) > limit || Math.abs((src[j + 1] ?? 0) - (src[i + 1] ?? 0)) > limit || Math.abs((src[j + 2] ?? 0) - (src[i + 2] ?? 0)) > limit) {
            ok = 0
            break
          }
        }
      }
      smooth[y * w + x] = ok
    }
  }
  const radius = 3
  // erode the mask so the blur never reaches across an edge
  const eroded = new Uint8Array(n)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let ok = 1
      for (let d = -radius; d <= radius; d++) {
        const xx = x + d
        if (xx < 0 || xx >= w || !smooth[y * w + xx]) {
          ok = 0
          break
        }
      }
      eroded[y * w + x] = ok
    }
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      let ok = eroded[y * w + x] ?? 0
      for (let d = -radius; d <= radius && ok; d++) {
        const yy = y + d
        if (yy < 0 || yy >= h || !eroded[yy * w + x]) ok = 0
      }
      smooth[y * w + x] = ok
    }
  }
  const tmp = new Float32Array(n * 3)
  // horizontal box blur
  for (let y = 0; y < h; y++) {
    for (let c = 0; c < 3; c++) {
      let sum = 0
      let count = 0
      const row = y * w
      for (let x = -radius; x < w; x++) {
        const add = x + radius
        if (add < w) {
          sum += src[(row + add) * 4 + c] ?? 0
          count++
        }
        const drop = x - radius - 1
        if (drop >= 0) {
          sum -= src[(row + drop) * 4 + c] ?? 0
          count--
        }
        if (x >= 0) tmp[(row + x) * 3 + c] = sum / count
      }
    }
  }
  // vertical box blur, applied only where the pixel and its surroundings are smooth
  for (let x = 0; x < w; x++) {
    for (let c = 0; c < 3; c++) {
      let sum = 0
      let count = 0
      for (let y = -radius; y < h; y++) {
        const add = y + radius
        if (add < h) {
          sum += tmp[(add * w + x) * 3 + c] ?? 0
          count++
        }
        const drop = y - radius - 1
        if (drop >= 0) {
          sum -= tmp[(drop * w + x) * 3 + c] ?? 0
          count--
        }
        if (y >= 0 && smooth[y * w + x]) src[(y * w + x) * 4 + c] = Math.round(sum / count)
      }
    }
  }
  ctx.putImageData(img, 0, 0)
}
