import { describe, expect, it } from 'vitest'
import { imageSizes, makeLayout, themes } from './index.ts'
import type { ThemeId } from './themes.ts'
import {
  drawThemeFx,
  frameLabel,
  formatDateStamp,
  formatTimecode,
  fxSeedFor,
  osdModeAt,
  polaroidGeometry,
  rewindSeconds,
  scrubIntensity,
  stampDateFor,
  stillDate,
  stillTimecodeSeconds,
  tearSlices,
} from './flashback.ts'
import { recordingCtx, rgbaAlphas } from './recordingCtx.ts'

describe('Flashback timecode', () => {
  it('formats hours:minutes:seconds:frames', () => {
    expect(formatTimecode(0)).toBe('00:00:00:00')
    expect(formatTimecode(83.1)).toBe('00:01:23:03')
    expect(formatTimecode(3661.5)).toBe('01:01:01:15')
    expect(formatTimecode(-4)).toBe('00:00:00:00')
  })

  it('rewinds from a start time down to zero', () => {
    expect(rewindSeconds(0, 100)).toBe(100)
    expect(rewindSeconds(0.25, 100)).toBe(75)
    expect(rewindSeconds(1, 100)).toBe(0)
    expect(rewindSeconds(2, 100)).toBe(0)
  })

  it('stamps a camcorder date', () => {
    expect(formatDateStamp(new Date(2026, 11, 31))).toBe("'26 12 31")
    expect(formatDateStamp(new Date(2024, 0, 5))).toBe("'24 01 05")
  })
})

describe('tape scrub effects', () => {
  it('starts and ends clean and peaks mid-transition', () => {
    expect(scrubIntensity(0)).toBe(0)
    expect(scrubIntensity(1)).toBeCloseTo(0, 10)
    expect(scrubIntensity(0.5)).toBeCloseTo(1, 10)
    expect(scrubIntensity(0.25)).toBeLessThan(scrubIntensity(0.5))
  })

  it('tears nothing at zero intensity and is deterministic for a seed and time', () => {
    expect(tearSlices(1, 7, 0)).toEqual([])
    expect(tearSlices(1.02, 7, 1)).toEqual(tearSlices(1.02, 7, 1))
    expect(tearSlices(1.02, 7, 1)).not.toEqual(tearSlices(1.02, 8, 1))
  })

  it('holds a tear for 1/12 s, then moves it, and keeps slices inside the frame', () => {
    expect(tearSlices(1.0, 3, 1)).toEqual(tearSlices(1.05, 3, 1))
    expect(tearSlices(1.0, 3, 1)).not.toEqual(tearSlices(1.2, 3, 1))
    for (const s of tearSlices(2, 11, 1, 20)) {
      expect(s.y).toBeGreaterThanOrEqual(0)
      expect(s.y + s.h).toBeLessThanOrEqual(1 + 1e-9)
      expect(Math.abs(s.dx)).toBeLessThanOrEqual(0.034 + 1e-9)
    }
  })

  it('scales the horizontal shift with intensity', () => {
    const max = (k: number) => Math.max(...tearSlices(1, 5, k).map((s) => Math.abs(s.dx)))
    expect(max(0.25)).toBeLessThan(max(1))
  })
})

describe('Polaroid and film helpers', () => {
  it('lays the picture inside the paper with a deeper bottom strip', () => {
    const g = polaroidGeometry({ x: 10, y: 20, w: 800, h: 1000 })
    expect(g.photo.x).toBeGreaterThan(g.paper.x)
    expect(g.photo.x + g.photo.w).toBeLessThan(g.paper.x + g.paper.w)
    expect(g.photo.y - g.paper.y).toBeLessThan(g.caption.h)
    expect(g.caption.y).toBeCloseTo(g.photo.y + g.photo.h, 10)
    expect(g.caption.y + g.caption.h).toBeCloseTo(g.paper.y + g.paper.h, 10)
  })

  it('labels film frames like stock edge numbers', () => {
    expect([0, 1, 2, 3].map(frameLabel)).toEqual(['1A', '2', '3A', '4'])
  })
})

describe('VCR read-out windows', () => {
  it('shows PLAY for the first 1.5 s and END for the last 1.5 s only', () => {
    expect(osdModeAt(0, 75)).toBe('play')
    expect(osdModeAt(1.49, 75)).toBe('play')
    expect(osdModeAt(1.5, 75)).toBeNull()
    expect(osdModeAt(37, 75)).toBeNull()
    expect(osdModeAt(73.49, 75)).toBeNull()
    expect(osdModeAt(73.5, 75)).toBe('end')
    expect(osdModeAt(75, 75)).toBe('end')
  })

  it('derives a fixed still-image counter and date from the seed', () => {
    expect(stillTimecodeSeconds(42)).toBe(stillTimecodeSeconds(42))
    expect(stillTimecodeSeconds(42)).not.toBe(stillTimecodeSeconds(43))
    for (const seed of [1, 99, 123456]) {
      const s = stillTimecodeSeconds(seed)
      expect(s).toBeGreaterThanOrEqual(0)
      expect(s).toBeLessThan(2 * 3600)
      expect(Math.abs(s * 30 - Math.round(s * 30))).toBeLessThan(1e-6)
    }
    expect(stillDate(7).getTime()).toBe(stillDate(7).getTime())
    expect(fxSeedFor('summary', 'octocat')).toBe(fxSeedFor('summary', 'octocat'))
    expect(fxSeedFor('summary', 'octocat')).not.toBe(fxSeedFor('streak', 'octocat'))
  })

  it('stamps the report year-end, or today while that year is still running', () => {
    expect(stampDateFor(2024, '2025-03-01T00:00:00Z').getTime()).toBe(new Date(2024, 11, 31).getTime())
    expect(stampDateFor(2025).getTime()).toBe(new Date(2025, 11, 31).getTime())
    const live = stampDateFor(2025, '2025-06-10T12:00:00')
    expect([live.getMonth(), live.getDate()]).toEqual([5, 10])
  })
})

describe('theme FX overlay', () => {
  const rect = { x: 0, y: 0, w: 1200, h: 630 }
  const paint = (id: ThemeId, t = 0, seed = 5) => {
    const rec = recordingCtx({ width: rect.w, height: rect.h })
    drawThemeFx({ ctx: rec.ctx, theme: themes[id] }, rect, t, seed)
    return rec
  }

  it('draws nothing for themes without an fx look', () => {
    for (const id of ['dark', 'light', 'high-contrast', 'pearl'] as ThemeId[]) {
      expect(themes[id].fx).toBeUndefined()
      expect(paint(id).log).toEqual([])
    }
  })

  it('draws something for every fx theme, identically for the same inputs and differently for another seed', () => {
    for (const id of ['vhs', 'polaroid', 'sunset'] as ThemeId[]) {
      expect(themes[id].fx).toBe(id)
      const a = paint(id)
      expect(a.log.length).toBeGreaterThan(0)
      expect(paint(id).log).toEqual(a.log)
      expect(paint(id, 0, 6).log).not.toEqual(a.log)
    }
  })

  it('keeps the washes faint', () => {
    const vhs = paint('vhs')
    const alphas = rgbaAlphas(vhs.colors)
    expect(Math.max(...alphas)).toBeLessThanOrEqual(0.12)
    const whites = vhs.colors.filter((c) => c.startsWith('rgba(255,255,255'))
    expect(whites.length).toBeGreaterThan(0)
    expect(Math.max(...rgbaAlphas(whites))).toBeLessThanOrEqual(0.08 + 1e-9)
    expect(Math.max(...rgbaAlphas(paint('sunset').colors))).toBeLessThanOrEqual(0.3)
    expect(Math.max(...rgbaAlphas(paint('polaroid').colors))).toBeLessThanOrEqual(0.14)
  })

  it('shows a fixed, non-blinking REC counter and date on VHS stills', () => {
    const still = paint('vhs', 0).texts.map((t) => t.text)
    expect(still.some((t) => /^\d\d:\d\d:\d\d:\d\d$/.test(t))).toBe(true)
    expect(still).toContain('REC')
    expect(still.some((t) => /^'\d\d \d\d \d\d$/.test(t))).toBe(true)
    expect(paint('vhs', 0, 9).texts.map((t) => t.text)).toEqual(paint('vhs', 0, 9).texts.map((t) => t.text))
  })

  it('keeps every read-out in the outer page margin, clear of the layout safe area, at every card size', () => {
    for (const size of Object.values(imageSizes)) {
      const L = makeLayout(size)
      for (const id of ['vhs', 'polaroid'] as ThemeId[]) {
        const rec = recordingCtx({ width: size.width, height: size.height })
        drawThemeFx({ ctx: rec.ctx, theme: themes[id] }, { x: 0, y: 0, w: size.width, h: size.height }, 0, 11)
        expect(rec.texts.length).toBeGreaterThan(0)
        for (const t of rec.texts) {
          const above = t.y + t.size * 0.3 <= L.safe.y
          const below = t.y - t.size * 0.8 >= L.safe.y + L.safe.h
          expect(above || below).toBe(true)
        }
      }
    }
  })
})
