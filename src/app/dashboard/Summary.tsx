import type { ReactNode } from 'react'
import type { Stat, WrappedStats } from '../../stats/types.ts'
import { commentedThreadsLabel, funFacts } from '../../stats/copy.ts'
import { formatCompact, formatDate, formatInt, formatPercent, formatSignedPercent, MONTH_NAMES, plural, WEEKDAY_NAMES } from '../fmt.ts'
import { useCountUp, useInView } from '../hooks.ts'
import { Icon } from '../components/icons.tsx'
import type { IconName } from '../components/icons.tsx'
import { ProvChip, Quiet, Section } from './common.tsx'
import { EstimateNote } from './CalendarEstimate.tsx'

const isUnavailable = (stat: Stat<number>) => stat.provenance === 'unavailable'
const isApprox = (stat: Stat<number>) => stat.provenance === 'sampled' || stat.provenance === 'estimated'

/** A number that counts up once scrolled into view; assistive tech always gets the final value. */
function CountUp({ stat, className }: { stat: Stat<number>; className?: string }) {
  const [ref, seen] = useInView<HTMLSpanElement>({ threshold: 0.3 })
  const live = useCountUp(stat.value, seen && !isUnavailable(stat))
  const prefix = isApprox(stat) ? '≈' : ''
  const final = isUnavailable(stat) ? 'n/a' : `${prefix}${formatInt(stat.value)}`
  return (
    <span ref={ref} className={className}>
      <span aria-hidden="true">{isUnavailable(stat) ? 'n/a' : `${prefix}${formatInt(live)}`}</span>
      <span className="wr-sr-only">{final}</span>
    </span>
  )
}

interface TileProps {
  label: string
  icon: IconName
  stat: Stat<number>
  sub?: ReactNode
  big?: boolean
  children?: ReactNode
}

function Tile({ label, icon, stat, sub, big, children }: TileProps) {
  return (
    <li className={`wr-card wr-tile ${big ? 'wr-tile--big' : ''}`}>
      <div className="wr-tile__top">
        <span className="wr-tile__label">
          <Icon name={icon} size={16} />
          {label}
        </span>
        <ProvChip stat={stat} subject={label} />
      </div>
      <CountUp stat={stat} className="wr-tile__value" />
      {sub && <p className="wr-tile__sub">{sub}</p>}
      {children}
    </li>
  )
}

/** Tiny labelled bar chart (months, weekdays). */
export function MiniBars({
  values,
  labels,
  highlight,
  caption,
}: {
  values: number[]
  labels: string[]
  highlight: number
  caption: string
}) {
  const max = Math.max(1, ...values)
  return (
    <div className="wr-mini" role="img" aria-label={caption}>
      {values.map((v, i) => (
        <span key={i} className={`wr-mini__col ${i === highlight ? 'is-peak' : ''}`}>
          <i style={{ height: `${Math.max(4, (v / max) * 100)}%`, ['--i' as string]: i }} />
          <b aria-hidden="true">{labels[i]}</b>
        </span>
      ))}
    </div>
  )
}

function Ring({ fraction }: { fraction: number }) {
  const pct = Math.max(0, Math.min(1, fraction))
  return (
    <div className="wr-ring" style={{ ['--pct' as string]: `${pct * 100}%` }} aria-hidden="true">
      <span>{formatPercent(pct)}</span>
    </div>
  )
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export function Summary({ stats }: { stats: WrappedStats }) {
  const { totals, calendar, yearOverYear } = stats
  const activeDays = calendar.activeDays
  const commitsPerDay =
    totals.commits.provenance !== 'unavailable' && activeDays > 0 ? totals.commits.value / activeDays : null
  const yoy = yearOverYear?.deltaPct ?? null
  const monthLabels = MONTH_NAMES.map((m) => m.slice(0, 1))

  return (
    <Section
      id="numbers"
      eyebrow="The numbers"
      title="Here’s what you shipped."
      lead="Every number carries a tag that says how it was measured. Hover or focus a tag to see what it means."
    >
      <ul className="wr-tiles" aria-label="Summary statistics">
        <Tile
          big
          label="Contributions"
          icon="bolt"
          stat={totals.contributions}
          sub={
            yoy !== null && yearOverYear ? (
              <span className={`wr-delta ${yoy >= 0 ? 'is-up' : 'is-down'}`}>
                <Icon name={yoy >= 0 ? 'arrow-up-right' : 'arrow-down'} size={14} />
                {formatSignedPercent(yoy)} vs {yearOverYear.previousYear}
              </span>
            ) : (
              `across ${formatInt(activeDays)} active ${plural(activeDays, 'day')}`
            )
          }
        >
          <MiniBars
            values={calendar.byMonth}
            labels={monthLabels}
            highlight={calendar.busiestMonth?.month ?? -1}
            caption={`Contributions by month. ${calendar.busiestMonth ? `${MONTH_NAMES[calendar.busiestMonth.month]} was the busiest.` : ''}`}
          />
        </Tile>
        <Tile
          label="Commits"
          icon="commit"
          stat={totals.commits}
          sub={commitsPerDay !== null ? `${commitsPerDay.toFixed(1)} per active day` : undefined}
        />
        <Tile
          label="Pull requests"
          icon="pr"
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
          label="Issues opened"
          icon="issue"
          stat={totals.issuesOpened}
          sub={
            totals.issuesClosed.provenance !== 'unavailable' ? `${formatInt(totals.issuesClosed.value)} closed` : undefined
          }
        />
        <Tile label="Reviews" icon="eye" stat={totals.reviews} sub="pull requests you reviewed" />
        <Tile
          label={capitalize(commentedThreadsLabel())}
          icon="comment"
          stat={totals.commentedThreads}
          sub="issues and PRs you joined in on"
        />
        <Tile
          label="Stars earned"
          icon="star"
          stat={totals.starsEarned}
          sub={
            totals.starsGiven.provenance !== 'unavailable'
              ? `and you gave ${formatCompact(totals.starsGiven.value)}`
              : undefined
          }
        />
      </ul>
      <Highlights stats={stats} />
    </Section>
  )
}

function Highlights({ stats }: { stats: WrappedStats }) {
  const { calendar } = stats
  const days = calendar.days.length
  const facts = funFacts(stats)
  const dayWeekday = calendar.busiestDay ? new Date(`${calendar.busiestDay.date}T00:00:00Z`).getUTCDay() : null

  if (calendar.total === 0) {
    return (
      <Quiet>
        No public contributions in {stats.year} yet. Your busiest day, month and streak will show up here once you do.
      </Quiet>
    )
  }

  return (
    <>
      <ul className="wr-highlights" aria-label="Highlights">
        {calendar.busiestDay && (
          <li className="wr-card wr-hl">
            <span className="wr-hl__label">Busiest day</span>
            <strong className="wr-hl__value">{formatDate(calendar.busiestDay.date, 'monthDay')}</strong>
            <span className="wr-hl__sub">
              {dayWeekday !== null ? `${WEEKDAY_NAMES[dayWeekday]} · ` : ''}
              {formatInt(calendar.busiestDay.count)} {plural(calendar.busiestDay.count, 'contribution')}
            </span>
          </li>
        )}
        {calendar.busiestMonth && (
          <li className="wr-card wr-hl">
            <span className="wr-hl__label">Busiest month</span>
            <strong className="wr-hl__value">{MONTH_NAMES[calendar.busiestMonth.month]}</strong>
            <span className="wr-hl__sub">{formatInt(calendar.busiestMonth.count)} contributions</span>
          </li>
        )}
        {calendar.busiestWeekday && (
          <li className="wr-card wr-hl">
            <span className="wr-hl__label">Busiest day of the week</span>
            <strong className="wr-hl__value">{WEEKDAY_NAMES[calendar.busiestWeekday.weekday]}s</strong>
            <MiniBars
              values={calendar.byWeekday}
              labels={['S', 'M', 'T', 'W', 'T', 'F', 'S']}
              highlight={calendar.busiestWeekday.weekday}
              caption={`Contributions by day of the week. ${WEEKDAY_NAMES[calendar.busiestWeekday.weekday]} was the busiest.`}
            />
          </li>
        )}
        <li className="wr-card wr-hl">
          <span className="wr-hl__label">
            <Icon name="flame" size={14} /> Longest streak
          </span>
          <strong className="wr-hl__value">
            {formatInt(calendar.longestStreak.days)} {plural(calendar.longestStreak.days, 'day')}
          </strong>
          <span className="wr-hl__sub">
            {calendar.longestStreak.start && calendar.longestStreak.end && calendar.longestStreak.days > 1
              ? `${formatDate(calendar.longestStreak.start, 'monthDay')} to ${formatDate(calendar.longestStreak.end, 'monthDay')}`
              : 'Your next one starts today.'}
            {calendar.currentStreak.days > 0 && ` · current: ${calendar.currentStreak.days}`}
          </span>
        </li>
        <li className="wr-card wr-hl wr-hl--ring">
          <div>
            <span className="wr-hl__label">Active days</span>
            <strong className="wr-hl__value">{formatInt(calendar.activeDays)}</strong>
            <span className="wr-hl__sub">
              of {formatInt(days)}
              {stats.isPartialYear ? ' so far' : ' days'}
            </span>
          </div>
          <Ring fraction={days > 0 ? calendar.activeDays / days : 0} />
        </li>
        <li className="wr-card wr-hl">
          <span className="wr-hl__label">Longest break</span>
          <strong className="wr-hl__value">
            {formatInt(calendar.quietestStretch.days)} {plural(calendar.quietestStretch.days, 'day')}
          </strong>
          <span className="wr-hl__sub">
            {calendar.quietestStretch.days >= 5 ? 'Rest is part of shipping. You came back anyway.' : 'Barely a pause.'}
          </span>
        </li>
      </ul>
      <EstimateNote stats={stats} />

      {facts.length > 0 && (
        <div className="wr-facts">
          <h3 className="wr-facts__title">
            <Icon name="sparkle" size={16} /> Fun facts
          </h3>
          <ul className="wr-facts__list">
            {facts.slice(0, 8).map((fact) => (
              <li key={fact} className="wr-chip">
                {fact}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}
