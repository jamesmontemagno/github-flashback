import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import TheaterSave from './TheaterSave.tsx'
import type { VideoProject } from './types.ts'
import { sampleStats } from '../stats/sample.ts'
import { clear, getPrepared, mainFlavor, setPrepared, videoKey } from '../share/exportStore.ts'
import { getPublishJob, resetPublishJobsForTests } from '../share/publishJobs.ts'

const exportVideo = vi.fn()
const detectExportSupport = vi.fn()
vi.mock('./export/index.ts', () => ({ exportVideo: (...a: unknown[]) => exportVideo(...a), detectExportSupport: () => detectExportSupport() }))
const downloadBlob = vi.fn()
vi.mock('../cards/export.ts', () => ({ downloadBlob: (...a: unknown[]) => downloadBlob(...a) }))
const publishPublicShare = vi.fn()
const canPublishSnapshot = vi.fn(() => false)
vi.mock('../share/publicShareApi.ts', () => ({
  canPublishSnapshot: () => canPublishSnapshot(),
  publishPublicShare: (...a: unknown[]) => publishPublicShare(...a),
  prepareWrappedShare: async () => null,
  warmPublicShare: async () => ({ url: null, fingerprint: null, declined: false }),
  getPublishProgress: () => null,
  subscribePublishProgress: () => () => undefined,
}))

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
const stats = sampleStats()
const preload = vi.fn(async () => {})
const project = { size: { width: 1920, height: 1080 }, preload } as unknown as VideoProject
const audio = vi.fn(async () => null)
const key = videoKey(stats.username, stats.year, 'landscape', mainFlavor(stats))
const video = { blob: new Blob(['v'], { type: 'video/mp4' }), fileName: 'wrapped.mp4' }
let host: HTMLDivElement
let root: Root

beforeEach(() => {
  clear()
  resetPublishJobsForTests()
  exportVideo.mockReset()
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
  it('waits for Download before preparing a file and reuses it for later downloads', async () => {
    exportVideo.mockResolvedValue(video)
    await mount()
    expect(detectExportSupport).not.toHaveBeenCalled()
    expect(exportVideo).not.toHaveBeenCalled()
    expect(audio).not.toHaveBeenCalled()
    expect(preload).not.toHaveBeenCalled()
    await act(async () => button('Download video').click())
    await vi.waitFor(() => expect(exportVideo).toHaveBeenCalledTimes(1))
    await vi.waitFor(() => expect(downloadBlob).toHaveBeenCalledWith(video.blob, video.fileName))
    await act(async () => button('Download video').click())
    expect(downloadBlob).toHaveBeenCalledTimes(2)
    expect(exportVideo).toHaveBeenCalledTimes(1)
  })

  it('downloads when rendering finishes and prevents duplicate renders', async () => {
    let finish: (v: unknown) => void = () => {}
    exportVideo.mockReturnValue(new Promise((r) => (finish = r)))
    await mount()
    await act(async () => button('Download video').click())
    await vi.waitFor(() => expect(exportVideo).toHaveBeenCalled())
    const downloading = button('Preparing download')
    expect(downloading.disabled).toBe(true)
    await act(async () => downloading.click())
    expect(exportVideo).toHaveBeenCalledTimes(1)
    expect(downloadBlob).not.toHaveBeenCalled()
    await act(async () => finish(video))
    expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), 'wrapped.mp4')
  })

  it('offers platform composers without generating or downloading a video', async () => {
    await mount()
    await act(async () => button('Share video').click())
    expect(button('Share video').getAttribute('aria-expanded')).toBe('true')
    const links = [...host.querySelectorAll('.vt-share-networks a')]
    expect(links.map((a) => a.textContent?.trim())).toEqual(['X', 'LinkedIn', 'Bluesky', 'Threads'])
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      expect.stringContaining('x.com/intent'),
      expect.stringContaining('linkedin.com/sharing'),
      expect.stringContaining('bsky.app/intent'),
      expect.stringContaining('threads.net/intent'),
    ])
    expect(host.textContent).toContain('download it and attach the file')
    await act(async () => button('Share video').click())
    expect(host.querySelector('.vt-share-networks')).toBeNull()
    expect(exportVideo).not.toHaveBeenCalled()
    expect(detectExportSupport).not.toHaveBeenCalled()
    expect(downloadBlob).not.toHaveBeenCalled()
  })

  it('shares the link through the native sheet without generating a video', async () => {
    const share = vi.fn(async () => {})
    vi.stubGlobal('navigator', { ...navigator, share, canShare: () => true })
    await mount()
    await act(async () => button('Share video').click())
    await act(async () => button('More sharing options').click())
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: expect.any(String), files: undefined }))
    expect(exportVideo).not.toHaveBeenCalled()
    expect(downloadBlob).not.toHaveBeenCalled()
  })

  it('shares an already prepared file through the native sheet', async () => {
    const share = vi.fn(async () => {})
    vi.stubGlobal('navigator', { ...navigator, share, canShare: () => true })
    setPrepared(key, { ...video, aspect: 'landscape', source: 'studio' })
    await mount()
    await act(async () => button('Share video').click())
    await act(async () => button('More sharing options').click())
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ files: [expect.any(File)] }))
    expect(host.textContent).toContain('Shared')
    expect(exportVideo).not.toHaveBeenCalled()
  })

  it('keeps link sharing available when the browser cannot export video', async () => {
    detectExportSupport.mockResolvedValue({ mp4: false, webm: false, preferred: null })
    await mount()
    await act(async () => button('Download video').click())
    await vi.waitFor(() => expect(host.textContent).toContain('This browser cannot export video'))
    expect(button('Download video').disabled).toBe(true)
    await act(async () => button('Share video').click())
    expect(host.querySelectorAll('.vt-share-networks a')).toHaveLength(4)
    expect(exportVideo).not.toHaveBeenCalled()
  })

  it('allows retrying a failed download', async () => {
    exportVideo.mockRejectedValueOnce(new Error('Encoder failed')).mockResolvedValueOnce(video)
    await mount()
    await act(async () => button('Download video').click())
    await vi.waitFor(() => expect(host.textContent).toContain('We couldn’t make the video file'))
    await act(async () => button('Retry download').click())
    await vi.waitFor(() => expect(downloadBlob).toHaveBeenCalledWith(video.blob, video.fileName))
    expect(exportVideo).toHaveBeenCalledTimes(2)
  })

  it('cancels a pending render when the end screen closes', async () => {
    let finish: (v: unknown) => void = () => {}
    exportVideo.mockReturnValue(new Promise((r) => (finish = r)))
    await mount()
    await act(async () => button('Download video').click())
    await vi.waitFor(() => expect(exportVideo).toHaveBeenCalled())
    const signal = exportVideo.mock.calls[0]![0].signal as AbortSignal
    await act(async () => root.render(<div />))
    expect(signal.aborted).toBe(true)
    await act(async () => finish(video))
    expect(getPrepared(key)).toBeUndefined()
    expect(downloadBlob).not.toHaveBeenCalled()
  })

  it('upsells a public link from the share options and uses it once created', async () => {
    canPublishSnapshot.mockReturnValue(true)
    publishPublicShare.mockResolvedValue('https://example.test/#/share/octocat?year=2025')
    await mount()
    await act(async () => button('Share video').click())
    expect(host.querySelector('[data-testid="theater-publish"]')).not.toBeNull()
    await act(async () => button('Create public link').click())
    await vi.waitFor(() => expect(publishPublicShare).toHaveBeenCalledWith(stats, false))
    await vi.waitFor(() => expect(host.querySelector('[data-testid="theater-publish"]')).toBeNull())
    expect(host.textContent).toContain('Your public link is live')
    const x = host.querySelector<HTMLAnchorElement>('a[aria-label^="Share on X"]')
    expect(x?.href).toContain(encodeURIComponent('https://example.test/#/share/octocat?year=2025'))
  })

  it('keeps publishing after the theater closes and remembers the link', async () => {
    canPublishSnapshot.mockReturnValue(true)
    let finish: (v: string) => void = () => {}
    publishPublicShare.mockReturnValue(new Promise((r) => (finish = r)))
    await mount()
    await act(async () => button('Share video').click())
    await act(async () => button('Create public link').click())
    expect(host.querySelector('[data-testid="theater-publish-background"]')).not.toBeNull()
    await act(async () => root.render(<div />))
    await act(async () => finish('https://example.test/#/share/octocat?year=2025'))
    expect(getPublishJob(stats.username, stats.year)).toMatchObject({ status: 'done', url: 'https://example.test/#/share/octocat?year=2025' })
    await mount()
    await act(async () => button('Share video').click())
    expect(host.querySelector('[data-testid="theater-publish"]')).toBeNull()
    expect(publishPublicShare).toHaveBeenCalledTimes(1)
  })

  it('does not upsell when the visitor cannot publish', async () => {
    canPublishSnapshot.mockReturnValue(false)
    await mount()
    await act(async () => button('Share video').click())
    expect(host.querySelector('[data-testid="theater-publish"]')).toBeNull()
  })
})
