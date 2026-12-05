import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import TheaterSave from './TheaterSave.tsx'
import type { VideoProject } from './types.ts'
import { sampleStats } from '../stats/sample.ts'
import { clear } from '../share/exportStore.ts'

const exportVideo = vi.fn()
const detectExportSupport = vi.fn()
vi.mock('./export/index.ts', () => ({ exportVideo: (...a: unknown[]) => exportVideo(...a), detectExportSupport: () => detectExportSupport() }))
const downloadBlob = vi.fn()
vi.mock('../cards/export.ts', () => ({ downloadBlob: (...a: unknown[]) => downloadBlob(...a) }))

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
const stats = sampleStats()
const project = { size: { width: 1920, height: 1080 }, preload: async () => {} } as unknown as VideoProject
const audio = async () => null
let host: HTMLDivElement
let root: Root

beforeEach(() => {
  clear()
  detectExportSupport.mockResolvedValue({ mp4: true, webm: false, preferred: 'mp4' })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

const button = (label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(label))!
const mount = () => act(async () => root.render(<TheaterSave stats={stats} project={project} aspect="landscape" audio={audio} />))

describe('theater save', () => {
  it('renders the video file as soon as the end screen shows, then downloads in one click', async () => {
    exportVideo.mockResolvedValue({ blob: new Blob(['v'], { type: 'video/mp4' }), fileName: 'wrapped.mp4' })
    await mount()
    await vi.waitFor(() => expect(exportVideo).toHaveBeenCalledTimes(1))
    await act(async () => button('Download video').click())
    expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), 'wrapped.mp4')
  })

  it('remembers a click made while the file is still rendering', async () => {
    let finish: (v: unknown) => void = () => {}
    exportVideo.mockReturnValue(new Promise((r) => (finish = r)))
    await mount()
    await vi.waitFor(() => expect(exportVideo).toHaveBeenCalled())
    await act(async () => button('Download video').click())
    expect(host.textContent).toContain('Downloading when ready')
    await act(async () => finish({ blob: new Blob(['v']), fileName: 'wrapped.mp4' }))
    expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), 'wrapped.mp4')
  })

  it('shares the file through the native share sheet when the browser supports it', async () => {
    const share = vi.fn(async () => {})
    vi.stubGlobal('navigator', { ...navigator, share, canShare: () => true })
    exportVideo.mockResolvedValue({ blob: new Blob(['v'], { type: 'video/mp4' }), fileName: 'wrapped.mp4' })
    await mount()
    await vi.waitFor(() => expect(exportVideo).toHaveBeenCalled())
    await act(async () => button('Share video').click())
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ files: [expect.any(File)] }))
    expect(host.textContent).toContain('Shared')
  })

  it('downloads and opens X when files cannot be shared', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    exportVideo.mockResolvedValue({ blob: new Blob(['v']), fileName: 'wrapped.mp4' })
    await mount()
    await vi.waitFor(() => expect(exportVideo).toHaveBeenCalled())
    await act(async () => button('Share video').click())
    expect(downloadBlob).toHaveBeenCalled()
    expect(open).toHaveBeenCalledWith(expect.stringContaining('x.com/intent'), '_blank', 'noopener,noreferrer')
  })

  it('stays out of the way when the browser cannot export video', async () => {
    detectExportSupport.mockResolvedValue({ mp4: false, webm: false, preferred: null })
    await mount()
    await act(async () => {})
    expect(host.querySelector('[data-testid="theater-save"]')).toBeNull()
    expect(exportVideo).not.toHaveBeenCalled()
  })
})
