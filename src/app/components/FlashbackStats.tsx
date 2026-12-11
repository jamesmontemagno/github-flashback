import { Heading } from '@primer/react-brand/esm'
import { useActivityCounts } from '../../stats/useActivityCounts.ts'
import { formatCompact, formatInt } from '../fmt.ts'
import { useInView } from '../hooks.ts'
import { CountUp } from './CountUp.tsx'

const reports = [
  { key: 'wrapped', label: 'Profile report', color: 'var(--fb-gold)' },
  { key: 'repo', label: 'Repo report', color: 'var(--fb-coral)' },
  { key: 'compare', label: 'Comparison', color: 'var(--fb-cyan)' },
] as const

export function FlashbackStats() {
  const { counts, loading } = useActivityCounts()
  const [ref, seen] = useInView<HTMLElement>()
  return (
    <section ref={ref} className={`wr-activity${seen ? ' is-in' : ''}`} aria-labelledby="flashback-stats-title" aria-busy={loading}>
      <div>
        <Heading as="h2" size="6" className="wr-activity__title" id="flashback-stats-title">Flashback Stats</Heading>
        <p>{counts ? 'All-time community totals' : loading ? 'Loading totals…' : 'Totals unavailable'}</p>
      </div>
      <dl>
        {reports.map(({ key, label, color }, i) => {
          const count = counts?.[key]
          return (
            <div key={key}>
              <dt>{count === 1 ? label : `${label}s`}</dt>
              <dd style={{ color }} title={count === undefined ? undefined : formatInt(count)}>
                {count === undefined ? '—' : <CountUp text={formatCompact(count)} durationMs={1000 + i * 150} />}
              </dd>
            </div>
          )
        })}
      </dl>
      {counts && (
        <div className="wr-activity__mix" aria-hidden="true">
          {reports.map(({ key, color }) => <span key={key} style={{ flexGrow: counts[key], backgroundColor: color }} />)}
        </div>
      )}
    </section>
  )
}
