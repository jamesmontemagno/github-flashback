import { useMemo, useState } from 'react'
import { formatDate, formatInt, MONTH_NAMES, plural } from '../app/fmt.ts'
import type { WeekBucket } from './types.ts'

const BAR = 14
const GAP = 4
const HEIGHT = 168

/** A year of weekly commits as an SVG bar chart. The summary is announced; the numbers are one click away in a table. */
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
                  style={{ ['--i' as string]: i }}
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
      <details className="rp-chart__data">
        <summary>Show the numbers as a table</summary>
        <div className="rp-chart__table" tabIndex={0} role="region" aria-label="Commits per week">
          <table>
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
      </details>
    </figure>
  )
}
