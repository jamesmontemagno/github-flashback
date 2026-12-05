import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { WrappedStats } from '../stats/types.ts'
import type { VideoAspectId } from '../render/types.ts'
import type { ExportProgress, VideoProject } from './types.ts'
import { Icon } from '../app/components/icons.tsx'
import { downloadBlob } from '../cards/export.ts'
import { buildShareText } from '../stats/copy.ts'
import { deepLinkFor } from '../share/link.ts'
import { buildNetworkIntent } from '../share/intents.ts'
import { nativeShare } from '../share/flow.ts'
import { getPrepared, getVersion, mainFlavor, setPrepared, subscribe, videoKey } from '../share/exportStore.ts'
import type { PreparedVideo } from '../share/exportStore.ts'

type Pending = 'download' | 'share' | null

const fileOf = (v: PreparedVideo) => new File([v.blob], v.fileName, { type: v.blob.type || 'video/mp4' })
const canShareFiles = (file: File) => {
  try {
    return typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })
  } catch {
    return false
  }
}

/**
 * Download + share on the theater's end screen. The MP4 starts rendering as soon as the video ends, so by the time the
 * viewer reaches for a button it is usually ready and each action is a single click.
 */
export default function TheaterSave({ stats, project, aspect, audio }: {
  stats: WrappedStats
  project: VideoProject
  aspect: VideoAspectId
  audio: () => Promise<AudioBuffer | null>
}) {
  const key = videoKey(stats.username, stats.year, aspect, mainFlavor(stats))
  useSyncExternalStore(subscribe, getVersion, getVersion)
  const prepared = getPrepared(key)
  const [progress, setProgress] = useState<ExportProgress | null>(null)
  const [unsupported, setUnsupported] = useState(false)
  const [status, setStatus] = useState('')
  const [failed, setFailed] = useState(false)
  const [pending, setPending] = useState<Pending>(null)
  const pendingRef = useRef<Pending>(null)

  const queue = (p: Pending) => {
    pendingRef.current = p
    setPending(p)
  }

  const download = (v: PreparedVideo) => {
    downloadBlob(v.blob, v.fileName)
    setStatus('Downloaded. Find it in your downloads folder.')
  }

  /** `fresh` is true when this runs straight from a click, so opening a composer tab is allowed. */
  const share = async (v: PreparedVideo, fresh: boolean) => {
    const file = fileOf(v)
    const link = deepLinkFor(stats)
    const text = buildShareText(stats, link)
    const title = `My ${stats.year} GitHub Wrapped`
    if (canShareFiles(file)) {
      const res = await nativeShare({ files: [file], text, url: link, title })
      if (res.status === 'shared') setStatus('Shared. Thanks for spreading the word!')
      else if (res.status === 'failed') setStatus(res.reason === 'blocked' && !fresh ? 'Your video is ready. Tap Share again to open the share sheet.' : res.message)
      return
    }
    downloadBlob(v.blob, v.fileName)
    const href = fresh ? buildNetworkIntent('x', { text, url: link }).href : null
    if (href) window.open(href, '_blank', 'noopener,noreferrer')
    setStatus(href ? 'Video downloaded and X opened. Attach the video to your post.' : 'Video downloaded. Attach it to your post on any network.')
  }

  const runPending = useRef<(v: PreparedVideo) => void>(() => {})
  useEffect(() => {
    runPending.current = (v) => {
      const p = pendingRef.current
      queue(null)
      if (p === 'download') download(v)
      else if (p === 'share') void share(v, false)
    }
  })

  useEffect(() => {
    if (getPrepared(key)) return
    const ac = new AbortController()
    void (async () => {
      try {
        const exp = await import('./export/index.ts')
        const support = await exp.detectExportSupport()
        if (ac.signal.aborted) return
        if (!support.mp4 && !support.webm) {
          setUnsupported(true)
          return
        }
        setProgress({ phase: 'preparing', fraction: 0 })
        const buf = await audio()
        await project.preload()
        if (ac.signal.aborted) return
        const res = await exp.exportVideo({
          project,
          audio: buf,
          meta: { username: stats.username, year: stats.year },
          videoBitrate: project.size.width >= 1920 ? 6_000_000 : 4_500_000,
          onProgress: (p) => !ac.signal.aborted && setProgress(p),
          signal: ac.signal,
        })
        if (ac.signal.aborted) return
        const video: PreparedVideo = { blob: res.blob, fileName: res.fileName, aspect, source: 'studio' }
        setPrepared(key, video)
        runPending.current(video)
      } catch {
        if (ac.signal.aborted) return
        queue(null)
        setFailed(true)
        setStatus('We couldn’t make the video file in this browser. Your stats and cards still work.')
      } finally {
        if (!ac.signal.aborted) setProgress(null)
      }
    })()
    return () => ac.abort()
  }, [key, project, aspect, audio, stats.username, stats.year])

  if (unsupported || (failed && !prepared)) return failed ? <p className="vt-save-status" role="status">{status}</p> : null

  const pct = Math.round((progress?.fraction ?? 0) * 100)
  const busy = !prepared
  const onDownload = () => (prepared ? download(prepared) : queue('download'))
  const onShare = () => (prepared ? void share(prepared, true) : queue('share'))

  return (
    <div className="vt-save" data-testid="theater-save">
      <div className="vt-save-actions">
        <button type="button" className="vt-btn vt-btn--save" onClick={onDownload} aria-busy={pending === 'download'}>
          <Icon name="download" size={18} />
          {pending === 'download' ? 'Downloading when ready…' : 'Download video'}
        </button>
        <button type="button" className="vt-btn vt-btn--save" onClick={onShare} aria-busy={pending === 'share'}>
          <Icon name="share" size={18} />
          {pending === 'share' ? 'Sharing when ready…' : 'Share video'}
        </button>
      </div>
      {busy && progress && (
        <div className="vt-save-progress" role="progressbar" aria-label="Preparing your video file" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          <span style={{ width: `${pct}%` }} />
        </div>
      )}
      <p className="vt-save-status" role="status" aria-live="polite">
        {status || (busy && progress ? `Making your video file · ${pct}%` : '')}
      </p>
    </div>
  )
}
