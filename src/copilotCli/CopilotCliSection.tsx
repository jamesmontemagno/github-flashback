import { useRef, useState } from 'react'
import type { DragEvent } from 'react'
import type { WrappedStats } from '../stats/types.ts'
import { Section } from '../app/dashboard/common.tsx'
import { formatInt, plural } from '../app/fmt.ts'
import { Intake } from './Intake.tsx'
import { Report } from './Report.tsx'
import { forgetCopilotCliUsage, loadCopilotCliExample, loadCopilotCliText, setRememberCopilotCli, useCopilotCliUsage } from './store.ts'
import { COPILOT_CLI_LIMITS } from './types.ts'
import './copilotCli.css'

const hasFiles = (event: DragEvent) => Array.from(event.dataTransfer?.types ?? []).includes('Files')

/** Local Copilot CLI usage, imported by the visitor from a JSON export. Never fetched, never uploaded. */
export function CopilotCliSection({ stats }: { stats: WrappedStats }) {
  const cli = useCopilotCliUsage()
  const [open, setOpen] = useState(false)
  const [errors, setErrors] = useState<string[]>([])
  const [status, setStatus] = useState('')
  const [dragging, setDragging] = useState(false)
  const [rememberFailed, setRememberFailed] = useState(false)
  const picker = useRef<HTMLInputElement | null>(null)

  function accept(text: string) {
    const result = loadCopilotCliText(text)
    if (result.ok) {
      setErrors([])
      setRememberFailed(false)
      const { sessions, activeDays } = result.usage.totals
      setStatus(`Loaded your Copilot CLI year: ${formatInt(sessions)} ${plural(sessions, 'session')} across ${formatInt(activeDays)} ${plural(activeDays, 'day')}.`)
    } else {
      setErrors(result.errors)
      setOpen(true)
      setStatus('That file could not be used. The reasons are listed on the page.')
    }
  }

  async function acceptFile(file: File | undefined) {
    if (!file) return
    if (file.size > COPILOT_CLI_LIMITS.maxBytes) {
      setErrors([`“${file.name.slice(0, 60)}” is larger than ${COPILOT_CLI_LIMITS.maxBytes / 1024 / 1024} MB. A real export is only a few dozen kilobytes, so this is probably the wrong file.`])
      setOpen(true)
      setStatus('That file is too large to be an export.')
      return
    }
    try {
      accept(await file.text())
    } catch {
      setErrors(['Your browser could not read that file. Try choosing it again, or paste its contents instead.'])
      setOpen(true)
      setStatus('That file could not be read.')
    }
  }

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
      void acceptFile(event.dataTransfer.files[0])
    },
  }

  const usage = cli.usage
  return (
    <Section
      id="copilot-cli"
      eyebrow="Copilot CLI"
      title={usage ? 'Your Copilot CLI year' : 'Your Copilot CLI year (optional)'}
      lead={
        usage
          ? 'Built from the history on your own machine. Nothing on this page was uploaded.'
          : 'GitHub’s public data can’t see what happens in your terminal. If you use Copilot CLI, you can add that part yourself.'
      }
    >
      <div className={`wr-cli ${dragging ? 'is-dragging' : ''}`} {...dropHandlers}>
        {usage ? (
          <Report
            cli={{ ...cli, usage }}
            rememberFailed={rememberFailed}
            onForget={() => {
              forgetCopilotCliUsage()
              setErrors([])
              setRememberFailed(false)
              setStatus('Your Copilot CLI data was forgotten.')
            }}
            onPickFile={() => picker.current?.click()}
            onUseOwn={() => {
              forgetCopilotCliUsage()
              setOpen(true)
              setStatus('Example cleared. Add your own file below.')
            }}
            onRemember={(on) => {
              const ok = setRememberCopilotCli(on)
              setRememberFailed(on && !ok)
              setStatus(on ? (ok ? 'Saved on this device.' : 'This browser would not save it.') : 'No longer saved on this device.')
            }}
          />
        ) : (
          <Intake
            year={stats.year}
            open={open}
            dragging={dragging}
            errors={errors}
            onToggle={() => setOpen((v) => !v)}
            onExample={() => {
              setErrors([])
              loadCopilotCliExample(stats.year)
              setStatus('Showing made-up example data.')
            }}
            onFile={(file) => void acceptFile(file)}
            onPaste={accept}
          />
        )}
        {dragging && (
          <div className="wr-cli-dropveil" aria-hidden="true">
            <span>Drop to load it. It stays in your browser.</span>
          </div>
        )}
        {usage && errors.length > 0 && (
          <div className="wr-cli-errors" role="alert">
            <div>
              <strong>That file didn’t work, so your current data is unchanged.</strong>
              <ul>
                {errors.map((message, i) => (
                  <li key={i}>{message}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
        <input
          ref={picker}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(event) => {
            void acceptFile(event.target.files?.[0])
            event.target.value = ''
          }}
        />
        <p className="wr-sr-only" role="status" aria-live="polite">
          {status}
        </p>
      </div>
    </Section>
  )
}
