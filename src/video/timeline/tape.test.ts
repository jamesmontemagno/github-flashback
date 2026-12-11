import { beforeAll, describe, expect, it, vi } from 'vitest'
import { makeLayout } from '../../render/layout.ts'
import { recordingCtx, rgbaAlphas } from '../../render/recordingCtx.ts'
import { themes } from '../../render/themes.ts'
import { videoSizes } from '../../render/types.ts'
import { sampleStats } from '../../stats/sample.ts'
import { VIDEO_FPS } from '../types.ts'
import { TRANSITION, planScenes } from './cues.ts'
import { chromaOffset, createScrubber, drawVideoHud, scrubAt, tapeHudPlacement } from './tape.ts'

const plan = planScenes(sampleStats('heavy'))
const boundaries = plan.scenes.slice(1).map((s) => s.start)

// jsdom has no 2D canvas: the colour-split scratch surfaces get a throwaway recorder.
beforeAll(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => recordingCtx().ctx) as never)
})

describe('tape scrub windows', () => {
  it('is centred on every scene start and lasts exactly one transition', () => {
    for (const [i, b] of boundaries.entries()) {
      const mid = scrubAt(b, boundaries)!
      expect(mid.index).toBe(i + 1)
      expect(mid.p).toBeCloseTo(0.5, 6)
      expect(mid.intensity).toBeCloseTo(1, 6)
      expect(scrubAt(b - TRANSITION / 2 + 0.01, boundaries)).not.toBeNull()
      expect(scrubAt(b + TRANSITION / 2 - 0.01, boundaries)).not.toBeNull()
    }
  })

  it('starts and ends clean: no scrub at either edge, at the start or the end of the video', () => {
    for (const b of boundaries) {
      expect(scrubAt(b - TRANSITION / 2, boundaries)).toBeNull()
      expect(scrubAt(b + TRANSITION / 2, boundaries)).toBeNull()
      expect(scrubAt(b - TRANSITION, boundaries)).toBeNull()
      expect(scrubAt(b + TRANSITION, boundaries)).toBeNull()
    }
    expect(scrubAt(0, boundaries)).toBeNull()
    expect(scrubAt(plan.duration, boundaries)).toBeNull()
    expect(scrubAt(plan.scenes[0]!.end / 2, boundaries)).toBeNull()
  })

  it('never lets two windows overlap and keeps flash-rate low (one window per scene, 3 s or more apart)', () => {
    for (let i = 1; i < boundaries.length; i++) expect(boundaries[i]! - boundaries[i - 1]!).toBeGreaterThanOrEqual(3)
    expect(TRANSITION).toBeLessThanOrEqual(0.5)
  })

  it('ramps the colour split from nothing, to a peak early in the window, back to nothing', () => {
    expect(chromaOffset(0, 8)).toBe(0)
    expect(chromaOffset(1, 8)).toBeCloseTo(0, 10)
    expect(chromaOffset(0.3, 8)).toBeGreaterThan(chromaOffset(0.8, 8))
    for (let p = 0; p <= 1; p += 0.05) expect(chromaOffset(p, 8)).toBeLessThanOrEqual(8)
  })
})

describe('scrub painter', () => {
  const size = { width: 1920, height: 1080 }
  const run = (p: number, t: number, seed = 3) => {
    const rec = recordingCtx(size)
    const scrub = createScrubber(size, seed, (n) => n)
    scrub(rec.ctx, themes.dark, { index: 2, boundary: 10, p, intensity: Math.sin(Math.PI * p) ** 1.5 }, t)
    return rec
  }

  it('is a pure function of the time and seed', () => {
    expect(run(0.4, 10.1).log).toEqual(run(0.4, 10.1).log)
    expect(run(0.4, 10.1).log).not.toEqual(run(0.4, 10.1, 4).log)
  })

  it('only shifts geometry and adds a faint band: no bright flashes', () => {
    const rec = run(0.5, 10)
    expect(Math.max(...rgbaAlphas(rec.colors))).toBeLessThanOrEqual(0.1)
    expect(rec.alphas.every((a) => a <= 1)).toBe(true)
  })
})

describe('REC read-out', () => {
  const drawn = (t: number, duration: number, aspect: keyof typeof videoSizes) => {
    const size = videoSizes[aspect]
    const rec = recordingCtx(size)
    drawVideoHud(rec.ctx, themes.dark, makeLayout(size), t, duration, VIDEO_FPS)
    return rec.texts.map((x) => x.text)
  }

  it('counts the video time and shows PLAY at the start and END at the end only', () => {
    expect(drawn(12 + 7 / 30, 75, 'landscape')).toContain('00:00:12:07')
    expect(drawn(0.5, 75, 'landscape')).toContain('PLAY')
    expect(drawn(1.49, 75, 'landscape')).toContain('PLAY')
    expect(drawn(1.5, 75, 'landscape')).not.toContain('PLAY')
    expect(drawn(40, 75, 'landscape')).toEqual(expect.not.arrayContaining(['PLAY', 'END']))
    expect(drawn(73.49, 75, 'landscape')).not.toContain('END')
    expect(drawn(73.5, 75, 'landscape')).toContain('END')
    expect(drawn(75, 75, 'landscape')).toContain('END')
    expect(drawn(40, 75, 'landscape')).toContain('REC')
  })

  it('sits inside the safe area, under the lockup and label row, and above the scene content, in every format', () => {
    for (const aspect of Object.keys(videoSizes) as (keyof typeof videoSizes)[]) {
      const size = videoSizes[aspect]
      const L = makeLayout(size)
      const place = tapeHudPlacement(L)
      expect(place.right).toBeCloseTo(L.safe.x + L.safe.w, 6)
      // Header row (lockup height s(32), label baseline s(24)) ends well above the read-out; scenes start at s(112).
      expect(place.baseline - place.size).toBeGreaterThan(L.safe.y + L.s(32))
      expect(place.baseline + place.size * 0.3).toBeLessThan(L.safe.y + L.s(112))
      expect(place.baseline).toBeLessThan(L.safe.y + L.safe.h)
    }
  })

  it('is deterministic for a frame time', () => {
    expect(drawn(33.33, 75, 'vertical')).toEqual(drawn(33.33, 75, 'vertical'))
  })
})
