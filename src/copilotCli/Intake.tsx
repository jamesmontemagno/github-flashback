import { useId, useRef, useState } from 'react'
import { ExternalLink } from '../app/dashboard/common.tsx'
import { Icon } from '../app/components/icons.tsx'
import { AGENT_PROMPT_URL, DOCS_URL, RAW_SCRIPT_URL, exportCommand } from './commands.ts'
import type { Platform } from './commands.ts'
import { COPILOT_CLI_LIMITS } from './types.ts'
import { COPILOT_EXPORT_FILE } from './useCopilotImport.ts'

const PLATFORMS: ReadonlyArray<{ id: Platform; label: string; note: string }> = [
  { id: 'repo', label: 'From a repo clone', note: 'Run this from the root of your clone of this project.' },
  { id: 'unix', label: 'macOS / Linux', note: 'Downloads the script (a single file) and runs it. Nothing else is installed.' },
  { id: 'windows', label: 'Windows PowerShell', note: 'Downloads the script (a single file) and runs it. Nothing else is installed.' },
]

function CopyIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V6a2 2 0 0 1 2-2h8" />
    </svg>
  )
}

function UploadIcon() {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 16V5M7.5 9.5 12 5l4.5 4.5" />
      <path d="M4.5 15.5v3a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-3" />
    </svg>
  )
}

export function CommandBlock({ year }: { year: number }) {
  const [platform, setPlatform] = useState<Platform>('repo')
  const [copied, setCopied] = useState<'idle' | 'copied' | 'failed'>('idle')
  const codeRef = useRef<HTMLElement | null>(null)
  const command = exportCommand(platform, year)
  const current = PLATFORMS.find((p) => p.id === platform) ?? PLATFORMS[0]

  async function copy() {
    try {
      await navigator.clipboard.writeText(command)
      setCopied('copied')
    } catch {
      const node = codeRef.current
      if (node) {
        const range = document.createRange()
        range.selectNodeContents(node)
        const selection = window.getSelection()
        selection?.removeAllRanges()
        selection?.addRange(range)
      }
      setCopied('failed')
    }
    window.setTimeout(() => setCopied('idle'), 2600)
  }

  return (
    <div className="wr-cli-command">
      <div className="wr-cli-tabs" role="group" aria-label="Where are you running it?">
        {PLATFORMS.map((p) => (
          <button key={p.id} type="button" className="wr-seg" aria-pressed={platform === p.id} onClick={() => setPlatform(p.id)}>
            {p.label}
          </button>
        ))}
      </div>
      <div className="wr-cli-code">
        <div className="wr-cli-code__bar">
          <span aria-hidden="true">Terminal</span>
          <button type="button" className="wr-cli-copy" onClick={copy}>
            <CopyIcon />
            <span>{copied === 'copied' ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
        <pre tabIndex={0} role="region" aria-label="Export command">
          <code ref={codeRef}>{command}</code>
        </pre>
      </div>
      <p className="wr-cli-note">{current?.note}</p>
      <p className="wr-sr-only" role="status">
        {copied === 'copied' ? 'Command copied to the clipboard.' : copied === 'failed' ? 'Copying was blocked. The command is selected, so press Ctrl+C.' : ''}
      </p>
    </div>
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

/** The compact "add your Copilot CLI year" card, with the how-to, a drop zone and a paste box when opened. */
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
                        your own machine. Make one tiny summary file there, drop it here, and your year with them appears, right in this tab.
          </p>
        </div>
        <div className="wr-cli-card__actions">
          <button type="button" className="wr-button wr-button--primary" aria-expanded={open} aria-controls={bodyId} onClick={onToggle}>
            {open ? 'Hide the steps' : 'Show me how'}
          </button>
          <button type="button" className="wr-button" onClick={onExample}>
            Try an example
          </button>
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
            <Icon name="check" size={14} /> Nothing is uploaded or fetched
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
              charts. There are no uploads and no network requests, and it is forgotten when you close the tab unless you
              choose “Remember on this device”.
            </p>
          </div>

          <div className="wr-cli-steps">
            <section className="wr-cli-step" aria-labelledby={`${uid}-s1`}>
              <h4 id={`${uid}-s1`} className="wr-cli-step__title">
                <span aria-hidden="true">1</span> Make the file on your machine
              </h4>
              <p className="wr-muted">
                Needs <strong>Node 22.13 or newer</strong> and Copilot used at least once. The script reads your local history
                read-only (the Copilot app, the CLI and VS Code Chat, whichever you have) and writes <code>{COPILOT_EXPORT_FILE}</code>.
                Add <code>--dry-run</code> to preview without writing anything.
              </p>
              <CommandBlock year={year} />
              <p className="wr-cli-note">
                You can open the file in any text editor before you use it.{' '}
                <ExternalLink href={DOCS_URL}>See exactly what it contains</ExternalLink>
              </p>
              <p className="wr-cli-note">
                Use Claude Code, Codex, OpenClaw or another agent? Paste <ExternalLink href={AGENT_PROMPT_URL}>this prompt</ExternalLink> into it. It
                writes its own <code>agent-usage.*.jsonl</code>. Run it in each agent you use, then drop the files here together.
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
                <span className="wr-cli-drop__title">Drop {COPILOT_EXPORT_FILE} here</span>
                <span className="wr-cli-drop__sub">or press to choose the file</span>
              </button>
              <p id={helpId} className="wr-cli-note">
                A .json file up to {maxMb} MB. It is read in this tab only.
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
                <summary>Paste the JSON instead</summary>
                <label htmlFor={`${uid}-paste`} className="wr-cli-note">
                  The whole contents of {COPILOT_EXPORT_FILE}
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
                <button type="button" className="wr-button wr-cli-btn--sm" disabled={pasted.trim() === ''} onClick={() => onPaste(pasted)}>
                  Load pasted JSON
                </button>
              </details>
            </section>
          </div>
          <p className="wr-cli-note">
            Prefer to read the script first? It is one file with no dependencies:{' '}
            <ExternalLink href={RAW_SCRIPT_URL}>export-copilot-usage.mjs</ExternalLink>
          </p>
        </div>
      )}
    </div>
  )
}
