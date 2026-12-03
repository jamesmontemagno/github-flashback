import { PNG } from 'pngjs'
import { describe, expect, it } from 'vitest'
import { encodePng } from './png.ts'

async function roundTrip(width: number, height: number, fill: (x: number, y: number) => [number, number, number, number]): Promise<{ src: Uint8ClampedArray; out: Uint8Array; hasAlpha: boolean; blobType: string }> {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data.set(fill(x, y), (y * width + x) * 4)
  }
  const blob = await encodePng({ data, width, height })
  const png = PNG.sync.read(Buffer.from(await blob.arrayBuffer()))
  return { src: data, out: new Uint8Array(png.data), hasAlpha: png.alpha, blobType: blob.type }
}

describe('encodePng', () => {
  it('losslessly round-trips an opaque gradient with noise', async () => {
    let seed = 7
    const rnd = (): number => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32) * 3
    const r = await roundTrip(67, 41, (x, y) => [x * 3, y * 5, (x * y) & 255, 255].map((v, i) => (i < 3 ? Math.min(255, Math.floor(v + rnd())) : v)) as [number, number, number, number])
    expect(r.blobType).toBe('image/png')
    expect(Array.from(r.out)).toEqual(Array.from(r.src))
  })

  it('keeps the alpha channel when any pixel is translucent', async () => {
    const r = await roundTrip(9, 9, (x, y) => [x * 20, y * 20, 128, x === 4 && y === 4 ? 100 : 255])
    expect(r.hasAlpha).toBe(true)
    expect(Array.from(r.out)).toEqual(Array.from(r.src))
  })
})
