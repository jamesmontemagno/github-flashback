import type { WrappedStats } from '../../stats/types.ts'

/** True when the calendar is rebuilt from search results rather than GitHub's exact (Boost) one. */
export const isEstimatedCalendar = (stats: WrappedStats) => stats.calendar.source === 'search-fallback'
