import type { ReactNode } from 'react'
import type { Stat, WrappedStats } from '../../stats/types.ts'
import { commentedThreadsLabel, formatStatNumber } from '../../stats/copy.ts'
import { formatCompact, formatInt, formatPercent, formatSignedPercent } from '../fmt.ts'
import { ProvChip, Section } from './common.tsx'

function value(stat: Stat<number>): string {
  return formatStatNumber(stat)
}

function Tile({ label, stat, sub }: { label: string; stat: Stat<number>; sub?: ReactNode }) {
  return (
    <li className="wr-tile">
      <div className="wr-tile__top">
        <span className="wr-tile__label">{label}</span>
        <ProvChip stat={stat} subject={label} />
      </div>
      <strong className="wr-tile__value">{value(stat)}</strong>
      {sub && <span className="wr-tile__sub">{sub}</span>}
    </li>
  )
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

export function Summary({ stats }: { stats: WrappedStats }) {
  const { totals, yearOverYear } = stats
  const yoy = yearOverYear?.deltaPct ?? null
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
        <Tile label="Commits" stat={totals.commits} />
        <Tile
          label="Pull requests"
          stat={totals.pullRequests}
          sub={
            totals.pullRequestsMerged.provenance !== 'unavailable'
              ? `${formatInt(totals.pullRequestsMerged.value)} merged${
                  totals.mergeRate.value === null ? '' : ` · ${formatPercent(totals.mergeRate.value)} merge rate`
                }`
              : undefined
          }
        />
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
      <details className="wr-summary-more">
        <summary>More stats</summary>
        <dl className="wr-summary-more__grid">
          <MoreStat
            label="Issues opened"
            stat={totals.issuesOpened}
            detail={totals.issuesClosed.provenance !== 'unavailable' ? `${formatInt(totals.issuesClosed.value)} closed` : undefined}
          />
          <MoreStat label="Reviews" stat={totals.reviews} />
          <MoreStat label={commentedThreadsLabel()} stat={totals.commentedThreads} />
        </dl>
      </details>
    </Section>
  )
}
