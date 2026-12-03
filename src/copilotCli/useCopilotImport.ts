import { useCallback, useState } from 'react'
import { formatInt, plural } from '../app/fmt.ts'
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
  acceptFile: (file: File | undefined) => Promise<boolean>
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
      setStatus(`Loaded your Copilot export: ${formatInt(turns)} ${plural(turns, 'prompt')} across ${formatInt(activeDays)} ${plural(activeDays, 'day')}.`)
      onLoaded?.(result.usage)
      return true
    },
    [onLoaded],
  )

  const acceptFile = useCallback(
    async (file: File | undefined): Promise<boolean> => {
      if (!file) return false
      if (file.size > COPILOT_CLI_LIMITS.maxBytes) {
        setErrors([`“${file.name.slice(0, 60)}” is larger than ${COPILOT_CLI_LIMITS.maxBytes / 1024 / 1024} MB. A real export is only a few dozen kilobytes, so this is probably the wrong file.`])
        setStatus('That file is too large to be an export.')
        return false
      }
      try {
        return acceptText(await file.text())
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
