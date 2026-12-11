import { useId, useRef, useState } from 'react'
import { Accordion, Button, FormControl, Text, Textarea } from '@primer/react-brand/esm'
import { ExternalLink } from '../app/dashboard/common.tsx'
import { DOCS_URL } from './commands.ts'
import { ExportInstructions } from './ExportInstructions.tsx'
import { COPILOT_CLI_LIMITS } from './types.ts'
import { COPILOT_EXPORT_FILE } from './useCopilotImport.ts'

interface IntakeProps {
  year: number
  open: boolean
  onToggle: () => void
  onFile: (files: File[]) => void
  onPaste: (text: string) => void
  errors: string[]
  dragging: boolean
}

/** The local AI usage intake card, with the how-to, a drop zone, and a paste box when opened. */
export function Intake({ year, open, onToggle, onFile, onPaste, errors, dragging }: IntakeProps) {
  const uid = useId()
  const fileInput = useRef<HTMLInputElement | null>(null)
  const [pasted, setPasted] = useState('')
  const [over, setOver] = useState(false)
  const helpId = `${uid}-drop-help`
  const maxMb = COPILOT_CLI_LIMITS.maxBytes / 1024 / 1024

  return (
    <div className={`wr-cli-intake ${dragging || over ? 'is-dragging' : ''}`}
      onDragEnter={() => setOver(true)} onDragLeave={() => setOver(false)} onDrop={() => setOver(false)}>
      <Text as="p" size="100" variant="muted">
        Add totals from Copilot, Claude Code, Codex, or another agent. The file stays in your browser.
      </Text>
      <div className="wr-form__actions">
        <Button type="button" variant="primary" size="medium" aria-describedby={helpId} onClick={() => fileInput.current?.click()}>
          Choose usage files
        </Button>
      </div>
      <Text as="p" size="100" variant="muted" id={helpId}>
        You can also drop {COPILOT_EXPORT_FILE} or agent-usage.*.jsonl here (JSON or JSONL, up to {maxMb} MB).
        It's forgotten when you close the tab unless you choose “Remember on this device”.
      </Text>
      <input ref={fileInput} type="file" accept=".json,.jsonl,application/json" multiple hidden onChange={(event) => {
        onFile(Array.from(event.target.files ?? []))
        event.target.value = ''
      }} />

      {errors.length > 0 && (
        <div className="wr-cli-errors" role="alert">
          <div>
            <strong>That file didn’t work, so nothing was loaded.</strong>
            <ul>
              {errors.map((message, i) => (
                <li key={i}>{message}</li>
              ))}
            </ul>
            <p>
              <ExternalLink href={DOCS_URL}>Read the troubleshooting guide</ExternalLink>.
            </p>
          </div>
        </div>
      )}

      <Accordion open={open} handleOpen={(next) => { if (next !== open) onToggle() }}>
        <Accordion.Heading as="h3">Export your usage</Accordion.Heading>
        <Accordion.Content><ExportInstructions year={year} /></Accordion.Content>
      </Accordion>
      <Accordion>
        <Accordion.Heading as="h3">Paste an export instead</Accordion.Heading>
        <Accordion.Content>
          <div className="wr-cli-paste-content">
            <FormControl id={`${uid}-paste`} fullWidth>
                <FormControl.Label>JSON or JSONL export</FormControl.Label>
                <Textarea fullWidth
                  rows={6}
                  spellCheck={false}
                  autoComplete="off"
                  value={pasted}
                  onChange={(event) => setPasted(event.target.value)}
                  placeholder={'{ "schema": "github-wrapped.copilot/2", … }'}
                />
            </FormControl>
                <Button variant="secondary" size="medium" type="button" className="wr-cli-btn--sm" disabled={pasted.trim() === ''} onClick={() => onPaste(pasted)}>
                  Load pasted export
                </Button>
          </div>
        </Accordion.Content>
      </Accordion>
    </div>
  )
}
