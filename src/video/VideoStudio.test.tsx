import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { exportVideo } from './export/index.ts'
import VideoStudio from './VideoStudio.tsx'
import type { VideoProject } from './types.ts'

vi.mock('./export/index.ts', () => ({
  detectExportSupport: vi.fn(async () => ({ mp4: true, webm: true, preferred: 'mp4' })),
  exportVideo: vi.fn(),
}))
vi.mock('./audio/index.ts', () => ({ renderSoundtrack: vi.fn(async () => null) }))

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
let host: HTMLDivElement
let root: Root | null

beforeEach(() => {
  vi.clearAllMocks()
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
