import type { WrappedStats } from '../../stats/types.ts'
import { isEstimatedCalendar } from './calendarSource.ts'
import './calendarEstimate.css'

/** One quiet line under calendar-derived numbers (streaks, busiest day) while they are estimates. */
export function EstimateNote({ stats }: { stats: WrappedStats }) {
  if (!isEstimatedCalendar(stats)) return null
  return (
    <p className="wr-estimate-note">
      ≈ Busiest day, streaks, and active days are estimated from public GitHub search results, so quiet days may be
      understated.
    </p>
  )
}
