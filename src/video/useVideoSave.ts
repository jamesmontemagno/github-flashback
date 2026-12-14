import { useEffect, useRef, useState } from 'react'
import { AbortedError } from '../data/errors.ts'
import { exportFileName } from './export/filename.ts'
import { openSaveTarget, type SaveOutcome, type SaveTarget } from './saveVideo.ts'
import type { ExportMeta, ExportProgress, ExportResult, ExportSupport, VideoProject } from './types.ts'

export const exportPhaseLabel: Record<ExportProgress['phase'], string> = {
  preparing: 'Preparing…',
  rendering: 'Rendering frames…',
  encoding: 'Encoding…',
  muxing: 'Packaging…',
  done: 'Done',
}

const UNKNOWN_SUPPORT: ExportSupport = {
  mp4: false,
  webm: false,
  preferred: null,
  reason: 'We could not check video export support. Reload this page to try again.',
}

export interface VideoSaveOptions {
  project: VideoProject
  /** Resolves to the soundtrack, or null for a silent video. */
  audio: () => Promise<AudioBuffer | null>
  meta: ExportMeta
  /** Whether to check what this browser can export. The studio does at once; the theater waits for the film to end. */
  probe?: boolean
  /** Called with each new render, before it is saved. */
  onExport?: (result: ExportResult) => void
}

export interface VideoSave {
  /** Null until the browser has been checked. */
  support: ExportSupport | null
  canExport: boolean
  /** MP4, or WebM where that is all this browser can make. */
  formatLabel: 'MP4' | 'WebM'
  /** From the click until the file is saved, including while the Save dialog is open. */
  busy: boolean
  progress: ExportProgress | null
  error: string | null
  saved: SaveOutcome | null
  /** Opens the Save dialog, renders the video, and writes it there. Call it straight from the click. */
  start: () => void
  cancel: () => void
}

/**
 * Renders the project to a video file and saves it with no preview step. The Save dialog opens first, from the click,
 * because the render takes too long for the browser to still allow it afterwards. Starting again after a save reuses
 * the render, so a second copy costs only another trip through the dialog.
 */
export function useVideoSave({ project, audio, meta, probe = true, onExport }: VideoSaveOptions): VideoSave {
  const [support, setSupport] = useState<ExportSupport | null>(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<ExportProgress | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<SaveOutcome | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const renderRef = useRef<ExportResult | null>(null)
  const latest = useRef({ project, audio, meta, onExport })
  useEffect(() => {
    latest.current = { project, audio, meta, onExport }
  })

  // A different project starts clean; reset during render so no frame shows the previous one's outcome.
  const [shownProject, setShownProject] = useState(project)
  if (shownProject !== project) {
    setShownProject(project)
    setBusy(false)
    setProgress(null)
    setError(null)
    setSaved(null)
  }
  useEffect(
    () => () => {
      abortRef.current?.abort()
      abortRef.current = null
      renderRef.current = null
    },
    [project],
  )

  useEffect(() => {
    if (!probe || support) return
    let alive = true
    import('./export/index.ts')
      .then((m) => m.detectExportSupport())
      .then((s) => alive && setSupport(s))
      .catch(() => alive && setSupport(UNKNOWN_SUPPORT))
    return () => {
      alive = false
    }
  }, [probe, support])

  const start = () => {
    const format = support?.preferred
    if (abortRef.current || !format) return
    const { project, audio, meta, onExport } = latest.current
    const ac = new AbortController()
    abortRef.current = ac
    const current = () => abortRef.current === ac
    setBusy(true)
    setError(null)
    setProgress(null)
    void (async () => {
      let target: SaveTarget | null = null
      try {
        const rendered = renderRef.current
        target = await openSaveTarget(rendered?.fileName ?? exportFileName(project.aspect, format, meta), rendered?.extension ?? format)
        if (!target) return
        if (ac.signal.aborted) throw new AbortedError()
        let result = rendered
        if (!result) {
          setProgress({ phase: 'preparing', fraction: 0 })
          const [exp, buffer] = await Promise.all([import('./export/index.ts'), audio()])
          await project.preload()
          if (ac.signal.aborted) throw new AbortedError()
          result = await exp.exportVideo({
            project,
            audio: buffer,
            meta,
            videoBitrate: project.size.width >= 1920 ? 6_000_000 : 4_500_000,
            onProgress: (p) => {
              if (current()) setProgress(p)
            },
            signal: ac.signal,
          })
          if (ac.signal.aborted) throw new AbortedError()
          renderRef.current = result
          onExport?.(result)
        }
        const outcome = await target.save(result.blob, result.fileName, ac.signal)
        if (current()) setSaved(outcome)
      } catch (cause) {
        await target?.discard()
        if (current() && !ac.signal.aborted) setError(cause instanceof Error ? cause.message : 'Export failed')
      } finally {
        if (current()) {
          abortRef.current = null
          setBusy(false)
          setProgress(null)
        }
      }
    })()
  }

  return {
    support,
    canExport: !!support && (support.mp4 || support.webm),
    formatLabel: support?.preferred === 'webm' ? 'WebM' : 'MP4',
    busy,
    progress,
    error,
    saved,
    start,
    cancel: () => abortRef.current?.abort(),
  }
}
