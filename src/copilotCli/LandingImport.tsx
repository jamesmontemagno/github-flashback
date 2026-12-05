import { useEffect, useId, useRef, useState } from 'react'
import type { DragEvent } from 'react'
import { Icon } from '../app/components/icons.tsx'
import { formatInt, plural } from '../app/fmt.ts'
import { surfaceShares, usageBrand } from './blend.ts'
import { AGENT_PROMPT_URL } from './commands.ts'
import { CommandBlock } from './Intake.tsx'
import { COPILOT_EXPORT_FILE, useCopilotImport } from './useCopilotImport.ts'
import { useCopilotCliUsage } from './store.ts'
import { COPILOT_CLI_LIMITS } from './types.ts'
import './copilotCli.css'
import './landingImport.css'

const hasFiles = (event: Event | DragEvent) => Array.from((event as globalThis.DragEvent).dataTransfer?.types ?? []).includes('Files')

function UploadIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 16V5M7.5 9.5 12 5l4.5 4.5" />
      <path d="M4.5 15.5v3a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-3" />
    </svg>
  )
}

interface LandingImportProps {
  /** The year the username form is showing; the how-to command uses it. */
  year: number
  /** Called with the export's year once a file loads, so the form can follow it. */
  onYear?: (year: number) => void
  openRequest?: number
}

/**
 * The landing page's optional Copilot export: a quiet one-line invitation under the username form that opens a drop
 * zone. A loaded export is blended into the video, the cards and the dashboard. It is read in this tab and never sent
 * anywhere; "Remember on this device" is the only way it outlives the tab.
 */
export function LandingImport({ year, onYear, openRequest = 0 }: LandingImportProps) {
  const panelId = `${useId()}-copilot-panel`
  const cli = useCopilotCliUsage()
  const imp = useCopilotImport((usage) => onYear?.(usage.year))
  const [open, setOpen] = useState(openRequest > 0)
  const [seenOpenRequest, setSeenOpenRequest] = useState(openRequest)
  const [dragging, setDragging] = useState(false)
  const picker = useRef<HTMLInputElement | null>(null)
  const chooseFile = useRef<HTMLButtonElement | null>(null)
  const loaded = cli.usage && (cli.source === 'file' || cli.source === 'saved') ? cli.usage : null
  const { acceptFile } = imp
  if (openRequest !== seenOpenRequest) {
    setSeenOpenRequest(openRequest)
    setOpen(true)
  }

  useEffect(() => {
    if (openRequest > 0) chooseFile.current?.focus()
  }, [openRequest])

  // A file dropped anywhere on the page is used instead of being opened by the browser.
  useEffect(() => {
    const over = (event: Event) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      if (event.type === 'dragenter') setDragging(true)
    }
    const leave = (event: Event) => {
      if ((event as globalThis.DragEvent).relatedTarget === null) setDragging(false)
    }
    const drop = (event: Event) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      setDragging(false)
      setOpen(true)
      void acceptFile(Array.from((event as globalThis.DragEvent).dataTransfer?.files ?? []))
    }
    window.addEventListener('dragenter', over)
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragenter', over)
      window.removeEventListener('dragover', over)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
    }
  }, [acceptFile])

  const shown = open || imp.errors.length > 0
  const surfaces = loaded ? surfaceShares(loaded).map((s) => s.label) : []
  const maxMb = COPILOT_CLI_LIMITS.maxBytes / 1024 / 1024

  return (
    <div className={`wr-copbar ${loaded ? 'is-on' : ''} ${dragging ? 'is-dragging' : ''}`} data-testid="landing-copilot">
      <button type="button" className="wr-copbar__toggle" aria-expanded={shown} aria-controls={panelId} onClick={() => setOpen((o) => !o)}>
        <span className="wr-copbar__icon" aria-hidden="true">
          <Icon name={loaded ? 'check' : 'sparkle'} size={16} />
        </span>
        <span className="wr-copbar__text">
          {loaded ? (
            <>
              <strong>{usageBrand(loaded)} usage added.</strong> {formatInt(loaded.totals.turns)} {plural(loaded.totals.turns, 'prompt')} in {loaded.year}
              {surfaces.length > 0 ? ` across ${surfaces.join(', ')}` : ''}. It stays in this tab.
            </>
          ) : (
            <>
              <strong>Use Copilot, Claude Code, Codex or another agent?</strong> Add your AI usage to blend it in. It stays in this tab.
            </>
          )}
        </span>
        <Icon name="chevron" size={18} className="wr-copbar__chev" />
      </button>

      <div id={panelId} className="wr-copbar__panel" hidden={!shown}>
        {loaded ? (
          <div className="wr-copbar__loaded">
            <p className="wr-cli-note">
              Blended into your {loaded.year} stats, video and cards. Counts and totals only: no prompts, replies or file names.
            </p>
            <div className="wr-copbar__actions">
              <label className="wr-cli-remember">
                <input type="checkbox" checked={cli.remembered} onChange={(event) => imp.remember(event.target.checked)} />
                <span>Remember on this device</span>
              </label>
              <button ref={chooseFile} type="button" className="wr-button wr-cli-btn--sm" onClick={() => picker.current?.click()}>
                Choose another file
              </button>
              <button type="button" className="wr-button wr-cli-btn--sm" onClick={imp.forget} data-testid="landing-copilot-remove">
                Remove
              </button>
            </div>
            <p className="wr-cli-note">
              {imp.rememberFailed
                ? 'This browser would not save it, so it stays in memory only.'
                : cli.remembered
                  ? 'Saved in this browser only (just the totals). Remove deletes it.'
                  : 'Not saved anywhere. Closing or refreshing this tab forgets it.'}
            </p>
          </div>
        ) : (
          <div className="wr-copbar__empty">
            <button ref={chooseFile} type="button" className={`wr-cli-drop ${dragging ? 'is-over' : ''}`} onClick={() => picker.current?.click()} data-testid="landing-copilot-drop">
              <UploadIcon />
              <span className="wr-cli-drop__title">Drop {COPILOT_EXPORT_FILE} here</span>
              <span className="wr-cli-drop__sub">or press to choose the file. Up to {maxMb} MB, read in this tab only.</span>
            </button>
            <section className="wr-copbar__how" aria-labelledby={`${panelId}-how`}>
              <h3 id={`${panelId}-how`}>How do I make the file?</h3>
              <p className="wr-cli-note">
                One command on your own computer. It needs <strong>Node 22.13 or newer</strong> and reads the Copilot history already on your machine, read-only: the
                Copilot app, the CLI and VS Code Chat, in a single {COPILOT_EXPORT_FILE}. Add <code>--dry-run</code> to preview without writing anything.
              </p>
              <CommandBlock year={year} />
              <p className="wr-cli-note">
                Use Claude Code, Codex, OpenClaw or another agent? Paste{' '}
                <a href={AGENT_PROMPT_URL} target="_blank" rel="noreferrer noopener">
                  this prompt
                </a>{' '}
                into it. It writes its own <code>agent-usage.*.jsonl</code>. Run it in each agent you use, then drop the files here together.
              </p>
            </section>
          </div>
        )}

        {imp.errors.length > 0 && (
          <div className="wr-cli-errors" role="alert">
            <Icon name="info" size={18} />
            <div>
              <strong>That file didn’t work, so nothing was loaded.</strong>
              <ul>
                {imp.errors.map((message, i) => (
                  <li key={i}>{message}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>

      <input
        ref={picker}
        type="file"
        accept=".json,.jsonl,application/json"
        multiple
        hidden
        onChange={(event) => {
          const files = Array.from(event.target.files ?? [])
          event.target.value = ''
          setOpen(true)
          void imp.acceptFile(files)
        }}
      />
      <p className="wr-sr-only" role="status" aria-live="polite">
        {imp.status}
      </p>
    </div>
  )
}
