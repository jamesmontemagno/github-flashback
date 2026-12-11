import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { exportVideo } from './export/index.ts'
import VideoStudio from './VideoStudio.tsx'
import type { VideoProject } from './types.ts'
import { prepareSoundtrack } from './audio/prepare.ts'
import { playSoundtrack } from './audio/playback.ts'

vi.mock('./export/index.ts', () => ({
  detectExportSupport: vi.fn(async () => ({ mp4: true, webm: true, preferred: 'mp4' })),
  exportVideo: vi.fn(),
}))
vi.mock('./audio/prepare.ts', () => ({ prepareSoundtrack: vi.fn(async () => null) }))
vi.mock('./audio/playback.ts', () => ({ playSoundtrack: vi.fn() }))

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
let host: HTMLDivElement
let root: Root | null

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(prepareSoundtrack).mockReset().mockRejectedValue(new Error('Audio unavailable'))
  vi.mocked(playSoundtrack).mockImplementation((buffer) => ({
    stop: vi.fn(), setMuted: vi.fn(), currentTime: 0, running: false,
    ready: Promise.resolve(buffer).then((value) => { if (!value) throw new Error('Audio unavailable') }),
    ended: new Promise(() => {}),
  }))
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1))
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => { root?.unmount() })
  host.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function mount(preload: () => Promise<void> = async () => {}) {
  const project: VideoProject = {
    aspect: 'vertical', size: { width: 1080, height: 1920 }, duration: 2, fps: 30, seed: 1,
    scenes: [{ id: 'intro', title: 'Intro', start: 0, end: 2 }], cues: [], preload, renderFrame: vi.fn(),
  }
  await act(async () => {
    root!.render(<VideoStudio cuts={[{ id: 'main', label: 'Full year', hint: 'Full year' }]}
      buildProject={() => project} meta={() => ({ username: 'octocat', year: 2024 })} label="Test video" />)
  })
}

const download = () => host.querySelector<HTMLButtonElement>('button[aria-label^="Download"]')!

describe('shared video studio lifecycle', () => {
  it('prepares audio before visual assets finish loading, without waiting for visibility or idle callbacks', async () => {
    let resolve!: () => void
    const pending = new Promise<void>((done) => { resolve = done })
    await mount(() => pending)
    expect(prepareSoundtrack).toHaveBeenCalledOnce()
    expect(download().disabled).toBe(true)
    await act(async () => resolve())
  })

  it('starts the audio device from Play and holds the opening frame while the soundtrack prepares', async () => {
    let resolve!: (buffer: AudioBuffer) => void
    const pending = new Promise<AudioBuffer>((done) => { resolve = done })
    vi.mocked(prepareSoundtrack).mockReturnValue(pending)
    await mount()
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Play"]')!.click())
    expect(playSoundtrack).toHaveBeenCalledOnce()
    expect(playSoundtrack).toHaveBeenCalledWith(expect.any(Promise), { offset: 0, muted: false })
    const frame = vi.mocked(requestAnimationFrame).mock.calls.at(-1)![0]
    await act(async () => { for (let i = 1; i <= 60; i++) frame(i * 100) })
    expect(host.querySelector<HTMLInputElement>('[aria-label="Seek"]')?.value).toBe('0')
    const playback = vi.mocked(playSoundtrack).mock.results[0].value
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Pause"]')!.click())
    expect(playback.stop).toHaveBeenCalledOnce()
    await act(async () => resolve({} as AudioBuffer))
    expect(playSoundtrack).toHaveBeenCalledOnce()
  })

  it('keeps the preparation notice until the device is ready, even after synthesis finishes', async () => {
    vi.useFakeTimers()
    try {
      let finishSynthesis!: (buffer: AudioBuffer) => void
      let finishDevice!: () => void
      vi.mocked(prepareSoundtrack).mockReturnValue(new Promise((resolve) => { finishSynthesis = resolve }))
      vi.mocked(playSoundtrack).mockReturnValueOnce({
        stop: vi.fn(), setMuted: vi.fn(), currentTime: 0, running: false,
        ready: new Promise((resolve) => { finishDevice = resolve }),
        ended: new Promise(() => {}),
      })
      const notice = () => host.querySelector('.vp-stage [role="status"]')?.textContent ?? ''
      await mount()
      await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Play"]')!.click())
      await act(async () => finishSynthesis({} as AudioBuffer))
      expect(notice()).toBe('')
      await act(async () => vi.runOnlyPendingTimersAsync())
      expect(notice()).toContain('Preparing audio')
      await act(async () => finishDevice())
      expect(notice()).toBe('')
    } finally {
      vi.useRealTimers()
    }
  })

  it('surfaces a preparation error instead of offering a seemingly ready export', async () => {
    await mount(async () => { throw new Error('Assets unavailable') })
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Assets unavailable')
    expect(download().disabled).toBe(true)
    expect(exportVideo).not.toHaveBeenCalled()
  })

  it.each(['unmounted', 'replaced'])('cancels its own in-flight encoder when the project is %s', async (change) => {
    let activeSignal: AbortSignal | undefined
    vi.mocked(exportVideo).mockImplementation(({ signal }) => new Promise((_, reject) => {
      activeSignal = signal
      signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
    }))
    await mount()
    await vi.waitFor(() => expect(download().disabled).toBe(false))
    await act(async () => { download().click() })
    await vi.waitFor(() => expect(exportVideo).toHaveBeenCalledTimes(1))
    if (change === 'replaced') {
      await mount()
    } else {
      await act(async () => {
        root!.unmount()
        root = null
      })
    }
    expect(activeSignal?.aborted).toBe(true)
  })
})
