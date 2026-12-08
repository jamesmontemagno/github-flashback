/**
 * Decorative landing preview: a GitHub-style contribution wall built from the sample profile, popping in once as a
 * diagonal wave. Purely DOM/CSS; hidden from assistive tech.
 */
import { useMemo } from 'react'
import { sampleStats } from '../../stats/sample.ts'
import { currentYear } from '../years.ts'
import { formatInt, weekdayOf } from '../fmt.ts'
import { useMatchMedia } from '../hooks.ts'
import { Icon } from './icons.tsx'
import type { IconName } from './icons.tsx'

interface Cell {
  key: string
  col: number
  row: number
  level: number
}

function buildCells(weeks: number): Cell[] {
  const days = sampleStats('heavy', currentYear()).calendar.days
  const offset = weekdayOf(days[0]?.date ?? `${currentYear()}-01-01`)
  const cells: Cell[] = days.map((d, i) => {
    const col = Math.floor((i + offset) / 7)
    const row = (i + offset) % 7
    return { key: d.date, col, row, level: d.level }
  })
  const maxCol = Math.max(...cells.map((c) => c.col))
  const first = Math.max(0, maxCol + 1 - weeks)
  return cells.filter((c) => c.col >= first).map((c) => ({ ...c, col: c.col - first }))
}

export function ContributionWall() {
  const compact = useMatchMedia('(max-width: 640px)')
  const weeks = compact ? 22 : 40
  const cells = useMemo(() => buildCells(weeks), [weeks])
  const stats = useMemo(() => sampleStats('heavy', currentYear()), [])
  const hourMax = Math.max(1, ...stats.timing.hourly)
  const headline: { icon: IconName; value: string; label: string }[] = [
    { icon: 'calendar', value: formatInt(stats.calendar.total), label: 'contributions' },
    { icon: 'flame', value: `${stats.calendar.longestStreak?.days ?? 0} days`, label: 'longest streak' },
    { icon: 'pr', value: formatInt(stats.totals.pullRequestsMerged.value), label: 'PRs merged' },
    { icon: 'code', value: stats.languages[0]?.name ?? 'Code', label: 'top language' },
  ]

  return (
    <div className="wr-wall" aria-hidden="true">
      <div className="wr-wall__card">
        <div className="wr-wall__head">
          <span className="wr-wall__who">
            <span className="wr-wall__avatar">
              <Icon name="user" size={16} />
            </span>
            <span>
              <span className="wr-wall__title">@{stats.username}</span>
              <span className="wr-wall__sub">{stats.year} Wrapped · sample</span>
            </span>
          </span>
          <span className="wr-wall__pill">
            <Icon name="sparkle" size={12} /> {stats.archetype.title}
          </span>
        </div>
        <dl className="wr-wall__stats">
          {headline.map((s, i) => (
            <div key={s.label} className="wr-wall__stat" style={{ ['--d' as string]: `${200 + i * 90}ms` }}>
              <dt>
                <Icon name={s.icon} size={12} /> {s.label}
              </dt>
              <dd>{s.value}</dd>
            </div>
          ))}
        </dl>
        <div className="wr-wall__grid" style={{ ['--weeks' as string]: weeks }}>
          {cells.map((c) => (
            <i
              key={c.key}
              className={`wr-heat wr-heat--${c.level}`}
              style={{
                gridColumn: c.col + 1,
                gridRow: c.row + 1,
                ['--d' as string]: `${c.col * 16 + c.row * 7}ms`,
              }}
            />
          ))}
        </div>
        <div className="wr-wall__legend">
          Less
          {[0, 1, 2, 3, 4].map((l) => (
            <i key={l} className={`wr-heat wr-heat--${l}`} />
          ))}
          More
        </div>
        <div className="wr-wall__split">
          <div className="wr-wall__mini">
            <span className="wr-wall__minilabel">Commits by hour</span>
            <div className="wr-wall__hours">
              {stats.timing.hourly.map((n, h) => (
                <i key={h} style={{ ['--h' as string]: n / hourMax, ['--d' as string]: `${700 + h * 28}ms` }} />
              ))}
            </div>
          </div>
          <div className="wr-wall__mini">
            <span className="wr-wall__minilabel">Languages</span>
            <div className="wr-wall__langs">
              {stats.languages.slice(0, 6).map((l) => (
                <i key={l.name} style={{ flexGrow: Math.max(l.share, 0.02), background: l.color }} />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
