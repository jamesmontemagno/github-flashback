import type { ReactNode } from 'react'
import type { Stat, WrappedStats } from '../../stats/types.ts'
import { commentedThreadsLabel, formatStatNumber } from '../../stats/copy.ts'
import { formatCompact, formatInt, formatPercent, formatSignedPercent, plural } from '../fmt.ts'
import { CountUp } from '../components/CountUp.tsx'
import { isEstimatedCalendar } from './CalendarEstimate.tsx'
import { ProvChip, Section } from './common.tsx'

function value(stat: Stat<number>): ReactNode {
  return <CountUp text={formatStatNumber(stat)} />
}

function Tile({ label, stat, sub }: { label: string; stat: Stat<number>; sub?: ReactNode }) {
  return (
    <li className="wr-tile">
      <div className="wr-tile__top">
        <span className="wr-tile__label">{label}</span>
        <ProvChip stat={stat} subject={label} />
      </div>
      <strong className="wr-tile__value">{value(stat)}</strong>
      {sub ? <span className="wr-tile__sub">{sub}</span> : <span className="wr-tile__sub" aria-hidden="true">{'\u00a0'}</span>}
    </li>
  )
}

function commitsSub(stats: WrappedStats): string | undefined {
  const { activeDays, longestStreak } = stats.calendar
  if (activeDays <= 0) return undefined
  const approx = isEstimatedCalendar(stats) ? '≈' : ''
  const days = `${approx}${formatInt(activeDays)} active ${plural(activeDays, 'day')}`
  return longestStreak.days > 1 ? `${days} · ${formatInt(longestStreak.days)}-day streak` : days
}

function pullRequestsSub({ pullRequestsMerged, mergeRate }: WrappedStats['totals']): string | undefined {
  if (pullRequestsMerged.provenance === 'unavailable') return undefined
  const merged = `${formatStatNumber(pullRequestsMerged)} merged`
  if (mergeRate.value === null) return merged
  const approx = mergeRate.provenance === 'exact' ? '' : '≈'
  return `${merged} · ${approx}${formatPercent(mergeRate.value)} merge rate`
}

function MoreStat({ label, stat, detail }: { label: string; stat: Stat<number>; detail?: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {value(stat)}
        <ProvChip stat={stat} subject={label} />
      </dd>
      {detail && <dd className="wr-summary-more__detail">{detail}</dd>}
    </div>
  )
}

/** Private work GitHub only reports as one total, so it is in Contributions but in no per-type count. */
function hiddenPrivateNote(stats: WrappedStats): string | null {
  const hidden = stats.boost?.restrictedContributions ?? 0
  if (hidden <= 0) return null
  const one = hidden === 1
  const counted = stats.calendar.source !== 'search-fallback' ? ` ${one ? 'It still counts' : 'They still count'} toward Contributions.` : ''
  return `Commits, pull requests, issues, and reviews leave out ${formatInt(hidden)} private ${plural(hidden, 'contribution')} in ${one ? 'a repository' : 'repositories'} Flashback can’t access.${counted}`
}

export function Summary({ stats }: { stats: WrappedStats }) {
  const { totals, yearOverYear } = stats
  const yoy = yearOverYear?.deltaPct ?? null
  const hidden = hiddenPrivateNote(stats)
  return (
    <Section id="numbers" title="Here’s what you shipped" className="wr-summary">
      <ul className="wr-tiles wr-tiles--summary" aria-label="Summary statistics">
        <Tile
          label="Contributions"
          stat={totals.contributions}
          sub={
            yoy !== null && yearOverYear
              ? `${formatSignedPercent(yoy)} vs ${yearOverYear.previousYear}`
              : undefined
          }
        />
        <Tile label="Commits" stat={totals.commits} sub={commitsSub(stats)} />
        <Tile label="Pull requests" stat={totals.pullRequests} sub={pullRequestsSub(totals)} />
        <Tile
          label="Stars earned"
          stat={totals.starsEarned}
          sub={
            totals.starsGiven.provenance !== 'unavailable'
              ? `Gave ${formatCompact(totals.starsGiven.value)}`
              : undefined
          }
        />
      </ul>
      <dl className="wr-summary-more__grid">
        <MoreStat
          label="Issues opened"
          stat={totals.issuesOpened}
          detail={totals.issuesClosed.provenance !== 'unavailable' ? `${formatInt(totals.issuesClosed.value)} closed` : undefined}
        />
        <MoreStat label="Reviews" stat={totals.reviews} />
        <MoreStat label={commentedThreadsLabel()} stat={totals.commentedThreads} />
      </dl>
      {hidden && <p className="wr-summary__hidden">{hidden}</p>}
    </Section>
  )
}
