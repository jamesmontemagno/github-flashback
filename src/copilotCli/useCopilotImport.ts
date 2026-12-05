import { useCallback, useState } from 'react'
import { formatInt, plural } from '../app/fmt.ts'
import { looksLikeAgentLog } from './agentLog.ts'
import { usageBrand } from './blend.ts'
import { forgetCopilotCliUsage, loadCopilotCliText, setRememberCopilotCli } from './store.ts'
import { COPILOT_CLI_LIMITS } from './types.ts'
import type { CopilotCliUsage } from './types.ts'

export const COPILOT_EXPORT_FILE = 'copilot-usage.json'

export interface CopilotImport {
  /** Reasons the last file was refused; empty after a success. */
  errors: string[]
  /** A short sentence for a live region. */
  status: string
  /** True when the browser refused to save the export on this device. */
  rememberFailed: boolean
  acceptText: (text: string) => boolean
  acceptFile: (files: File | Iterable<File> | ArrayLike<File> | null | undefined) => Promise<boolean>
  forget: () => void
  remember: (on: boolean) => void
  clearErrors: () => void
}

/**
 * The shared "load a Copilot export" behaviour for the landing page and the dashboard: read a file or pasted text,
 * validate it through the store, and keep friendly errors and a status line. Nothing here touches the network.
 */
export function useCopilotImport(onLoaded?: (usage: CopilotCliUsage) => void): CopilotImport {
  const [errors, setErrors] = useState<string[]>([])
  const [status, setStatus] = useState('')
  const [rememberFailed, setRememberFailed] = useState(false)

  const acceptText = useCallback(
    (text: string): boolean => {
      const result = loadCopilotCliText(text)
      if (!result.ok) {
        setErrors(result.errors)
        setStatus('That file could not be used. The reasons are listed on the page.')
        return false
      }
      setErrors([])
      setRememberFailed(false)
      const { turns, activeDays } = result.usage.totals
      setStatus(`Loaded your ${usageBrand(result.usage)} usage: ${formatInt(turns)} ${plural(turns, 'prompt')} across ${formatInt(activeDays)} ${plural(activeDays, 'day')}.`)
      onLoaded?.(result.usage)
      return true
    },
    [onLoaded],
  )

  const acceptFile = useCallback(
    async (input: File | Iterable<File> | ArrayLike<File> | null | undefined): Promise<boolean> => {
      const files = !input ? [] : input instanceof File ? [input] : Array.from(input as ArrayLike<File>)
      const file = files[0]
      if (!file) return false
      const size = files.reduce((sum, f) => sum + f.size, 0)
      if (size > COPILOT_CLI_LIMITS.maxBytes) {
        const name = files.length === 1 ? `“${file.name.slice(0, 60)}” is` : 'Those files are'
        setErrors([`${name} larger than ${COPILOT_CLI_LIMITS.maxBytes / 1024 / 1024} MB. A real export is only a few dozen kilobytes, so this is probably the wrong file.`])
        setStatus('That file is too large to be an export.')
        return false
      }
      try {
        const texts = await Promise.all(files.map((f) => f.text()))
        if (texts.length > 1 && !texts.every(looksLikeAgentLog)) {
          setErrors(['Several files can be loaded together only when each one is an agent-usage .jsonl file from the prompt. Load copilot-usage.json on its own.'])
          setStatus('Those files could not be combined.')
          return false
        }
        // Agent exports are JSON Lines with a header per agent, so several of them join into one valid log.
        return acceptText(texts.join('\n'))
      } catch {
        setErrors(['Your browser could not read that file. Try choosing it again, or paste its contents instead.'])
        setStatus('That file could not be read.')
        return false
      }
    },
    [acceptText],
  )

  const forget = useCallback(() => {
    forgetCopilotCliUsage()
    setErrors([])
    setRememberFailed(false)
    setStatus('Your Copilot data was forgotten.')
  }, [])

  const remember = useCallback((on: boolean) => {
    const ok = setRememberCopilotCli(on)
    setRememberFailed(on && !ok)
    setStatus(on ? (ok ? 'Saved on this device.' : 'This browser would not save it.') : 'No longer saved on this device.')
  }, [])

  const clearErrors = useCallback(() => setErrors([]), [])

  return { errors, status, rememberFailed, acceptText, acceptFile, forget, remember, clearErrors }
}
