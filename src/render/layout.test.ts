import { describe, expect, it } from 'vitest'
import { gridRects, insetRect, isTall, makeLayout, orientation, rectBottom, rectRight, splitRect, unitOf } from './layout.ts'
import { imageSizes, videoSizes } from './types.ts'

const allSizes = [...Object.entries(imageSizes), ...Object.entries(videoSizes)].map(([id, s]) => [id, { width: s.width, height: s.height }] as const)

describe('layout', () => {
  it('classifies orientation for every format', () => {
    expect(orientation(imageSizes.landscape)).toBe('landscape')
    expect(orientation(imageSizes.square)).toBe('square')
    expect(orientation(imageSizes.portrait)).toBe('portrait')
    expect(orientation(imageSizes.story)).toBe('portrait')
    expect(orientation(videoSizes.landscape)).toBe('landscape')
    expect(orientation(videoSizes.vertical)).toBe('portrait')
    expect(orientation(videoSizes.square)).toBe('square')
  })

  it('u is the short side over 1080', () => {
    expect(unitOf({ width: 1200, height: 630 })).toBeCloseTo(630 / 1080)
    expect(unitOf({ width: 1920, height: 1080 })).toBe(1)
    expect(unitOf({ width: 1080, height: 1920 })).toBe(1)
  })

  it('only story-like formats are tall', () => {
    expect(isTall(imageSizes.story)).toBe(true)
    expect(isTall(videoSizes.vertical)).toBe(true)
    expect(isTall(imageSizes.portrait)).toBe(false)
    expect(isTall(imageSizes.square)).toBe(false)
    expect(isTall(imageSizes.landscape)).toBe(false)
  })

  it.each(allSizes)('%s: safe rect sits inside the canvas with positive area', (_id, size) => {
    const l = makeLayout(size)
    expect(l.safe.x).toBeGreaterThan(0)
    expect(l.safe.y).toBeGreaterThan(0)
    expect(rectRight(l.safe)).toBeLessThan(size.width)
    expect(rectBottom(l.safe)).toBeLessThan(size.height)
    expect(l.safe.w).toBeGreaterThan(0)
    expect(l.safe.h).toBeGreaterThan(0)
    expect(l.s(100)).toBeCloseTo(100 * l.u)
    expect(l.full).toEqual({ x: 0, y: 0, w: size.width, h: size.height })
  })

  it('tall formats keep ~13% top and ~18% bottom free; others only use the margin', () => {
    const story = makeLayout(imageSizes.story)
    expect(story.safe.y).toBeGreaterThanOrEqual(1920 * 0.13 - 1)
    expect(1920 - rectBottom(story.safe)).toBeGreaterThanOrEqual(1920 * 0.18 - 1)
    const landscape = makeLayout(imageSizes.landscape)
    expect(landscape.safe.y).toBe(landscape.margin)
    expect(makeLayout(imageSizes.story, { ignoreSocialSafeAreas: true }).safe.y).toBe(makeLayout(imageSizes.story).margin)
  })

  it('cols / rows / grid tile the safe rect without overlap', () => {
    const l = makeLayout(imageSizes.square)
    const cols = l.cols(3, 20)
    expect(cols).toHaveLength(3)
    expect(cols[0]?.x).toBe(l.safe.x)
    expect(rectRight(cols[2]!)).toBeCloseTo(rectRight(l.safe))
    expect(cols[1]!.x - rectRight(cols[0]!)).toBeCloseTo(20)
    const rows = l.rows(2, 10)
    expect(rectBottom(rows[1]!)).toBeCloseTo(rectBottom(l.safe))
    const grid = l.grid(3, 2, 8)
    expect(grid).toHaveLength(6)
    expect(grid[3]!.x).toBe(grid[0]!.x)
    expect(grid[3]!.y).toBeGreaterThan(rectBottom(grid[0]!))
  })

  it('splitRect honours weights and gap; degenerate inputs stay finite', () => {
    const parts = splitRect({ x: 0, y: 0, w: 110, h: 50 }, [1, 3], 10, 'x')
    expect(parts[0]?.w).toBeCloseTo(25)
    expect(parts[1]?.w).toBeCloseTo(75)
    expect(parts[1]?.x).toBeCloseTo(35)
    expect(splitRect({ x: 0, y: 0, w: 10, h: 10 }, [], 4, 'x')).toEqual([])
    expect(splitRect({ x: 0, y: 0, w: 10, h: 10 }, [0, 0], 4, 'y').every((r) => Number.isFinite(r.h))).toBe(true)
    expect(gridRects({ x: 0, y: 0, w: 100, h: 100 }, 2, 2, 0)).toHaveLength(4)
  })

  it('insetRect never goes negative', () => {
    expect(insetRect({ x: 0, y: 0, w: 10, h: 10 }, 20)).toMatchObject({ w: 0, h: 0 })
    expect(insetRect({ x: 5, y: 5, w: 100, h: 100 }, { left: 10, top: 20 })).toEqual({ x: 15, y: 25, w: 90, h: 80 })
  })
})
