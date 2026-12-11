import type { WrappedStats } from '../../stats/types.ts'
import './calendarEstimate.css'

/** True when the calendar is rebuilt from search results rather than GitHub's exact (Boost) one. */
export const isEstimatedCalendar = (stats: WrappedStats) => stats.calendar.source === 'search-fallback'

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
