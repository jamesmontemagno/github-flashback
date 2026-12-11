import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SoundtrackInput } from '../types.ts'
import { renderSoundtrack } from './render.ts'

vi.mock('./render.ts', () => ({ renderSoundtrack: vi.fn() }))

const input: SoundtrackInput = {
  duration: 45, seed: 1,
  scenes: [{ id: 'intro', title: 'Intro', start: 0, end: 45 }],
  cues: [{ kind: 'latch', t: 1.1 }],
}

beforeEach(() => {
  vi.resetModules()
  vi.mocked(renderSoundtrack).mockReset()
})

describe('soundtrack preparation cache', () => {
  it('shares in-flight and completed synthesis across equivalent projects', async () => {
    const { prepareSoundtrack } = await import('./prepare.ts')
    let resolve!: (buffer: AudioBuffer) => void
    const pending = new Promise<AudioBuffer>((done) => { resolve = done })
    vi.mocked(renderSoundtrack).mockReturnValue(pending)
    const first = prepareSoundtrack(input)
    expect(prepareSoundtrack(structuredClone(input))).toBe(first)
    const buffer = {} as AudioBuffer
    resolve(buffer)
    await expect(first).resolves.toBe(buffer)
    expect(prepareSoundtrack(input)).toBe(first)
    expect(renderSoundtrack).toHaveBeenCalledOnce()
  })

  it('does not reuse soundtracks with different cue timing or scene intensity', async () => {
    const { prepareSoundtrack } = await import('./prepare.ts')
    vi.mocked(renderSoundtrack).mockResolvedValue({} as AudioBuffer)
    await prepareSoundtrack(input)
    await prepareSoundtrack({ ...input, cues: [{ kind: 'latch', t: 2 }] })
    await prepareSoundtrack({ ...input, scenes: [{ ...input.scenes[0], id: 'outro' }] })
    expect(renderSoundtrack).toHaveBeenCalledTimes(3)
  })

  it('retries failed synthesis instead of caching an unavailable soundtrack', async () => {
    const { prepareSoundtrack } = await import('./prepare.ts')
    vi.mocked(renderSoundtrack).mockRejectedValueOnce(new Error('Render failed')).mockResolvedValue({} as AudioBuffer)
    await expect(prepareSoundtrack(input)).rejects.toThrow('Render failed')
    await prepareSoundtrack(input)
    expect(renderSoundtrack).toHaveBeenCalledTimes(2)
  })

  it('evicts the least recently used soundtrack to bound PCM memory', async () => {
    const { prepareSoundtrack } = await import('./prepare.ts')
    vi.mocked(renderSoundtrack).mockResolvedValue({} as AudioBuffer)
    await prepareSoundtrack(input)
    await prepareSoundtrack({ ...input, seed: 2 })
    await prepareSoundtrack(input)
    await prepareSoundtrack({ ...input, seed: 3 })
    await prepareSoundtrack({ ...input, seed: 2 })
    expect(renderSoundtrack).toHaveBeenCalledTimes(4)
  })
})
