import { useId, useRef, useState } from 'react'
import { Button } from '@primer/react-brand/esm'
import { ExternalLink } from '../app/dashboard/common.tsx'
import { Icon } from '../app/components/icons.tsx'
import { DOCS_URL } from './commands.ts'
import { ExportInstructions } from './ExportInstructions.tsx'
import { COPILOT_CLI_LIMITS } from './types.ts'
import { COPILOT_EXPORT_FILE } from './useCopilotImport.ts'

function UploadIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 16V5M7.5 9.5 12 5l4.5 4.5" />
      <path d="M4.5 15.5v3a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-3" />
    </svg>
  )
}

interface IntakeProps {
  year: number
  open: boolean
  onToggle: () => void
  onExample: () => void
  onFile: (files: File[]) => void
  onPaste: (text: string) => void
  errors: string[]
  dragging: boolean
}

/** The local AI usage intake card, with the how-to, a drop zone and a paste box when opened. */
export function Intake({ year, open, onToggle, onExample, onFile, onPaste, errors, dragging }: IntakeProps) {
  const uid = useId()
  const fileInput = useRef<HTMLInputElement | null>(null)
  const [pasted, setPasted] = useState('')
  const [over, setOver] = useState(false)
  const bodyId = `${uid}-howto`
  const helpId = `${uid}-drop-help`
  const maxMb = COPILOT_CLI_LIMITS.maxBytes / 1024 / 1024

  return (
    <div className={`wr-card wr-cli-card ${dragging ? 'is-dragging' : ''}`}>
      <div className="wr-cli-card__top">
        <div className="wr-cli-card__intro">
          <span className="wr-chip wr-chip--accent">
            <Icon name="lock" size={14} />
            Private by design
          </span>
          <h3 className="wr-h3">Bring your AI usage into the story</h3>
          <p className="wr-muted">
            GitHub’s public API can’t see what you do in Copilot, Claude Code, Codex or other agents, but each keeps a history on
            your own machine. Make a summary file there, drop it here, and your year with them appears, right in this tab.
          </p>
        </div>
        <div className="wr-cli-card__actions">
          <Button type="button" variant="primary" size="medium" aria-expanded={open} aria-controls={bodyId} onClick={onToggle}>
            {open ? 'Hide the steps' : 'Show me how'}
          </Button>
          <Button type="button" variant="secondary" size="medium" onClick={onExample}>
            Try an example
          </Button>
        </div>
      </div>

      {!open && (
        <ul className="wr-cli-pledges" aria-label="Privacy promises">
          <li>
            <Icon name="check" size={14} /> This file never leaves your browser
          </li>
          <li>
            <Icon name="check" size={14} /> Counts and totals only: no prompts, replies or file names
          </li>
          <li>
            <Icon name="check" size={14} /> Your export is not uploaded
          </li>
        </ul>
      )}

      {errors.length > 0 && (
        <div className="wr-cli-errors" role="alert">
          <Icon name="info" size={18} />
          <div>
            <strong>That file didn’t work, so nothing was loaded.</strong>
            <ul>
              {errors.map((message, i) => (
                <li key={i}>{message}</li>
              ))}
            </ul>
            <p>
              Not sure what to do?{' '}
              <ExternalLink href={DOCS_URL}>The troubleshooting guide</ExternalLink> covers the usual suspects.
            </p>
          </div>
        </div>
      )}

      {open && (
        <div id={bodyId} className="wr-cli-howto">
          <div className="wr-cli-privacy" role="note">
            <Icon name="lock" size={20} />
            <p>
              <strong>This file never leaves your browser.</strong> The page reads it locally, validates it, and draws the
              charts without uploading it. It is forgotten when you close the tab unless you choose “Remember on this device”.
            </p>
          </div>

          <div className="wr-cli-steps">
            <section className="wr-cli-step" aria-labelledby={`${uid}-s1`}>
              <h4 id={`${uid}-s1`} className="wr-cli-step__title">
                <span aria-hidden="true">1</span> Make the file on your machine
              </h4>
              <ExportInstructions year={year} />
              <p className="wr-cli-note">
                You can open the file in any text editor before you use it.{' '}
                <ExternalLink href={DOCS_URL}>Learn more about the exports</ExternalLink>
              </p>
            </section>

            <section className="wr-cli-step" aria-labelledby={`${uid}-s2`}>
              <h4 id={`${uid}-s2`} className="wr-cli-step__title">
                <span aria-hidden="true">2</span> Drop it here
              </h4>
              <button
                type="button"
                className={`wr-cli-drop ${over || dragging ? 'is-over' : ''}`}
                aria-describedby={helpId}
                onClick={() => fileInput.current?.click()}
                onDragEnter={() => setOver(true)}
                onDragLeave={() => setOver(false)}
                onDrop={() => setOver(false)}
              >
                <UploadIcon />
                <span className="wr-cli-drop__title">Drop your usage files here</span>
                <span className="wr-cli-drop__sub">or press to choose {COPILOT_EXPORT_FILE} or agent-usage.*.jsonl</span>
              </button>
              <p id={helpId} className="wr-cli-note">
                JSON or JSONL files up to {maxMb} MB total. They are read in this tab only.
              </p>
              <input
                ref={fileInput}
                type="file"
                accept=".json,.jsonl,application/json"
                multiple
                hidden
                onChange={(event) => {
                  onFile(Array.from(event.target.files ?? []))
                  event.target.value = ''
                }}
              />
              <details className="wr-cli-paste">
                <summary>Paste the export instead</summary>
                <label htmlFor={`${uid}-paste`} className="wr-cli-note">
                  The whole contents of a JSON or JSONL export
                </label>
                <textarea
                  id={`${uid}-paste`}
                  rows={6}
                  spellCheck={false}
                  autoComplete="off"
                  value={pasted}
                  onChange={(event) => setPasted(event.target.value)}
                  placeholder={'{ "schema": "github-wrapped.copilot/2", … }'}
                />
                <Button type="button" variant="secondary" size="small" className="wr-cli-btn--sm" disabled={pasted.trim() === ''} onClick={() => onPaste(pasted)}>
                  Load pasted export
                </Button>
              </details>
            </section>
          </div>
        </div>
      )}
    </div>
  )
}
