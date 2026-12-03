/** Year-over-year contribution change, from the calendar total of the previous year. */
import type { YearOverYear } from '../types.ts'

export function computeYearOverYear(
  year: number,
  currentTotal: number,
  previousYearTotal: number | null,
): YearOverYear | null {
  if (previousYearTotal === null || !Number.isFinite(previousYearTotal) || previousYearTotal < 0) return null
  return {
    previousYear: year - 1,
    previousTotal: previousYearTotal,
    deltaPct: previousYearTotal === 0 ? null : (currentTotal - previousYearTotal) / previousYearTotal,
  }
}
