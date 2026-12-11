import { useMemo } from 'react'
import { isOwnProfile } from '../app/username.ts'
import { useTokenLogin } from '../boost/tokenStore.ts'
import type { WrappedStats } from '../stats/types.ts'
import { shouldBlend, withLocalCopilot, withoutLocalCopilot } from './blend.ts'
import type { DashboardMode } from './blend.ts'
import { useCopilotCliUsage } from './store.ts'

/** The local import controls and the report they feed must agree on whose profile this is. */
export function useBlendedStats(base: WrappedStats, mode: DashboardMode) {
  const login = useTokenLogin()
  const allowLocalUsage = mode === 'demo' || isOwnProfile(base.username, login)
  const { usage, source } = useCopilotCliUsage()
  const stats = useMemo(
    () => (allowLocalUsage && usage && shouldBlend(mode, source) ? withLocalCopilot(base, usage) : withoutLocalCopilot(base)),
    [base, mode, allowLocalUsage, usage, source],
  )
  return { stats, allowLocalUsage }
}
