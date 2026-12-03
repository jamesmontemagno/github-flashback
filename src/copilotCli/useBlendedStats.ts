import { useMemo } from 'react'
import type { WrappedStats } from '../stats/types.ts'
import { shouldBlend, withLocalCopilot, withoutLocalCopilot } from './blend.ts'
import type { DashboardMode } from './blend.ts'
import { useCopilotCliUsage } from './store.ts'

/** The dashboard's stats with the visitor's Copilot export blended in, when there is one that applies. */
export function useBlendedStats(stats: WrappedStats, mode: DashboardMode): WrappedStats {
  const { usage, source } = useCopilotCliUsage()
  return useMemo(
    () => (usage && shouldBlend(mode, source) ? withLocalCopilot(stats, usage) : withoutLocalCopilot(stats)),
    [stats, mode, usage, source],
  )
}
