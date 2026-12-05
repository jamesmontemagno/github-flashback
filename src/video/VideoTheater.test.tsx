import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import VideoTheater from './VideoTheater.tsx'
import type { WrappedStats } from '../stats/types.ts'

const renderFrame = vi.fn()
vi.mock('./timeline/index.ts', () => ({
  buildVideoProject: vi.fn(() => ({
    aspect: 'landscape', size: { width: 1920, height: 1080 }, duration: 2, fps: 30, seed: 1,
    scenes: [{ id: 'intro', title: 'Intro', start: 0, end: 2 }], cues: [], preload: async () => {}, renderFrame,
  })),
}))
vi.mock('./audio/index.ts', () => ({ renderSoundtrack: vi.fn(async () => null), playSoundtrack: vi.fn() }))

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
const stats = { username: 'octocat', year: 2025 } as WrappedStats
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
})
