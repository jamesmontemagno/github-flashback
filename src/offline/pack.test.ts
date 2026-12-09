import { strToU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { withLocalCopilot } from '../copilotCli/blend.ts'
import { exampleUsage } from '../copilotCli/fixture.ts'
import { sampleStats } from '../stats/sample.ts'
import { findRenderedVideo, offlineFileName, packOffline } from './pack.ts'
import { readSavedBytes } from './unpack.ts'

const pngBytes = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])
const deps = {
  render: async () => new Blob([pngBytes], { type: 'image/png' }),
  yieldToUi: async () => undefined,
}
const savedAt = new Date('2026-03-14T12:00:00Z')
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes)

describe('offlineFileName', () => {
  it('names the file after the year and the user', () => {
    expect(offlineFileName({ year: 2025, username: 'Octo-Cat' })).toBe('github-unwrapped-2025-octo-cat-offline.zip')
    expect(offlineFileName({ year: 2024, username: 'a_b.c' })).toBe('github-unwrapped-2024-a-b-c-offline.zip')
  })
})

describe('packOffline', () => {
  it('never writes a local Copilot export into the ZIP, the data file or the page', async () => {
    const stats = withLocalCopilot(sampleStats('heavy', 2025), exampleUsage(2025, new Date(2026, 0, 1)))
    expect(stats.localCopilot).toBeDefined()
    const result = await packOffline({ stats, savedAt, deps, video: null, sizes: ['square'] })
    const files = unzipSync(result.bytes)
    expect(text(files['unwrapped.json']!)).not.toContain('localCopilot')
    expect(text(files['index.html']!)).not.toContain('localCopilot')
    expect(JSON.parse(text(files['unwrapped.json']!)).stats.localCopilot).toBeUndefined()
  })
  it('builds a ZIP with the page, the data, every card and a readme', async () => {
    const stats = sampleStats('heavy', 2025)
    const progress: [number, number][] = []
    const result = await packOffline({ stats, savedAt, deps, video: null, onProgress: (done, total) => progress.push([done, total]) })
    const files = unzipSync(result.bytes)

    expect(result.fileName).toBe('github-unwrapped-2025-octocat-offline.zip')
    expect(result.hasVideo).toBe(false)
    expect(Object.keys(files).sort()).toEqual([...result.entries].sort())
    expect(files['index.html']).toBeDefined()
    expect(files['unwrapped.json']).toBeDefined()
    expect(files['README.txt']).toBeDefined()
    expect(Object.keys(files).some((name) => name.startsWith('video.'))).toBe(false)

    const images = Object.keys(files).filter((name) => name.startsWith('images/'))
    expect(images.length).toBe(result.imageCount)
    expect(images).toContain('images/landscape-01-summary.png')
    for (const size of ['landscape', 'square', 'portrait', 'story']) expect(images.some((name) => name.startsWith(`images/${size}-01-`))).toBe(true)
    for (const name of images) {
      expect(name).toMatch(/^images\/(landscape|square|portrait|story)-\d\d-[a-z0-9-]+\.png$/)
      expect(Array.from(files[name]!)).toEqual(Array.from(pngBytes))
    }

    expect(progress[0]).toEqual([0, images.length + 1])
    expect(progress.at(-1)).toEqual([images.length + 1, images.length + 1])
  })

  it('writes an index.html that links each saved image and a readme that explains it', async () => {
    const stats = sampleStats('heavy', 2025)
    const result = await packOffline({ stats, savedAt, deps, video: null })
    const files = unzipSync(result.bytes)
    const html = text(files['index.html']!)
    for (const name of result.entries.filter((entry) => entry.startsWith('images/'))) expect(html).toContain(`src="${name}"`)
    expect(html).toContain('Saved on March 14, 2026 from GitHub Unwrapped')
    const readme = text(files['README.txt']!)
    expect(readme).toContain('index.html')
    expect(readme).toContain('Open a saved Unwrapped')
    expect(readme).not.toMatch(/\u2014/)
  })

  it('round-trips the stats through the unpacker', async () => {
    for (const variant of ['heavy', 'light', 'no-copilot', 'boost'] as const) {
      const stats = sampleStats(variant, 2025)
      const result = await packOffline({ stats, savedAt, deps, video: null, sizes: ['landscape'] })
      const saved = readSavedBytes(result.bytes)
      expect(saved.stats).toEqual(JSON.parse(JSON.stringify(stats)))
      expect(saved.savedAt).toBe(savedAt.toISOString())
    }
  })

  it('stores PNGs and video without recompressing them', async () => {
    const stats = sampleStats('heavy', 2025)
    const video = { blob: new Blob([strToU8('not really a video')], { type: 'video/mp4' }), fileName: 'github-unwrapped-2025-octocat.mp4' }
    const result = await packOffline({ stats, savedAt, deps, video, sizes: ['square'] })
    expect(result.hasVideo).toBe(true)
    expect(result.entries).toContain('video.mp4')
    const files = unzipSync(result.bytes)
    expect(text(files['video.mp4']!)).toBe('not really a video')
    expect(text(files['index.html']!)).toContain('href="video.mp4"')
    expect(text(files['README.txt']!)).toContain('video.mp4')
    // Method 0 = stored, in the local header (offset 8) of the first entry.
    const first = result.bytes
    expect(first[8]! | (first[9]! << 8)).toBe(0)
  })

  it('names a WebM recording video.webm', async () => {
    const stats = sampleStats('heavy', 2025)
    const result = await packOffline({ stats, savedAt, deps, sizes: ['square'], video: { blob: new Blob(['x']), fileName: 'clip.WEBM' } })
    expect(result.entries).toContain('video.webm')
    expect(result.entries).not.toContain('video.mp4')
  })

  it('never writes anything that is not in the stats', async () => {
    const stats = sampleStats('boost', 2025)
    const result = await packOffline({ stats, savedAt, deps, video: null, sizes: ['square'] })
    const files = unzipSync(result.bytes)
    const envelope = JSON.parse(text(files['unwrapped.json']!)) as Record<string, unknown>
    expect(Object.keys(envelope).sort()).toEqual(['app', 'format', 'savedAt', 'siteUrl', 'stats'])
    expect(envelope.app).toBe('github-wrapped')
    expect(envelope.format).toBe(1)
    expect(JSON.stringify(envelope)).not.toMatch(/ghp_|github_pat_|token/i)
  })

  it('stops when cancelled', async () => {
    const controller = new AbortController()
    const run = packOffline({
      stats: sampleStats('heavy', 2025),
      savedAt,
      video: null,
      signal: controller.signal,
      deps: {
        render: async () => {
          controller.abort()
          return new Blob([pngBytes])
        },
        yieldToUi: async () => undefined,
      },
    })
    await expect(run).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('does not find a video when none was rendered', () => {
    expect(findRenderedVideo({ username: 'nobody-here', year: 1999 })).toBeUndefined()
  })
})
