import { beforeEach, describe, expect, it, vi } from 'vitest'
import { recordingCtx } from '../render/recordingCtx.ts'
import { themes } from '../render/themes.ts'
import { cardBlob, withThemeFx } from './themeFx.ts'

const calls: string[] = []

vi.mock('./denoise.ts', () => ({ denoiseSmoothRegions: () => void calls.push('denoise') }))
vi.mock('./png.ts', () => ({ canvasToPng: async () => (calls.push('png'), new Blob(['x'])) }))

beforeEach(() => {
  calls.length = 0
})

const size = { width: 400, height: 300 }
const canvas = {} as HTMLCanvasElement

describe('card export path', () => {
  it('leaves themes without an overlay untouched: denoise in place, no repaint, nothing extra drawn', async () => {
    const rec = recordingCtx(size)
    const shown = withThemeFx(canvas, { ctx: rec.ctx, theme: themes.dark, size }, ['summary'])
    shown.applyFx()
    expect(rec.log).toEqual([])
    expect(shown.hasFx).toBe(false)
    const paintFull = vi.fn()
    await cardBlob(shown, 1, paintFull)()
    expect(paintFull).not.toHaveBeenCalled()
    expect(calls).toEqual(['denoise', 'png'])
  })

  it('repaints a clean copy and adds the overlay after denoising for fx themes', async () => {
    const shownRec = recordingCtx(size)
    const shown = withThemeFx(canvas, { ctx: shownRec.ctx, theme: themes.vhs, size }, ['summary'])
    expect(shown.hasFx).toBe(true)
    const fullRec = recordingCtx(size)
    const full = withThemeFx(canvas, { ctx: fullRec.ctx, theme: themes.vhs, size }, ['summary'])
    const applyFx = full.applyFx
    full.applyFx = () => {
      calls.push('fx')
      applyFx()
    }
    await cardBlob(shown, 1, () => full)()
    expect(calls).toEqual(['denoise', 'fx', 'png'])
    expect(fullRec.log.length).toBeGreaterThan(0)
    expect(shownRec.log).toEqual([])
  })

  it('gives each card its own fixed overlay and repeats it exactly', () => {
    const paint = (kind: string) => {
      const rec = recordingCtx(size)
      withThemeFx(canvas, { ctx: rec.ctx, theme: themes.vhs, size }, [kind, 'octocat']).applyFx()
      return rec.log
    }
    expect(paint('summary')).toEqual(paint('summary'))
    expect(paint('summary')).not.toEqual(paint('streak'))
  })
})
