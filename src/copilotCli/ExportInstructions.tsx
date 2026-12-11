import { Button, FormControl, Select, Text } from '@primer/react-brand/esm'
import { useId, useRef, useState } from 'react'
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
      <div className="wr-cli-method">
        <FormControl id={`${fallbackId}-method`}>
          <FormControl.Label>Export method</FormControl.Label>
          <Select size="medium" value={method} onChange={(event) => {
            const value = event.target.value
            if (value === 'powershell' || value === 'bash' || value === 'prompt') setMethod(value)
            setCopyState(null)
          }}>
          {METHODS.map((item) => (
            <Select.Option key={item.id} value={item.id}>
              {item.label}
            </Select.Option>
          ))}
          </Select>
        </FormControl>
      </div>

      {command !== null ? (
        <div className="wr-cli-command">
          <Text as="p" size="100" variant="muted" className="wr-cli-note">
            For the Copilot app, CLI, and VS Code: run this in {method === 'powershell' ? 'PowerShell' : 'Bash'} on your computer.
            It needs <strong>Node.js 22.13 or newer</strong>, reads local history without changing it, and writes{' '}
            <code>{COPILOT_EXPORT_FILE}</code> in your current folder.
          </Text>
          <div className="wr-cli-code">
            <div className="wr-cli-code__bar">
              <span aria-hidden="true">{method === 'powershell' ? 'PowerShell' : 'Bash'}</span>
              <Button type="button" variant="secondary" size="small" onClick={() => void copy(command)}>
                <span>{status === 'copied' ? 'Copied' : 'Copy'}</span>
              </Button>
            </div>
            <pre tabIndex={0} role="region" aria-label="Export command">
              <code ref={codeRef}>{command}</code>
            </pre>
          </div>
          <Text as="p" size="100" variant="muted" className="wr-cli-note">
            Add <code>--dry-run</code> to the Node command to preview without writing a file.{' '}
            <ExternalLink href={RAW_SCRIPT_URL}>Review the export script</ExternalLink>.
          </Text>
          <Text as="p" size="100" variant="muted" className="wr-cli-note">
            To combine Copilot with other agents, choose <strong>Prompt</strong> and use it in each tool instead. The
            script's JSON cannot be combined with agent JSONL files.
          </Text>
          <Text as="p" size="100" variant="muted" className="wr-cli-note" role="status">
            {status === 'copied' ? 'Command copied to the clipboard.' : status === 'failed' ? 'Copying was blocked. The command is selected; copy it manually.' : ''}
          </Text>
        </div>
      ) : (
        <div className="wr-cli-prompt">
          <Text as="p" size="100" variant="muted" className="wr-cli-note">
            For Claude Code, Codex, Copilot, and other coding agents that can read their own local history:
          </Text>
          <ol className="wr-cli-prompt__steps">
            <li>Open your coding agent on this computer.</li>
            <li>Copy the prompt below and paste it into the agent's chat. Review any permissions it requests.</li>
            <li>When it finishes, review its <code>agent-usage.&lt;tool&gt;.jsonl</code> file, then choose or drop it here.</li>
          </ol>
          <div className="wr-cli-prompt__actions">
            <Button variant="secondary" size="medium" type="button" className="wr-cli-btn--sm" disabled={!prompt} onClick={() => prompt && void copy(prompt)}>
              {status === 'copied' ? 'Copied' : 'Copy prompt'}
            </Button>
            <ExternalLink href={AGENT_PROMPT_URL}>Read the prompt</ExternalLink>
          </div>
          {!prompt && (
            <Text as="p" size="100" variant="muted" className="wr-cli-note" role="alert">
              The prompt could not be prepared. Open it using the link above, copy the text between the lines, and set the year to {year}.
            </Text>
          )}
          {status === 'failed' && prompt && (
            <div className="wr-cli-prompt__fallback">
              <label htmlFor={fallbackId} className="wr-cli-note">Copying was blocked. Select and copy the prompt below instead.</label>
              <textarea id={fallbackId} readOnly rows={6} value={prompt} onFocus={(event) => event.currentTarget.select()} />
            </div>
          )}
          {status === 'copied' && <Text as="p" size="100" variant="muted" className="wr-cli-note" role="status">Prompt for {year} copied to the clipboard.</Text>}
          <Text as="p" size="100" variant="muted" className="wr-cli-note">
            <strong>Combining agents?</strong> Repeat in each agent, then select all the same-year JSONL files together.
            Copilot app and CLI share history, so use the prompt in only one of them. A new import replaces the previous
            one; the Copilot script's JSON cannot be combined with agent JSONL files.
          </Text>
          <Text as="p" size="100" variant="muted" className="wr-cli-note">Your agent may use a cloud model; review its permissions and privacy settings before running the prompt.</Text>
        </div>
      )}
    </div>
  )
}
