import { useRef, useState } from 'react'
import { Section } from '../app/dashboard/common.tsx'
import { usageBrand } from './blend.ts'
import { Intake } from './Intake.tsx'
import { Report } from './Report.tsx'
import { forgetCopilotCliUsage, useCopilotCliUsage } from './store.ts'
import { useCopilotImport } from './useCopilotImport.ts'
import { useFileDrop } from './useFileDrop.ts'
import './copilotCli.css'

export interface CopilotCliSectionProps {
  /** The Flashback year (or, standalone, the year the how-to command exports). */
  year: number
  /** True when the loaded export was blended into the surrounding Flashback. */
  blended?: boolean
  /** On its own page (`#/copilot`): no Flashback to blend into and no year mismatch to explain. */
  standalone?: boolean
}

/**
 * The visitor's own Copilot usage (the Copilot app, the CLI, and VS Code Chat), imported from a JSON export. Never
 * fetched, never uploaded.
 */
export function CopilotCliSection({ year, blended: blendedIn = false, standalone = false }: CopilotCliSectionProps) {
  const cli = useCopilotCliUsage()
  const imp = useCopilotImport()
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const picker = useRef<HTMLInputElement | null>(null)
  const { acceptFile } = imp
  const { dragging, handlers: dropHandlers } = useFileDrop((files) => void acceptFile(files))

  const usage = cli.usage
  const blended = usage !== null && blendedIn
  const otherYear = !standalone && usage !== null && cli.source !== 'example' && usage.year !== year
  const status = note || imp.status
  const brand = usageBrand(usage)
  const content = (
      <div className={`wr-cli ${dragging ? 'is-dragging' : ''}`} {...dropHandlers}>
        {otherYear && usage && (
          <p className="wr-cli-note wr-cli-yearnote" role="note" data-testid="copilot-year-mismatch">
            This export is for {usage.year}, so it is not blended into this {year} Flashback. Pick {usage.year} at the top to see it in the video and cards.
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
  return (
    <Section id="copilot-cli" eyebrow="AI usage" title={`Your ${brand} usage`}
      lead={usage
        ? blended ? 'Your local usage is included in your video and cards.' : 'From your local export. Nothing was uploaded.'
        : 'Add a local usage export to include AI activity in this Flashback.'}>
      {content}
    </Section>
  )
}
