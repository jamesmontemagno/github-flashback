import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import VideoTheater from './VideoTheater.tsx'
import { sampleStats } from '../stats/sample.ts'

const renderFrame = vi.fn()
vi.mock('./timeline/index.ts', () => ({
  buildVideoProject: vi.fn(() => ({
    aspect: 'landscape', size: { width: 1920, height: 1080 }, duration: 2, fps: 30, seed: 1,
    scenes: [{ id: 'intro', title: 'Intro', start: 0, end: 1 }, { id: 'outro', title: 'Outro', start: 1, end: 2 }], cues: [], preload: async () => {}, renderFrame,
  })),
}))
vi.mock('./audio/index.ts', () => ({ renderSoundtrack: vi.fn(async () => null), playSoundtrack: vi.fn() }))
const detectExportSupport = vi.fn(async () => ({ mp4: true, webm: false, preferred: 'mp4' }))
vi.mock('./export/index.ts', () => ({ detectExportSupport: () => detectExportSupport(), exportVideo: vi.fn() }))

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
const stats = sampleStats()
let host: HTMLDivElement
let root: Root

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1))
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  document.documentElement.style.overflow = ''
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('video theater', () => {
  it('opens full screen with the local badge, a play button and a skip to the stats', async () => {
    const onClose = vi.fn()
    await act(async () => root.render(<VideoTheater stats={stats} onClose={onClose} />))
    await vi.waitFor(() => expect(host.textContent).toContain('Play my 2025'))
    expect(host.querySelector('[data-testid="video-theater"]')).not.toBeNull()
    expect(host.textContent).toContain('No AI used to create this video')
    expect(document.documentElement.style.overflow).toBe('hidden')

    const skip = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Skip to my stats'))!
    await act(async () => skip.click())
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('restores page scrolling when it closes', async () => {
    await act(async () => root.render(<VideoTheater stats={stats} onClose={() => {}} />))
    await act(async () => root.render(<div />))
    expect(document.documentElement.style.overflow).toBe('')
  })

  it('ends playback and offers sharing without preparing a downloadable file', async () => {
    vi.spyOn(performance, 'now').mockReturnValue(0)
    await act(async () => root.render(<VideoTheater stats={stats} onClose={() => {}} />))
    const play = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Play my 2025'))!
    await act(async () => play.click())
    const frame = vi.mocked(requestAnimationFrame).mock.calls.at(-1)![0]
    await act(async () => {
      for (let i = 1; i <= 25; i++) frame(i * 100)
      await vi.dynamicImportSettled()
    })
    expect(host.textContent).toContain('That was your 2025.')
    expect(host.textContent).toContain('Download video')
    expect(detectExportSupport).not.toHaveBeenCalled()
    const share = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Share video'))!
    await act(async () => share.click())
    expect(host.querySelectorAll('.vt-share-networks a')).toHaveLength(4)
    expect(detectExportSupport).not.toHaveBeenCalled()
  })

  it('jumps between scenes like a story and replays from the end', async () => {
    vi.spyOn(performance, 'now').mockReturnValue(0)
    await act(async () => root.render(<VideoTheater stats={stats} onClose={() => {}} />))
    const button = (label: string) =>
      [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(label) || b.getAttribute('aria-label') === label)!
    await vi.waitFor(() => expect(button('Play my 2025')).toBeTruthy())
    await act(async () => button('Play my 2025').click())
    expect(host.querySelectorAll('.vt-seg')).toHaveLength(2)
    const progress = () => host.querySelector('.vt-progress')!.getAttribute('aria-valuenow')

    await act(async () => button('Next scene').click())
    expect(progress()).toBe('50')
    await act(async () => button('Previous scene').click())
    expect(progress()).toBe('0')
    await act(async () => button('Jump to Outro').click())
    await act(async () => button('Next scene').click())
    expect(host.textContent).toContain('That was your 2025.')

    await act(async () => button('Previous scene').click())
    expect(progress()).toBe('50')
    expect(host.textContent).not.toContain('That was your 2025.')
  })
})
