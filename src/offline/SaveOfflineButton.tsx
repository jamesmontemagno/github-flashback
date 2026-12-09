import { Button, Heading } from '@primer/react-brand/esm'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Icon } from '../app/components/icons.tsx'
import { downloadBlob } from '../cards/export.ts'
import { getVersion, subscribe } from '../share/exportStore.ts'
import type { WrappedStats } from '../stats/types.ts'
import { findRenderedVideo } from './bundleInfo.ts'
import { includesPrivateWork } from './savedInfo.ts'
import './offline.css'

type State =
  | { phase: 'idle' }
  | { phase: 'busy'; done: number; total: number }
  | { phase: 'done'; fileName: string; withVideo: boolean }
  | { phase: 'error'; message: string }

/**
 * "Save for offline": builds the ZIP (page, data, cards and, if one was already rendered, the video) on this device
 * and downloads it. The builder is loaded on click, so none of it weighs on the first page load.
 */
export function SaveOfflineButton({ stats }: { stats: WrappedStats }) {
  const [state, setState] = useState<State>({ phase: 'idle' })
  const abort = useRef<AbortController | null>(null)
  // A video rendered while this panel is open changes the hint below.
  useSyncExternalStore(subscribe, getVersion)
  const hasVideo = findRenderedVideo(stats) !== undefined
  const privateWork = includesPrivateWork(stats)
  const busy = state.phase === 'busy'

  useEffect(() => () => abort.current?.abort(), [])

  const save = async () => {
    if (busy) return
    const controller = new AbortController()
    abort.current = controller
    setState({ phase: 'busy', done: 0, total: 0 })
    try {
      const { packOffline } = await import('./pack.ts')
      const result = await packOffline({
        stats,
        signal: controller.signal,
        onProgress: (done, total) => setState({ phase: 'busy', done, total }),
      })
      if (controller.signal.aborted) return
      // The byte view is always backed by a plain ArrayBuffer here.
      downloadBlob(new Blob([result.bytes as BlobPart], { type: 'application/zip' }), result.fileName)
      setState({ phase: 'done', fileName: result.fileName, withVideo: result.hasVideo })
    } catch (error) {
      if (controller.signal.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
        setState({ phase: 'idle' })
        return
      }
      console.error(error)
      setState({ phase: 'error', message: 'Could not build the offline file. Please try again.' })
    }
  }

  const status =
    state.phase === 'busy'
      ? state.total > 0
        ? `Building ${state.done}/${state.total}…`
        : 'Getting ready…'
      : state.phase === 'done'
        ? `Saved ${state.fileName}${state.withVideo ? ', with your video' : ''}. Double-click index.html inside to read it offline.`
        : ''

  return (
    <div className="of-save" data-testid="offline-save">
      <Heading as="h4" size="6" className="of-save__head">Take it with you</Heading>
      <p className="of-note" id="of-privacy">
        <Icon name="lock" size={16} />
        <span>
          {privateWork
            ? 'This file holds every number on this page, including private contributions from your sign-in, so share it carefully. Your sign-in itself is never saved.'
            : 'This file holds every number shown on this page, so share it carefully.'}
        </span>
      </p>
      <div className="of-save__actions">
        <Button
          type="button"
          variant="primary"
          size="medium"
          onClick={() => void save()}
          disabled={busy}
          aria-busy={busy || undefined}
          aria-describedby="of-privacy"
          data-testid="offline-save-button"
          leadingVisual={<Icon name="download" size={18} />}
        >
          {busy ? (state.total > 0 ? `Building ${state.done}/${state.total}…` : 'Getting ready…') : 'Save for offline'}
        </Button>
      </div>
      <p className="of-hint">
        {hasVideo
          ? 'Your rendered video is added to the ZIP.'
          : 'Render the video first and it is added to the ZIP too. Nothing slow runs unless you ask.'}
      </p>
      {stats.localCopilot && (
        <p className="of-hint" data-testid="offline-copilot-note">
          Your AI usage export is not saved in this file. The ZIP holds your public GitHub numbers only.
        </p>
      )}
      <p className="of-save__status" role="status" aria-live="polite" data-testid="offline-status">
        {status}
      </p>
      {state.phase === 'error' && (
        <p className="of-save__error" role="alert" data-testid="offline-error">
          {state.message}
        </p>
      )}
    </div>
  )
}
