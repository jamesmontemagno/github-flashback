import { useRef, useState } from 'react'
import type { DragEvent } from 'react'
import { Section } from '../app/dashboard/common.tsx'
import { usageBrand } from './blend.ts'
import type { DashboardMode } from './blend.ts'
import { Intake } from './Intake.tsx'
import { Report } from './Report.tsx'
import { forgetCopilotCliUsage, useCopilotCliUsage } from './store.ts'
import { useCopilotImport } from './useCopilotImport.ts'
import './copilotCli.css'

const hasFiles = (event: DragEvent) => Array.from(event.dataTransfer?.types ?? []).includes('Files')

export interface CopilotCliSectionProps {
  /** The Unwrapped year (or, standalone, the year the how-to command exports). */
  year: number
  /** True when the loaded export was blended into the surrounding Unwrapped. */
  blended?: boolean
  mode?: DashboardMode
  /** On its own page (`#/copilot`): no Unwrapped to blend into and no year mismatch to explain. */
  standalone?: boolean
  embedded?: boolean
}

/**
 * The visitor's own Copilot usage (the Copilot app, the CLI and VS Code Chat), imported from a JSON export. Never
 * fetched, never uploaded. A saved copy never shows it: those files do not carry the export.
 */
export function CopilotCliSection({ year, blended: blendedIn = false, mode = 'live', standalone = false, embedded = false }: CopilotCliSectionProps) {
  const cli = useCopilotCliUsage()
  const imp = useCopilotImport()
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const [dragging, setDragging] = useState(false)
  const picker = useRef<HTMLInputElement | null>(null)
  const { acceptFile } = imp

  if (mode === 'saved') return null

  const dropHandlers = {
    onDragEnter(event: DragEvent) {
      if (!hasFiles(event)) return
      event.preventDefault()
      setDragging(true)
    },
    onDragOver(event: DragEvent) {
      if (!hasFiles(event)) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'copy'
    },
    onDragLeave(event: DragEvent) {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
    },
    onDrop(event: DragEvent) {
      if (!hasFiles(event)) return
      event.preventDefault()
      setDragging(false)
      void acceptFile(Array.from(event.dataTransfer.files))
    },
  }

  const usage = cli.usage
  const blended = usage !== null && blendedIn
  const otherYear = !standalone && usage !== null && cli.source !== 'example' && usage.year !== year
  const status = note || imp.status
  const brand = usageBrand(usage)
  const content = (
      <div className={`wr-cli ${dragging ? 'is-dragging' : ''}`} {...dropHandlers}>
        {otherYear && usage && (
          <p className="wr-cli-note wr-cli-yearnote" role="note" data-testid="copilot-year-mismatch">
            This export is for {usage.year}, so it is not blended into this {year} Unwrapped. Pick {usage.year} at the top to see it in the video and cards.
          </p>
        )}
        {usage ? (
          <Report
            cli={{ ...cli, usage }}
            rememberFailed={imp.rememberFailed}
            onForget={() => {
              imp.forget()
              setNote('')
            }}
            onPickFile={() => picker.current?.click()}
            onUseOwn={() => {
              forgetCopilotCliUsage()
              setOpen(true)
              setNote('Example cleared. Add your own file below.')
            }}
            onRemember={imp.remember}
          />
        ) : (
          <Intake
            year={year}
            open={open || imp.errors.length > 0}
            dragging={dragging}
            errors={imp.errors}
            onToggle={() => setOpen((v) => !v)}
            onFile={(files) => {
              setNote('')
              void acceptFile(files)
            }}
            onPaste={(text) => {
              setNote('')
              imp.acceptText(text)
            }}
          />
        )}
        {dragging && (
          <div className="wr-cli-dropveil" aria-hidden="true">
            <span>Drop to load it. It stays in your browser.</span>
          </div>
        )}
        {usage && imp.errors.length > 0 && (
          <div className="wr-cli-errors" role="alert">
            <div>
              <strong>That file didn’t work, so your current data is unchanged.</strong>
              <ul>
                {imp.errors.map((message, i) => (
                  <li key={i}>{message}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
        <input
          ref={picker}
          type="file"
          accept=".json,.jsonl,application/json"
          multiple
          hidden
          onChange={(event) => {
            setNote('')
            void acceptFile(Array.from(event.target.files ?? []))
            event.target.value = ''
          }}
        />
        <p className="wr-sr-only" role="status" aria-live="polite">
          {status}
        </p>
      </div>
  )
  if (embedded) return content
  return (
    <Section id="copilot-cli" eyebrow="AI usage" title={`Your ${brand} usage`}
      lead={usage
        ? blended ? 'Your local usage is included in your video and cards.' : 'From your local export. Nothing was uploaded.'
        : 'Add a local usage export to include AI activity in this Unwrapped.'}>
      {content}
    </Section>
  )
}
