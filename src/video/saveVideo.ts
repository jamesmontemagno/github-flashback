/**
 * Where a finished video goes. Chrome and Edge open their own Save dialog; other browsers download straight to the
 * downloads folder. A browser only opens the dialog while the click that asked for it is fresh, which a long render
 * outlasts, so callers ask for a target first and render second.
 */
import { downloadBlob } from '../app/downloadBlob.ts'
import { AbortedError } from '../data/errors.ts'
import type { ExportFormat } from './types.ts'

interface SaveFilePickerOptions {
  suggestedName: string
  id: string
  startIn: 'downloads'
  excludeAcceptAllOption: boolean
  types: { description: string; accept: Record<string, string[]> }[]
}

/** The file the person chose, as far as saving needs it. `remove` is missing from some browsers' typings and builds. */
type PickedFile = FileSystemFileHandle & { remove?: () => Promise<void> }
type SaveFilePicker = (options: SaveFilePickerOptions) => Promise<PickedFile>

/** A dialog dismissed faster than anyone could answer it never showed: it is blocked by policy, or there is no display. */
const MIN_DIALOG_MS = 250

const FILE_TYPES: Record<ExportFormat, { mime: string; description: string }> = {
  mp4: { mime: 'video/mp4', description: 'MP4 video' },
  webm: { mime: 'video/webm', description: 'WebM video' },
}

export interface SaveOutcome {
  /** `saved` went to the file the person chose; `downloaded` went through the browser's download. */
  how: 'saved' | 'downloaded'
  fileName: string
}

export interface SaveTarget {
  /**
   * Writes the finished file. If the chosen file cannot take it, the video downloads instead of being lost. Rejects with
   * `AbortedError` when `signal` aborts before the file is committed, which leaves the chosen file as it was.
   */
  save(blob: Blob, fileName: string, signal?: AbortSignal): Promise<SaveOutcome>
  /** Gives up before saving and removes the empty file the Save dialog left behind. */
  discard(): Promise<void>
}

export const savedMessage = ({ how, fileName }: SaveOutcome): string =>
  how === 'saved' ? `Saved ${fileName}.` : `Downloaded ${fileName}. Find it in your downloads folder.`

const extensionOf = (name: string): string => {
  const dot = name.lastIndexOf('.')
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase()
}

const throwIfAborted = (signal?: AbortSignal): void => {
  if (signal?.aborted) throw new AbortedError()
}

const downloadTarget: SaveTarget = {
  save: async (blob, fileName, signal) => {
    throwIfAborted(signal)
    downloadBlob(blob, fileName)
    return { how: 'downloaded', fileName }
  },
  discard: async () => {},
}

function fileTarget(file: PickedFile): SaveTarget {
  const discard = async () => {
    try {
      // The dialog creates a new file empty. One with content is an existing file the person chose to replace: keep it.
      if ((await file.getFile()).size === 0) await file.remove?.()
    } catch {
      // A stray empty file is a nuisance, not a failure.
    }
  }
  const download: SaveTarget['save'] = async (blob, fileName, signal) => {
    await discard()
    return downloadTarget.save(blob, fileName, signal)
  }
  return {
    discard,
    async save(blob, fileName, signal) {
      throwIfAborted(signal)
      const chosen = extensionOf(file.name)
      // The render ended up in a different container than the one the dialog was asked for.
      if (chosen && chosen !== extensionOf(fileName)) return download(blob, fileName, signal)
      try {
        const writable = await file.createWritable()
        try {
          // A cancel is honored until close() commits the file. A write locks the stream, so the signal is checked
          // between the steps rather than during one.
          throwIfAborted(signal)
          await writable.write(blob)
          throwIfAborted(signal)
          await writable.close()
        } catch (error) {
          await writable.abort().catch(() => {})
          throw error
        }
        return { how: 'saved', fileName: file.name }
      } catch {
        // A cancelled save is over; it must not fall back to a download.
        throwIfAborted(signal)
        // A full disk or a revoked permission: the video is still in hand, so download it rather than lose it.
        return download(blob, fileName, signal)
      }
    },
  }
}

/**
 * Opens the Save dialog where the browser has one, or resolves at once with a plain download where it does not.
 * Resolves to null when the dialog is dismissed. Call it straight from the click, before any other `await`.
 */
export async function openSaveTarget(suggestedName: string, format: ExportFormat): Promise<SaveTarget | null> {
  const pick = (globalThis as { showSaveFilePicker?: SaveFilePicker }).showSaveFilePicker
  if (typeof pick !== 'function') return downloadTarget
  const { mime, description } = FILE_TYPES[format]
  const asked = performance.now()
  try {
    const file = await pick.call(globalThis, {
      suggestedName,
      id: 'flashback-video',
      startIn: 'downloads',
      excludeAcceptAllOption: true,
      types: [{ description, accept: { [mime]: [`.${format}`] } }],
    })
    return fileTarget(file)
  } catch (error) {
    const dismissed = (error as { name?: string } | null)?.name === 'AbortError' && performance.now() - asked >= MIN_DIALOG_MS
    // Any other refusal (a frame that may not open dialogs, a stale click) still leaves the download.
    return dismissed ? null : downloadTarget
  }
}
