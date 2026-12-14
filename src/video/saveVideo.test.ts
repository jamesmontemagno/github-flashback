import { afterEach, describe, expect, it, vi } from 'vitest'
import { AbortedError } from '../data/errors.ts'
import { openSaveTarget } from './saveVideo.ts'
import { holdStep, stubDismissedSavePicker, stubLinkDownloads, stubSavePicker } from './testSavePicker.ts'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const video = new Blob(['video'], { type: 'video/mp4' })

describe('opening the Save dialog', () => {
  it('asks for a file named for the video, starting in the downloads folder', async () => {
    const { picker } = stubSavePicker()
    await openSaveTarget('github-flashback-2025-octocat-landscape.mp4', 'mp4')
    expect(picker).toHaveBeenCalledWith({
      suggestedName: 'github-flashback-2025-octocat-landscape.mp4',
      id: 'flashback-video',
      startIn: 'downloads',
      excludeAcceptAllOption: true,
      types: [{ description: 'MP4 video', accept: { 'video/mp4': ['.mp4'] } }],
    })
  })

  it('writes the video into the chosen file, under the name the person gave it', async () => {
    const { file, writable, written } = stubSavePicker({ name: 'my-year.mp4' })
    const target = await openSaveTarget('github-flashback-2025-octocat-landscape.mp4', 'mp4')
    const outcome = await target!.save(video, 'github-flashback-2025-octocat-landscape.mp4')
    expect(outcome).toEqual({ how: 'saved', fileName: 'my-year.mp4' })
    expect(written).toEqual([video])
    expect(writable.close).toHaveBeenCalledOnce()
    expect(file.remove).not.toHaveBeenCalled()
  })

  it('gives no target when the person dismisses the dialog', async () => {
    stubDismissedSavePicker(5000)
    await expect(openSaveTarget('a.mp4', 'mp4')).resolves.toBeNull()
  })

  it.each([
    ['a dialog that is blocked at once', () => stubDismissedSavePicker(0)],
    ['a dialog that fails to open', () => vi.stubGlobal('showSaveFilePicker', vi.fn().mockRejectedValue(new DOMException('Not allowed', 'SecurityError')))],
    ['a browser with no Save dialog', () => {}],
  ])('downloads the video instead with %s', async (_name, setUp) => {
    setUp()
    const downloads = stubLinkDownloads()
    const target = await openSaveTarget('a.mp4', 'mp4')
    expect(await target!.save(video, 'a.mp4')).toEqual({ how: 'downloaded', fileName: 'a.mp4' })
    expect(downloads).toEqual(['a.mp4'])
  })
})

describe('saving to the chosen file', () => {
  it('downloads the video, and removes the empty file, when the render is in another format than the file', async () => {
    const { file } = stubSavePicker({ name: 'a.webm' })
    const downloads = stubLinkDownloads()
    const target = await openSaveTarget('a.webm', 'webm')
    expect(await target!.save(video, 'a.mp4')).toEqual({ how: 'downloaded', fileName: 'a.mp4' })
    expect(file.createWritable).not.toHaveBeenCalled()
    expect(file.remove).toHaveBeenCalledOnce()
    expect(downloads).toEqual(['a.mp4'])
  })

  it.each([
    ['cannot be opened for writing', (s: ReturnType<typeof stubSavePicker>) => s.file.createWritable.mockRejectedValue(new Error('Permission revoked'))],
    ['fills up while it is written', (s: ReturnType<typeof stubSavePicker>) => s.writable.write.mockRejectedValue(new Error('Disk full'))],
  ])('downloads the video instead when the file %s', async (_name, fail) => {
    const picked = stubSavePicker()
    fail(picked)
    const downloads = stubLinkDownloads()
    const target = await openSaveTarget('a.mp4', 'mp4')
    expect(await target!.save(video, 'a.mp4')).toEqual({ how: 'downloaded', fileName: 'a.mp4' })
    expect(downloads).toEqual(['a.mp4'])
    expect(picked.file.remove).toHaveBeenCalledOnce()
  })

  it('removes the empty file the dialog created when the video is given up on', async () => {
    const { file } = stubSavePicker()
    const target = await openSaveTarget('a.mp4', 'mp4')
    await target!.discard()
    expect(file.remove).toHaveBeenCalledOnce()
  })

  it('keeps a file that already has content, which the person chose to replace', async () => {
    const { file } = stubSavePicker({ existing: 'last year' })
    const target = await openSaveTarget('a.mp4', 'mp4')
    await target!.discard()
    expect(file.remove).not.toHaveBeenCalled()
  })
})

describe('cancelling a save', () => {
  type Picked = ReturnType<typeof stubSavePicker>

  it.each(['open', 'write'] as const)('abandons the file without committing it when cancelled during its %s step', async (step) => {
    const picked = stubSavePicker({ existing: 'last year' })
    const downloads = stubLinkDownloads()
    const { began, release } = holdStep(picked, step)
    const controller = new AbortController()
    const target = await openSaveTarget('a.mp4', 'mp4')
    const saving = target!.save(video, 'a.mp4', controller.signal)
    await began
    controller.abort()
    release()
    await expect(saving).rejects.toBeInstanceOf(AbortedError)
    expect(picked.writable.write).toHaveBeenCalledTimes(step === 'open' ? 0 : 1)
    expect(picked.writable.abort).toHaveBeenCalledOnce()
    expect(picked.writable.close).not.toHaveBeenCalled()
    expect(downloads).toEqual([])
  })

  it.each([
    ['cannot be opened for writing', (s: Picked, cancel: () => void) => s.file.createWritable.mockImplementation(async () => {
      cancel()
      throw new Error('Permission revoked')
    })],
    ['fills up while it is written', (s: Picked, cancel: () => void) => s.writable.write.mockImplementation(async () => {
      cancel()
      throw new Error('Disk full')
    })],
  ])('rejects without a download or touching the file when the file %s as the person cancels', async (_name, fail) => {
    const picked = stubSavePicker()
    const downloads = stubLinkDownloads()
    const controller = new AbortController()
    fail(picked, () => controller.abort())
    const target = await openSaveTarget('a.mp4', 'mp4')
    await expect(target!.save(video, 'a.mp4', controller.signal)).rejects.toBeInstanceOf(AbortedError)
    expect(picked.writable.close).not.toHaveBeenCalled()
    expect(picked.file.remove).not.toHaveBeenCalled()
    expect(downloads).toEqual([])
  })

  it('downloads nothing in a browser with no Save dialog once the save is cancelled', async () => {
    const downloads = stubLinkDownloads()
    const controller = new AbortController()
    controller.abort()
    const target = await openSaveTarget('a.mp4', 'mp4')
    await expect(target!.save(video, 'a.mp4', controller.signal)).rejects.toBeInstanceOf(AbortedError)
    expect(downloads).toEqual([])
  })

  it('downloads nothing when the save is cancelled while the empty file is being removed', async () => {
    const { file } = stubSavePicker({ name: 'a.webm' })
    const downloads = stubLinkDownloads()
    const controller = new AbortController()
    file.remove.mockImplementation(async () => controller.abort())
    const target = await openSaveTarget('a.webm', 'webm')
    await expect(target!.save(video, 'a.mp4', controller.signal)).rejects.toBeInstanceOf(AbortedError)
    expect(downloads).toEqual([])
  })

  it('does not open the chosen file once the save is cancelled', async () => {
    const { file } = stubSavePicker()
    const controller = new AbortController()
    controller.abort()
    const target = await openSaveTarget('a.mp4', 'mp4')
    await expect(target!.save(video, 'a.mp4', controller.signal)).rejects.toBeInstanceOf(AbortedError)
    expect(file.createWritable).not.toHaveBeenCalled()
  })
})
