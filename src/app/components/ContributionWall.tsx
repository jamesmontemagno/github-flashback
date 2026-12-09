/**
 * Decorative hero preview: an Unwrapped share card in the App'd campaign layout, built from demo data.
 * Static (no animation) and hidden from assistive tech.
 */
import { useMemo } from 'react'
import { sampleStats } from '../../stats/sample.ts'
import { currentYear } from '../years.ts'
import { formatInt, formatPercent } from '../fmt.ts'
import { HeatStrip, ShareCardPreview } from './ShareCardPreview.tsx'

export function ContributionWall() {
  const stats = useMemo(() => sampleStats('heavy', currentYear()), [])
  const { calendar, totals } = stats
  return (
    <div className="wr-wall">
      <ShareCardPreview
        decorative
        username={stats.username}
        year={stats.year}
        avatarUrl={stats.profile.avatarUrl}
        headline="Your year in code, unwrapped"
        art={<HeatStrip levels={calendar.days.map((d) => d.level)} weeks={22} />}
        metrics={[
          { label: 'Contributions', value: formatInt(calendar.total), fill: 'pink' },
          { label: 'Pull requests', value: formatInt(totals.pullRequests.value), fill: 'blue' },
          { label: 'Longest streak', value: formatInt(calendar.longestStreak.days), fill: 'indigo' },
          { label: 'Active days', value: formatInt(calendar.activeDays), fill: 'green' },
        ]}
        listLabel="Top languages"
        list={stats.languages.slice(0, 3).map((l) => ({ name: l.name, value: formatPercent(l.share) }))}
      />
    </div>
  )
}
