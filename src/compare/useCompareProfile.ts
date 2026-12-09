import { useEffect, useState } from 'react'
import { classifyError, type ErrorInfo } from '../app/wrappedState.ts'
import { getBoostToken, useBoostTokenVersion } from '../boost/tokenStore.ts'
import { GitHubClient } from '../data/client.ts'
import { fetchProfile } from '../data/collectors/profile.ts'
import type { RawProfile } from '../data/types.ts'

export type ProfileCheck =
  | { status: 'idle' }
  | { status: 'checking'; username: string }
  | { status: 'ready'; profile: RawProfile }
  | { status: 'error'; username: string; error: ErrorInfo }

export function useCompareProfile(username: string | null) {
  const login = username?.toLowerCase() ?? null
  const tokenVersion = useBoostTokenVersion()
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ key: string; check: ProfileCheck } | null>(null)
  const key = `${login}:${tokenVersion}:${attempt}`

  useEffect(() => {
    if (!login) return
    const controller = new AbortController()
    const { signal } = controller
    const timer = window.setTimeout(() => {
      const client = new GitHubClient({ token: getBoostToken() ?? undefined, signal, maxWaitMs: 0 })
      void fetchProfile(client, login).then(
        (profile) => {
          if (!signal.aborted) setResult({ key, check: { status: 'ready', profile } })
        },
        (error: unknown) => {
          if (!signal.aborted) setResult({ key, check: { status: 'error', username: login, error: classifyError(error, login) } })
        },
      )
    }, 450)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [key, login])

  // A changed input is unverified immediately, even before its effect cancels the previous request.
  const check: ProfileCheck = !login ? { status: 'idle' } : result?.key === key ? result.check : { status: 'checking', username: login }
  return { check, retry: () => setAttempt((value) => value + 1) }
}
