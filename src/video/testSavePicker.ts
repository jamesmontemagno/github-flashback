/** Test helpers for saving a video: stand-ins for the browser's Save dialog, for a plain download, and for a finished export. */
import { vi } from 'vitest'
import type { ExportResult } from './types.ts'

/** A finished export, as `exportVideo` resolves it. */
export const renderedVideo = (fileName = 'github-flashback-2024-octocat-vertical.mp4'): ExportResult => ({
  blob: new Blob(['video'], { type: 'video/mp4' }),
  mime: 'video/mp4',
  extension: 'mp4',
  codec: 'avc1.640028',
  durationSeconds: 2,
  hasAudio: false,
  fileName,
})

/** A Save dialog that returns a file, and records what it was asked for and what is written into the file. */
export function stubSavePicker({ name = 'my-flashback.mp4', existing = '' } = {}) {
  const written: Blob[] = []
  const writable = {
    write: vi.fn(async (blob: Blob) => {
      written.push(blob)
    }),
    close: vi.fn(async () => {}),
    abort: vi.fn(async () => {}),
  }
  const file = {
    name,
    getFile: vi.fn(async () => new File([existing], name)),
    remove: vi.fn(async () => {}),
    createWritable: vi.fn(async () => writable),
  }
  const picker = vi.fn(async (_options: unknown) => file)
  vi.stubGlobal('showSaveFilePicker', picker)
  return { picker, file, writable, written }
}

/**
 * Makes one step of writing the picked file wait for `release()`, and resolves `began` as that step starts, so a test
 * can cancel while a save is under way.
 */
export function holdStep(
  { file, writable, written }: ReturnType<typeof stubSavePicker>,
  step: 'open' | 'write',
) {
  let release!: () => void
  let begin!: () => void
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  const began = new Promise<void>((resolve) => {
    begin = resolve
  })
  if (step === 'open') {
    file.createWritable.mockImplementation(async () => {
      begin()
      await held
      return writable
    })
  } else {
    writable.write.mockImplementation(async (blob: Blob) => {
      begin()
      await held
      written.push(blob)
    })
  }
  return { began, release }
}

/**
 * A Save dialog that rejects with AbortError after `thinkMs` on the clock. A person dismissing the dialog takes a
 * while; a dialog that is blocked, or has no display to open on, rejects at once (`thinkMs` 0).
 */
export function stubDismissedSavePicker(thinkMs: number) {
  let clock = 0
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  const picker = vi.fn(async (_options: unknown) => {
    clock += thinkMs
    throw new DOMException('The user aborted a request.', 'AbortError')
  })
  vi.stubGlobal('showSaveFilePicker', picker)
  return picker
}

/** Records the file names of downloads made through a link; jsdom has neither object URLs nor downloads. */
export function stubLinkDownloads(): string[] {
  const names: string[] = []
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:video'), revokeObjectURL: vi.fn() }))
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    names.push(this.download)
  })
  return names
}
