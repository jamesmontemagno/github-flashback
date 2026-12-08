import { useId, useRef, useState } from 'react'
import { Button } from '@primer/react-brand/esm'
import agentPromptSource from '../../prompts/export-agent-usage.md?raw'
import { ExternalLink } from '../app/dashboard/common.tsx'
import { AGENT_PROMPT_URL, RAW_SCRIPT_URL, exportCommand } from './commands.ts'
import type { Platform } from './commands.ts'
import { COPILOT_EXPORT_FILE } from './useCopilotImport.ts'

type Method = Platform | 'prompt'
type CopyState = { method: Method; year: number; status: 'copied' | 'failed' }

const METHODS: ReadonlyArray<{ id: Method; label: string }> = [
  { id: 'powershell', label: 'PowerShell' },
  { id: 'bash', label: 'Bash' },
  { id: 'prompt', label: 'Prompt' },
]

const promptBody = /^---[ \t]*\r?\n([\s\S]*?)^---[ \t]*(?:\r?\n|$)/m.exec(agentPromptSource)?.[1]?.trim()
const yearPlaceholder = 'Summarise calendar year **YEAR** (if I did not replace `YEAR` with a number, use the current year)'

function agentPrompt(year: number): string | null {
  if (!promptBody?.includes(yearPlaceholder)) return null
  return promptBody.replace(yearPlaceholder, `Summarise calendar year **${year}**`)
}

function CopyIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V6a2 2 0 0 1 2-2h8" />
    </svg>
  )
}

export function ExportInstructions({ year }: { year: number }) {
  const [method, setMethod] = useState<Method>('powershell')
  const [copyState, setCopyState] = useState<CopyState | null>(null)
  const codeRef = useRef<HTMLElement | null>(null)
  const fallbackId = `${useId()}-prompt-fallback`
  const prompt = agentPrompt(year)
  const command = method === 'prompt' ? null : exportCommand(method, year)
  const status = copyState?.method === method && copyState.year === year ? copyState.status : 'idle'

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      setCopyState({ method, year, status: 'copied' })
    } catch {
      setCopyState({ method, year, status: 'failed' })
      if (method !== 'prompt' && codeRef.current) {
        const range = document.createRange()
        range.selectNodeContents(codeRef.current)
        const selection = window.getSelection()
        selection?.removeAllRanges()
        selection?.addRange(range)
      }
    }
  }

  return (
    <div className="wr-cli-instructions">
      <p className="wr-cli-note">Choose how to make your {year} usage file:</p>
      <div className="wr-cli-tabs" role="group" aria-label="Export method">
        {METHODS.map((item) => (
          <button
            key={item.id}
            type="button"
            className="wr-seg"
            aria-pressed={method === item.id}
            onClick={() => {
              setMethod(item.id)
              setCopyState(null)
            }}
          >
            {item.label}
          </button>
        ))}
      </div>

      {command !== null ? (
        <div className="wr-cli-command">
          <p className="wr-cli-note">
            For the Copilot app, CLI and VS Code: run this in {method === 'powershell' ? 'PowerShell' : 'Bash'} on your computer.
            It needs <strong>Node.js 22.13 or newer</strong>, reads local history without changing it, and writes{' '}
            <code>{COPILOT_EXPORT_FILE}</code> in your current folder.
          </p>
          <div className="wr-cli-code">
            <div className="wr-cli-code__bar">
              <span aria-hidden="true">{method === 'powershell' ? 'PowerShell' : 'Bash'}</span>
              <button type="button" className="wr-cli-copy" onClick={() => void copy(command)}>
                <CopyIcon />
                <span>{status === 'copied' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <pre tabIndex={0} role="region" aria-label="Export command">
              <code ref={codeRef}>{command}</code>
            </pre>
          </div>
          <p className="wr-cli-note">
            Add <code>--dry-run</code> to the Node command to preview without writing a file.{' '}
            <ExternalLink href={RAW_SCRIPT_URL}>Review the export script</ExternalLink>.
          </p>
          <p className="wr-cli-note">
            To combine Copilot with other agents, choose <strong>Prompt</strong> and use it in each tool instead. The
            script's JSON cannot be combined with agent JSONL files.
          </p>
          <p className="wr-cli-note" role="status">
            {status === 'copied' ? 'Command copied to the clipboard.' : status === 'failed' ? 'Copying was blocked. The command is selected; copy it manually.' : ''}
          </p>
        </div>
      ) : (
        <div className="wr-cli-prompt">
          <p className="wr-cli-note">
            For Claude Code, Codex, Copilot and other coding agents that can read their own local history:
          </p>
          <ol className="wr-cli-prompt__steps">
            <li>Open your coding agent on this computer.</li>
            <li>Copy the prompt below and paste it into the agent's chat. Review any permissions it requests.</li>
            <li>When it finishes, review its <code>agent-usage.&lt;tool&gt;.jsonl</code> file, then choose or drop it here.</li>
          </ol>
          <div className="wr-cli-prompt__actions">
            <Button type="button" variant="secondary" size="small" className="wr-cli-btn--sm" disabled={!prompt} onClick={() => prompt && void copy(prompt)} leadingVisual={<CopyIcon />}>
              {status === 'copied' ? 'Copied' : 'Copy prompt'}
            </Button>
            <ExternalLink href={AGENT_PROMPT_URL}>Read the prompt</ExternalLink>
          </div>
          {!prompt && (
            <p className="wr-cli-note" role="alert">
              The prompt could not be prepared. Open it using the link above, copy the text between the lines, and set the year to {year}.
            </p>
          )}
          {status === 'failed' && prompt && (
            <div className="wr-cli-prompt__fallback">
              <label htmlFor={fallbackId} className="wr-cli-note">Copying was blocked. Select and copy the prompt below instead.</label>
              <textarea id={fallbackId} readOnly rows={6} value={prompt} onFocus={(event) => event.currentTarget.select()} />
            </div>
          )}
          {status === 'copied' && <p className="wr-cli-note" role="status">Prompt for {year} copied to the clipboard.</p>}
          <p className="wr-cli-note">
            <strong>Combining agents?</strong> Repeat in each agent, then select all the same-year JSONL files together.
            Copilot app and CLI share history, so use the prompt in only one of them. A new import replaces the previous
            one; the Copilot script's JSON cannot be combined with agent JSONL files.
          </p>
          <p className="wr-cli-note">Your agent may use a cloud model; review its permissions and privacy settings before running the prompt.</p>
        </div>
      )}
    </div>
  )
}
