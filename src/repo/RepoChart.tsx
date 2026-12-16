import { useMemo, useState } from 'react'
import { Heading } from '@primer/react-brand/esm'
import { formatCompact, formatDate, formatInt, MONTH_NAMES, plural } from '../app/fmt.ts'
import { TrackDisclosure } from '../app/components/TrackDisclosure.tsx'
import { spaceStarTicks, starHistoryRanges, starPlot, type RepoStarHistory, type StarSeries } from './stars.ts'
import type { ReleaseEntry, WeekBucket } from './types.ts'

function StarTrend({ series, range }: { series: StarSeries; range: keyof RepoStarHistory }) {
  const { dots, ticks } = starPlot(series, range)
  const last = dots.at(-1)!
  const wide = new Set(spaceStarTicks(ticks, range === 'year' ? 0.074 : 0.095))
  const medium = new Set(spaceStarTicks(ticks, range === 'year' ? 0.09 : 0.12))
  const compact = new Set(spaceStarTicks(ticks, range === 'year' ? 0.18 : 0.23))
  return (
    <div className="rp-star-chart__trend" aria-hidden="true">
      <div className="rp-star-chart__scale">{last.total > 0 && <span>{formatCompact(last.total)}</span>}<span>0</span></div>
      <div className="rp-star-chart__graph">
        <svg className="rp-star-chart__plot" viewBox="0 0 100 100" preserveAspectRatio="none">
          <path d="M0 0H100 M0 50H100 M0 100H100" className="rp-star-chart__grid" />
          <polyline points={`0,100 ${dots.map(({ x, y }) => `${x * 100},${(1 - y) * 100}`).join(' ')}`} className="rp-star-chart__line" />
        </svg>
        {dots.map(({ through, total, x, y }) => (
          <span key={through} className="rp-star-chart__dot" style={{ left: `${x * 100}%`, top: `${(1 - y) * 100}%` }}
            title={`${formatDate(through, 'short')}: ${formatInt(total)} ${plural(total, 'star')}`} />
        ))}
      </div>
      <div className="rp-star-chart__axis">
        {ticks.map((tick) => (
          <span key={tick.label} data-compact={compact.has(tick) || undefined} data-medium={medium.has(tick) || undefined}
            data-wide={wide.has(tick) || undefined} style={{ left: `${tick.x * 100}%` }}>
            {tick.label}
          </span>
        ))}
      </div>
    </div>
  )
}

export function StarHistoryCharts({ history, year }: { history: RepoStarHistory | undefined; year: number }) {
  return (
    <div className="rp-star-charts">
      {starHistoryRanges(history, year).map(({ range, label, series }) => {
        const last = series?.points.at(-1)
        return (
          <figure className="wr-card rp-chart-card rp-star-chart" key={range} data-range={range}>
            <figcaption>
              <Heading as="h3" size="6" className="rp-h3">{label}</Heading>
              {last && <p className="rp-star-chart__total">{formatInt(last.total)} {plural(last.total, 'star')}</p>}
            </figcaption>
            {series && last ? <>
              <StarTrend series={series} range={range} />
              <p className="rp-star-chart__period"><time dateTime={series.from}>{formatDate(series.from, 'short')}</time> – <time dateTime={last.through}>{formatDate(last.through, 'short')}</time></p>
              <TrackDisclosure as="h4" icon="star" title={`Data: ${label}`}>
                <div className="rp-chart__table" role="region" aria-label={`${label} data`} tabIndex={0}>
                  <table aria-label={label}>
                    <thead><tr><th scope="col">Through</th><th scope="col">Cumulative stars</th></tr></thead>
                    <tbody>{series.points.map(({ through, total }) => (
                      <tr key={through}><th scope="row">{formatDate(through, 'short')}</th><td>{formatInt(total)}</td></tr>
                    ))}</tbody>
                  </table>
                </div>
              </TrackDisclosure>
            </> : <p>{history ? 'Not enough star history to chart this range.' : 'Refresh this saved Flashback to load star history.'}</p>}
          </figure>
        )
      })}
    </div>
  )
}

const BAR = 14
const GAP = 4
const HEIGHT = 168

const weekInks = ['cyan', 'violet', 'pink', 'coral']

/** A year of weekly commits as an SVG bar chart with its data table visible below. */
export function WeeklyChart({ weeks, year }: { weeks: WeekBucket[]; year: number }) {
  const [active, setActive] = useState<number | null>(null)
  const max = Math.max(1, ...weeks.map((w) => w.commits))
  const peak = weeks.reduce((best, w, i) => (w.commits > (weeks[best]?.commits ?? -1) ? i : best), 0)
  const width = Math.max(1, weeks.length * (BAR + GAP) - GAP)
  const total = weeks.reduce((s, w) => s + w.commits, 0)
  const activeWeeks = weeks.filter((w) => w.commits > 0).length

  const monthTicks = useMemo(() => {
    const ticks: { left: number; label: string; minor: boolean }[] = []
    let last = -1
    weeks.forEach((w, i) => {
      // Daily data can include clipped boundary weeks; keep their labels inside the selected year.
      const middle = Date.parse(`${w.start}T00:00:00Z`) + 3 * 86_400_000
      const month = new Date(Math.max(Date.UTC(year, 0, 1), Math.min(Date.UTC(year, 11, 31), middle))).getUTCMonth()
      if (month !== last) {
        last = month
        ticks.push({ left: ((i * (BAR + GAP)) / width) * 100, label: MONTH_NAMES[month]?.slice(0, 3) ?? '', minor: month % 2 === 1 })
      }
    })
    return ticks
  }, [weeks, width, year])

  const shown = active ?? peak
  const shownWeek = weeks[shown]
  const peakWeek = weeks[peak]
  const summary = `Commits per week in ${year}. ${formatInt(total)} ${plural(total, 'commit')} across ${activeWeeks} of ${weeks.length} weeks.${
    peakWeek && peakWeek.commits > 0 ? ` The busiest week started ${formatDate(peakWeek.start, 'monthDay')} with ${formatInt(peakWeek.commits)}.` : ''
  }`

  return (
    <figure className="rp-chart">
      <svg viewBox={`0 0 ${width} ${HEIGHT}`} role="img" aria-label={summary} className="rp-chart__svg" preserveAspectRatio="none" onPointerLeave={() => setActive(null)}>
        <g aria-hidden="true">
          {weeks.map((w, i) => {
            const h = w.commits > 0 ? Math.max(6, (w.commits / max) * HEIGHT) : 3
            const x = i * (BAR + GAP)
            return (
              <g key={w.start} onPointerEnter={() => setActive(i)}>
                <rect x={x - GAP / 2} y={0} width={BAR + GAP} height={HEIGHT} fill="transparent" />
                <rect
                  x={x}
                  y={HEIGHT - h}
                  width={BAR}
                  height={h}
                  rx={3}
                  className={`rp-chart__bar${w.commits === 0 ? ' is-empty' : ''}${i === shown ? ' is-active' : ''}`}
                  style={{ ['--i' as string]: i, ['--week-ink' as string]: `var(--fb-${weekInks[Math.floor(i * weekInks.length / weeks.length)]})` }}
                />
              </g>
            )
          })}
        </g>
      </svg>
      <div className="rp-chart__axis" aria-hidden="true">
        {monthTicks.map((t) => (
          <span key={t.label} className={t.minor ? 'is-minor' : undefined} style={{ left: `${t.left}%` }}>
            {t.label}
          </span>
        ))}
      </div>
      <figcaption className="rp-chart__caption" aria-hidden="true">
        {shownWeek && (active !== null || shownWeek.commits > 0) && (
          <>
            <strong>Week of {formatDate(shownWeek.start, 'monthDay')}</strong> · {formatInt(shownWeek.commits)} {plural(shownWeek.commits, 'commit')}
            {active === null && shownWeek.commits > 0 ? ' · the busiest week' : ''}
          </>
        )}
      </figcaption>
      <div className="rp-chart__table" role="region" aria-label="Commits per week" tabIndex={0}>
        <table>
          <caption className="wr-sr-only">Commits per week in {year}</caption>
          <thead>
            <tr>
              <th scope="col">Week starting</th>
              <th scope="col">Commits</th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((w) => (
              <tr key={w.start}>
                <th scope="row">{formatDate(w.start, 'short')}</th>
                <td>{formatInt(w.commits)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  )
}

export function ReleaseChart({ releases, through, partial }: {
  releases: readonly ReleaseEntry[]
  through: string
  partial: boolean
}) {
  const months = MONTH_NAMES.slice(0, Number(through.slice(5, 7))).map((name) => ({ name, stable: 0, prereleases: 0 }))
  for (const release of releases) {
    const month = months[Number(release.date.slice(5, 7)) - 1]
    if (month) month[release.prerelease ? 'prereleases' : 'stable']++
  }
  const max = Math.max(1, ...months.map(({ stable, prereleases }) => stable + prereleases))
  return (
    <figure className="wr-card rp-release-chart" aria-labelledby="rp-release-chart-title">
      <figcaption className="rp-release-chart__head">
        <div>
          <Heading as="h3" size="6" className="rp-h3" id="rp-release-chart-title">Releases by month</Heading>
          <p className="wr-muted">
            {partial ? 'Counts reflect the partial list GitHub returned.' : 'Releases grouped by publication month (UTC).'}
          </p>
        </div>
        <ul className="rp-release-chart__legend" aria-label="Release types">
          <li><span className="rp-release-chart__stable" aria-hidden="true" /> Stable releases</li>
          <li><span className="rp-release-chart__preview" aria-hidden="true" /> Pre-releases</li>
        </ul>
      </figcaption>
      <ol className="rp-release-chart__months" role="list" aria-label="Monthly release counts">
        {months.map(({ name, stable, prereleases }) => {
          const total = stable + prereleases
          return (
            <li key={name}>
              <span className="wr-sr-only">
                {name}: {partial && total === 0 ? 'no releases found in the partial list'
                  : `${stable} ${plural(stable, 'stable release')}, ${prereleases} ${plural(prereleases, 'pre-release')}${partial ? ' found' : ''}`}.
              </span>
              <div className="rp-release-chart__plot" aria-hidden="true">
                <div className="rp-release-chart__stack" style={{ ['--release-extent' as string]: `${(total / max) * 100}%` }}>
                  <span className="rp-release-chart__count">
                    {partial ? (total > 0 ? `${formatInt(total)}+` : '—') : formatInt(total)}
                  </span>
                  {total > 0 && (
                    <>
                      <span className="rp-release-chart__stable" style={{ flexGrow: stable }} />
                      <span className="rp-release-chart__preview" style={{ flexGrow: prereleases }} />
                    </>
                  )}
                </div>
              </div>
              <span className="rp-release-chart__month" aria-hidden="true">{name.slice(0, 3)}</span>
            </li>
          )
        })}
      </ol>
    </figure>
  )
}
