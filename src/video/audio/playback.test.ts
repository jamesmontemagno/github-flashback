import { afterEach, describe, expect, it, vi } from 'vitest'
import { playSoundtrack } from './playback.ts'

const buffer = { duration: 45, sampleRate: 48000 } as AudioBuffer

function audioDevice() {
  const source = { connect: vi.fn(), start: vi.fn(), stop: vi.fn(), onended: null }
  const gain = { gain: { value: 1, setTargetAtTime: vi.fn() }, connect: vi.fn() }
  const context = {
    currentTime: 0,
    state: 'running',
    destination: {},
    resume: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
    createGain: () => gain,
    createBufferSource: vi.fn(() => source),
  }
  vi.stubGlobal('AudioContext', vi.fn(function () { return context }))
  return { context, source, gain }
}

afterEach(() => vi.unstubAllGlobals())

describe('soundtrack startup', () => {
  it('unlocks audio during the gesture and excludes synthesis time from the playback clock', async () => {
    const { context, source } = audioDevice()
    let resolve!: (buffer: AudioBuffer) => void
    const pending = new Promise<AudioBuffer>((done) => { resolve = done })
    const playback = playSoundtrack(pending, { offset: 3 })
    expect(context.resume).toHaveBeenCalledOnce()
    context.currentTime = 5
    expect(playback.running).toBe(false)
    expect(playback.currentTime).toBe(3)
    expect(source.start).not.toHaveBeenCalled()

    resolve(buffer)
    await playback.ready
    expect(source.start).toHaveBeenCalledWith(5, 3)
    context.currentTime = 5.2
    expect(playback.running).toBe(true)
    expect(playback.currentTime).toBeCloseTo(3.2)
    playback.stop()
  })

  it('does not start delayed audio after pause or unmount', async () => {
    const { context, source } = audioDevice()
    let resolve!: (buffer: AudioBuffer) => void
    const pending = new Promise<AudioBuffer>((done) => { resolve = done })
    const playback = playSoundtrack(pending)
    playback.stop()
    resolve(buffer)
    await playback.ready
    await playback.ended
    expect(source.start).not.toHaveBeenCalled()
    expect(context.close).toHaveBeenCalledOnce()
  })

  it('keeps mute changes made during preparation', async () => {
    const { gain } = audioDevice()
    let resolve!: (buffer: AudioBuffer) => void
    const pending = new Promise<AudioBuffer>((done) => { resolve = done })
    const playback = playSoundtrack(pending)
    playback.setMuted(true)
    resolve(buffer)
    await playback.ready
    expect(gain.gain.setTargetAtTime).toHaveBeenCalledWith(0, 0, 0.015)
    playback.stop()
  })

  it.each(['synthesis', 'device'])('reports %s failures and closes the audio device', async (failure) => {
    const { context, source } = audioDevice()
    if (failure === 'device') context.resume.mockRejectedValue(new Error('Audio blocked'))
    const playback = playSoundtrack(failure === 'synthesis' ? Promise.reject(new Error('Render failed')) : buffer)
    await expect(playback.ready).rejects.toThrow(failure === 'synthesis' ? 'Render failed' : 'Audio blocked')
    await playback.ended
    expect(source.start).not.toHaveBeenCalled()
    expect(context.close).toHaveBeenCalledOnce()
  })
})

describe('iOS silent switch', () => {
  it('declares a playback audio session before opening the audio device', async () => {
    audioDevice()
    const session = { type: 'auto' }
    let typeAtContext: string | undefined
    vi.stubGlobal('navigator', { audioSession: session })
    const Context = vi.mocked(AudioContext)
    const create = Context.getMockImplementation()!
    Context.mockImplementation(function (this: unknown, ...args: unknown[]) {
      typeAtContext = session.type
      return (create as (...a: unknown[]) => AudioContext).apply(this, args)
    } as never)
    const playback = playSoundtrack(buffer)
    await playback.ready
    expect(typeAtContext).toBe('playback')
    playback.stop()
  })

  it('still plays where the audio session API is missing', async () => {
    const { source } = audioDevice()
    vi.stubGlobal('navigator', {})
    const playback = playSoundtrack(buffer)
    await playback.ready
    expect(source.start).toHaveBeenCalledOnce()
    playback.stop()
  })
})
