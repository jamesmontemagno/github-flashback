import { addDays, daysBetween } from '../dates.ts'

/**
 * A `github.com/<login>.contribs` body shaped like GitHub's: weeks from the Sunday 52 weeks before `today` through
 * `today`, with `counts` by date (other days are zero) and a matching `total_contributions`.
 */
export function profileGraphBody(today: string, counts: Record<string, number> = {}) {
  const back = addDays(today, -364)
  const from = addDays(back, -new Date(`${back}T00:00:00Z`).getUTCDay())
  const weeks: { index: number; first_day: string; contribution_days: { weekday: number; count: number; level: number }[] }[] = []
  let total = 0
  for (let offset = 0; offset <= daysBetween(from, today); offset++) {
    const date = addDays(from, offset)
    const weekday = offset % 7
    if (weekday === 0) weeks.push({ index: weeks.length, first_day: date, contribution_days: [] })
    const count = counts[date] ?? 0
    total += count
    weeks[weeks.length - 1].contribution_days.push({ weekday, count, level: count === 0 ? 0 : Math.min(4, count) })
  }
  return {
    schema: 'v2',
    from,
    to: today,
    range_days: daysBetween(from, today) + 1,
    total_contributions: total,
    private_contributions_included: true,
    weeks,
  }
}
