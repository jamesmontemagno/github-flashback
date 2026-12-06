/**
 * Decorative hero preview: a GitHub-style contribution wall built from demo data, popping in as a diagonal wave
 * with a few cells twinkling afterwards. Purely DOM/CSS; hidden from assistive tech.
 */
import { useMemo } from 'react'
import { sampleStats } from '../../stats/sample.ts'
import { currentYear } from '../years.ts'
import { formatInt, weekdayOf } from '../fmt.ts'
import { useMatchMedia } from '../hooks.ts'
import { Icon } from './icons.tsx'

interface Cell {
  key: string
  col: number
  row: number
  level: number
  twinkle: boolean
}

function buildCells(weeks: number): Cell[] {
  const days = sampleStats('heavy', currentYear()).calendar.days
  const offset = weekdayOf(days[0]?.date ?? `${currentYear()}-01-01`)
  const cells: Cell[] = days.map((d, i) => {
    const col = Math.floor((i + offset) / 7)
    const row = (i + offset) % 7
    // Cheap deterministic hash so the same cells twinkle on every load.
    const h = ((i * 2654435761) >>> 0) % 97
    return { key: d.date, col, row, level: d.level, twinkle: d.level >= 2 && h < 9 }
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

  return (
    <div className="wr-wall" aria-hidden="true">
      <div className="wr-wall__glow" />
      <div className="wr-wall__card">
        <div className="wr-wall__head">
          <span className="wr-wall__title">
            <Icon name="calendar" size={16} /> {formatInt(stats.calendar.total)} contributions in {stats.year}
          </span>
        </div>
        <div className="wr-wall__grid" style={{ ['--weeks' as string]: weeks }}>
          {cells.map((c) => (
            <i
              key={c.key}
              className={`wr-heat wr-heat--${c.level}${c.twinkle ? ' wr-heat--twinkle' : ''}`}
              style={{
                gridColumn: c.col + 1,
                gridRow: c.row + 1,
                ['--d' as string]: `${c.col * 16 + c.row * 7}ms`,
                ['--t' as string]: `${(c.col * 37 + c.row * 11) % 5}s`,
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
      <div className="wr-wall__chip wr-wall__chip--a">
        <Icon name="flame" size={16} /> {stats.calendar.longestStreak.days}-day streak
      </div>
      <div className="wr-wall__chip wr-wall__chip--b">
        <Icon name="sparkle" size={16} /> {stats.archetype.title}
      </div>
      <div className="wr-wall__chip wr-wall__chip--c">
        <Icon name="pr" size={16} /> {formatInt(stats.totals.pullRequests.value)} pull requests
      </div>
    </div>
  )
}
