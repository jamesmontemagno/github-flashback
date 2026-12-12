import type { ReactNode } from 'react'
import { brandConfig } from '../../brand/brand.config.ts'
import type { Stat, WrappedStats } from '../../stats/types.ts'
import { commentedThreadsLabel, formatStatNumber } from '../../stats/copy.ts'
import { formatInt, formatPercent, formatSignedPercent, plural } from '../fmt.ts'
import { CountUp } from '../components/CountUp.tsx'
import { isEstimatedCalendar } from './calendarSource.ts'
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

function contributionsSub(stats: WrappedStats): ReactNode {
  const { activeDays, longestStreak } = stats.calendar
  const { yearOverYear } = stats
  const approx = isEstimatedCalendar(stats) ? '≈' : ''
  return (
    <>
      {activeDays > 0 && `${approx}${formatInt(activeDays)} active ${plural(activeDays, 'day')}`}
      {longestStreak.days > 1 && ` · ${approx}${formatInt(longestStreak.days)}-day streak`}
      {yearOverYear && yearOverYear.deltaPct !== null && (
        <span>{formatSignedPercent(yearOverYear.deltaPct)} vs {yearOverYear.previousYear}</span>
      )}
    </>
  )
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
  if (hidden <= 0) return stats.boost?.includesPrivate ? brandConfig.privateActivityNotice : null
  const one = hidden === 1
  const counted = stats.calendar.source !== 'search-fallback' ? ` ${one ? 'It still counts' : 'They still count'} toward Contributions.` : ''
  return `Commits, pull requests, issues, and reviews leave out ${formatInt(hidden)} private ${plural(hidden, 'contribution')} in ${one ? 'a repository' : 'repositories'} Flashback can’t access.${counted}`
}

export function Summary({ stats }: { stats: WrappedStats }) {
  const { totals } = stats
  const { starsOnCollaborations, starsOnForks, starsAcrossRepos, starsGiven } = totals
  const hidden = hiddenPrivateNote(stats)
  return (
    <Section id="numbers" title="Here’s what you shipped" className="wr-summary">
      <ul className="wr-tiles wr-tiles--summary" aria-label="Summary statistics">
        <Tile label="Contributions" stat={totals.contributions} sub={contributionsSub(stats)} />
        <Tile
          label="Commits"
          stat={totals.commits}
          sub={stats.boost?.includesPrivate ? 'Includes accessible private work' : 'Unique commits on default branches'}
        />
        <Tile label="Pull requests" stat={totals.pullRequests} sub={pullRequestsSub(totals)} />
        <Tile
          label="Stars on own repos"
          stat={totals.starsEarned}
          sub={
            <>
              All time, excluding forks
              {starsGiven.provenance !== 'unavailable' && <span>Gave {formatStatNumber(starsGiven)} in {stats.year}</span>}
            </>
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
        {starsAcrossRepos && starsOnCollaborations && starsOnForks && (
          <MoreStat
            label="All-time public repo stars"
            stat={starsAcrossRepos}
            detail={
              <>
                <span>{formatStatNumber(starsOnCollaborations)} on collaborations</span>
                <span>{formatStatNumber(starsOnForks)} on own forks</span>
              </>
            }
          />
        )}
      </dl>
      {hidden && <p className="wr-summary__hidden">{hidden}</p>}
    </Section>
  )
}
