import { Button } from '@primer/react-brand/esm'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Icon } from '../app/components/icons.tsx'
import { setSaved } from './savedStore.ts'
import './offline.css'

interface OpenSavedProps {
  /** Called after the file was read and checked and the saved Unwrapped is ready to show. */
  onOpened: () => void
  /** Also accept a file dropped anywhere on the page. */
  acceptDrop?: boolean
  /** Visible label of the button. */
  label?: string
  variant?: 'secondary' | 'subtle'
}

const hasFiles = (event: DragEvent) => Array.from(event.dataTransfer?.types ?? []).includes('Files')

/**
 * "Open a saved Unwrapped": a file picker (and drop target) for the ZIP or unwrapped.json made by "Save for offline".
 * The reader is loaded on demand. The file never leaves the device and nothing is cached.
 */
export function OpenSaved({ onOpened, acceptDrop = true, label = 'Open a saved Unwrapped', variant = 'secondary' }: OpenSavedProps) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const busyRef = useRef(false)

  const open = useCallback(
    async (file: File) => {
      if (busyRef.current) return
      busyRef.current = true
      setBusy(true)
      setError('')
      try {
        const { readSavedFile } = await import('./unpack.ts')
        const saved = await readSavedFile(file)
        setSaved({ stats: saved.stats, savedAt: saved.savedAt, fileName: file.name })
        onOpened()
      } catch (cause) {
        if (cause instanceof Error && cause.name === 'SavedFileError') setError(cause.message)
        else {
          console.error(cause)
          setError('We could not open that file. Pick the ZIP you saved from GitHub Unwrapped, or its unwrapped.json.')
        }
      } finally {
        busyRef.current = false
        setBusy(false)
      }
    },
    [onOpened],
  )

  useEffect(() => {
    if (!acceptDrop) return
    let depth = 0
    const enter = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      depth += 1
      setDragging(true)
    }
    const over = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
    }
    const leave = (event: DragEvent) => {
      if (!hasFiles(event)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setDragging(false)
    }
    const drop = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      depth = 0
      setDragging(false)
      const file = event.dataTransfer?.files[0]
      if (file) void open(file)
    }
    window.addEventListener('dragenter', enter)
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragenter', enter)
      window.removeEventListener('dragover', over)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
    }
  }, [acceptDrop, open])

  return (
    <div className="of-open" data-testid="open-saved">
      <div className="of-open__row">
        <Button variant={variant} size="medium"
          type="button"
          onClick={() => input.current?.click()}
          aria-busy={busy || undefined}
          aria-describedby="of-open-hint"
          data-testid="open-saved-button"
        >
          <Icon name="folder" size={18} />
          {busy ? 'Opening…' : label}
        </Button>
        <input
          ref={input}
          className="of-open__input"
          type="file"
          accept=".zip,.json,application/zip,application/x-zip-compressed,application/json"
          tabIndex={-1}
          aria-hidden="true"
          data-testid="open-saved-input"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0]
            // Clear it so picking the same file again still fires a change.
            event.currentTarget.value = ''
            if (file) void open(file)
          }}
        />
      </div>
      <p className="of-open__hint" id="of-open-hint">
        {acceptDrop
          ? 'Pick the ZIP from “Save for offline”, or drop it here. It opens in this tab and is never uploaded.'
          : 'Pick the ZIP from “Save for offline”. It opens in this tab and is never uploaded.'}
      </p>
      <p className="of-open__status" role="status" aria-live="polite">
        {busy ? 'Reading your file…' : ''}
      </p>
      <p className="of-open__error" role="alert" data-testid="open-saved-error">
        {error}
      </p>
      {dragging && (
        <div className="of-drop" aria-hidden="true">
          <div className="of-drop__box">
            <Icon name="folder" size={32} />
            Drop your saved Unwrapped to open it
          </div>
        </div>
      )}
    </div>
  )
}
