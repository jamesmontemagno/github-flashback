import { sampleStats } from '../stats/sample.ts'
import type { WrappedStats } from '../stats/types.ts'
import { withLocalCopilot } from './blend.ts'
import { exampleUsage } from './fixture.ts'

/** The power-user sample with the made-up Copilot export blended in. For tests and the QA scripts. */
export function sampleStatsWithLocalCopilot(year = 2025): WrappedStats {
  return withLocalCopilot(sampleStats('heavy', year), exampleUsage(year, new Date(year + 1, 0, 1)))
}
