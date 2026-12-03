import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import type { WrappedStats } from '../stats/types.ts'
import { Section } from '../app/dashboard/common.tsx'
import { Icon } from '../app/components/icons.tsx'
import type { IconName } from '../app/components/icons.tsx'
import { formatInt, plural } from '../app/fmt.ts'
import { useCountUp, useInView } from '../app/hooks.ts'
import { barPath, chartLayout, shortNumber } from './chart.ts'
import type { ChartBar } from './chart.ts'
import { ageCallout, buildYearsModel, growthCallout, hasYears, ordinal, rankOf, signed, streakCallout } from './model.ts'
import type { Callout, YearsModel } from './model.ts'
import './years.css'

/** Whether the "Your years on GitHub" chapter has enough history to say something. */
export function hasYearsSection(stats: WrappedStats): boolean {
  return hasYears(stats)
}

const STAR = 'm12 3.5 2.6 5.5 6 .8-4.4 4.2 1.1 6-5.3-2.9-5.3 2.9 1.1-6L3.4 9.8l6-.8z'
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

/** Width of an element, kept current as it resizes. Falls back to `fallback` where nothing can be measured. */
function useElementWidth<T extends HTMLElement>(fallback: number) {
  const ref = useRef<T | null>(null)
  const [width, setWidth] = useState(fallback)
  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    const measure = () => {
      const next = Math.round(node.getBoundingClientRect().width)
      if (next > 0) setWidth(next)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  return [ref, width] as const
}

export function YearsSection({ stats }: { stats: WrappedStats }) {
  const model = useMemo(() => buildYearsModel(stats), [stats])
  if (!model) return null
  return (
    <Section
      id="years"
      eyebrow="Your years on GitHub"
      title="Look how far you’ve come."
      lead="Every year since you first showed up, side by side. Pick one to see its whole story."
    >
      <div className="wr-years">
        <YearsChart model={model} />
        <Callouts model={model} />
      </div>
    </Section>
  )
}

function Readout({ model, year }: { model: YearsModel; year: number }) {
  const entry = model.entries.find((e) => e.year === year)
  if (!entry) return null
  const rank = rankOf(model.entries, year)
  const href = model.chips.find((chip) => chip.year === year)?.href ?? null
  return (
    <p className="wr-years__readout">
      <strong>{year}</strong>
      <span>
        {formatInt(entry.total)} {plural(entry.total, 'contribution')}
        {year === model.inProgressYear ? ' so far' : ''}
      </span>
      {entry.total > 0 && <span className="wr-years__rank">{rank === 1 ? 'Your busiest year' : `${ordinal(rank)} busiest`}</span>}
      {href && (
        <a className="wr-years__open" href={href}>
          Open {year}
          <Icon name="arrow-right" size={14} />
        </a>
      )}
    </p>
  )
}

function ValueLabel({ bar, left, width }: { bar: ChartBar; left: number; width: number }) {
  const text = shortNumber(bar.total)
  const half = text.length * 3.8 + (bar.isPeak ? 14 : 0)
  const x = clamp(bar.center, left + half, width - 2 - half)
  const textX = bar.isPeak ? x + 7 : x
  return (
    <g className="wr-years__value">
      {bar.isPeak && <path className="wr-years__star" d={STAR} transform={`translate(${textX - text.length * 3.8 - 15} ${bar.y - 21}) scale(0.62)`} />}
      <text x={textX} y={bar.y - 9} textAnchor="middle">
        {text}
      </text>
    </g>
  )
}

function YearsChart({ model }: { model: YearsModel }) {
  const uid = useId().replace(/\W/g, '')
  const [figureRef, inView] = useInView<HTMLElement>({ threshold: 0.2 })
  const [frameRef, width] = useElementWidth<HTMLDivElement>(720)
  const [hover, setHover] = useState<number | null>(null)
  const [pinned, setPinned] = useState<number | null>(null)
  const live = useCountUp(model.lifetimeTotal, inView, 1400)

  const height = Math.round(clamp(width * 0.4, 230, 340))
  const layout = useMemo(
    () => chartLayout({ entries: model.entries, width, height, selectedYear: model.selectedYear, inProgressYear: model.inProgressYear }),
    [model, width, height],
  )
  const activeYear = hover ?? pinned ?? model.selectedYear
  const { plot } = layout
  const spanYears = model.entries.length

  return (
    <figure ref={figureRef} className={`wr-card wr-years__chart ${inView ? 'is-in' : ''}`}>
      <div className="wr-years__top">
        <div className="wr-years__hero">
          <span className="wr-years__total">
            <span aria-hidden="true">{formatInt(live)}</span>
            <span className="wr-sr-only">{formatInt(model.lifetimeTotal)}</span>
          </span>
          <span className="wr-years__since">
            contributions since {model.firstYear}, across {spanYears} {plural(spanYears, 'year')}
          </span>
        </div>
        <Readout model={model} year={activeYear} />
      </div>

      <div ref={frameRef} className="wr-years__frame">
        <svg
          className="wr-years__svg"
          role="img"
          aria-label={model.description}
          width={layout.width}
          height={layout.height}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          onPointerLeave={() => setHover(null)}
        >
          <defs>
            <linearGradient id={`${uid}-bar`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" style={{ stopColor: 'var(--gh-green-5)' }} />
              <stop offset="1" style={{ stopColor: 'var(--heat-1)' }} />
            </linearGradient>
            <linearGradient id={`${uid}-sel`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" style={{ stopColor: 'var(--gh-green-3)' }} />
              <stop offset="1" style={{ stopColor: 'var(--gh-green-4)' }} />
            </linearGradient>
            <pattern id={`${uid}-hatch`} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="3" height="7" style={{ fill: 'var(--surface-raised)', opacity: 0.6 }} />
            </pattern>
          </defs>

          {layout.ticks.map((tick) => (
            <g key={tick.value}>
              <line className={tick.value === 0 ? 'wr-years__base' : 'wr-years__grid'} x1={plot.left} x2={plot.right} y1={tick.y} y2={tick.y} />
              <text className="wr-years__tick" x={plot.left - 8} y={tick.y} dy="0.32em" textAnchor="end">
                {tick.label}
              </text>
            </g>
          ))}

          {layout.bars.map((bar) => {
            const classes = ['wr-years__col']
            if (bar.isSelected) classes.push('is-selected')
            if (bar.isInProgress) classes.push('is-live')
            if (bar.isPeak) classes.push('is-peak')
            if (bar.year === activeYear && !bar.isSelected) classes.push('is-active')
            const d = barPath(bar.x, bar.y, bar.width, bar.height)
            return (
              <g key={bar.year} className={classes.join(' ')} style={{ ['--i' as string]: bar.index } as CSSProperties}>
                <rect
                  className="wr-years__hit"
                  aria-hidden="true"
                  x={bar.slotX}
                  y={plot.top - 24}
                  width={bar.slotWidth}
                  height={layout.height - plot.top + 24}
                  onPointerEnter={() => setHover(bar.year)}
                  onClick={() => setPinned((current) => (current === bar.year ? null : bar.year))}
                />
                {d && <path className="wr-years__shape wr-years__bar" d={d} fill={`url(#${uid}-${bar.isSelected ? 'sel' : 'bar'})`} />}
                {d && bar.isInProgress && <path className="wr-years__shape wr-years__hatch" d={d} fill={`url(#${uid}-hatch)`} />}
                {bar.showValue && <ValueLabel bar={bar} left={plot.left} width={layout.width} />}
                {bar.label && (
                  <text className="wr-years__year" x={bar.center} y={plot.bottom + 20} textAnchor="middle">
                    {bar.label}
                  </text>
                )}
              </g>
            )
          })}
        </svg>
      </div>

      <ul className="wr-years__legend" aria-hidden="true">
        <li>
          <i className="wr-years__swatch is-selected" />
          {model.selectedYear}
        </li>
        <li>
          <i className="wr-years__swatch" />
          Other years
        </li>
        {model.inProgressYear !== null && (
          <li>
            <i className="wr-years__swatch is-live" />
            In progress
          </li>
        )}
      </ul>

      <nav className="wr-years__jump" aria-labelledby={`${uid}-jump`}>
        <p id={`${uid}-jump`} className="wr-years__label">
          Jump to a year
        </p>
        <ul className="wr-years__chips">
          {model.chips.map((chip) => {
            const body = (
              <>
                {chip.year}
                {chip.isInProgress && <span className="wr-years__so-far">so far</span>}
              </>
            )
            return (
              <li key={chip.year}>
                {chip.href ? (
                  <a
                    className="wr-years__chip"
                    href={chip.href}
                    onPointerEnter={() => setHover(chip.year)}
                    onPointerLeave={() => setHover(null)}
                    onFocus={() => setHover(chip.year)}
                    onBlur={() => setHover(null)}
                  >
                    {body}
                  </a>
                ) : (
                  <span className="wr-years__chip is-current" aria-current={chip.isSelected ? 'page' : undefined}>
                    {body}
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      </nav>

      <details className="wr-years__details">
        <summary>
          <Icon name="chevron" size={16} />
          View as a table
        </summary>
        <div className="wr-years__table-wrap" role="region" aria-label="Contributions per year, newest first" tabIndex={0}>
          <table className="wr-years__table">
            <thead>
              <tr>
                <th scope="col">Year</th>
                <th scope="col">Contributions</th>
                <th scope="col">
                  Change<span className="wr-sr-only"> from the year before</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {model.rows.map((row) => (
                <tr key={row.year} className={row.year === model.selectedYear ? 'is-selected' : undefined}>
                  <th scope="row">
                    {row.year}
                    {row.isInProgress && <span className="wr-years__so-far">so far</span>}
                  </th>
                  <td>{formatInt(row.total)}</td>
                  <td>{row.change === null ? '—' : signed(row.change)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      <figcaption className="wr-years__note">
        Yearly totals come from the exact calendar, which reads the public contribution graph, so they match what your
        profile shows.
        {model.inProgressYear !== null && ` ${model.inProgressYear} is still in progress, so its bar is hatched.`}
      </figcaption>
    </figure>
  )
}

function CalloutCard({ icon, callout, children }: { icon: IconName; callout: Callout; children?: ReactNode }) {
  return (
    <li className={`wr-card wr-years__call is-${callout.tone}`}>
      <span className="wr-years__call-label">
        <Icon name={icon} size={16} />
        {callout.label}
      </span>
      <span className="wr-years__call-value">{callout.value}</span>
      <p className="wr-years__call-sub">{callout.sub}</p>
      {children}
    </li>
  )
}

function Callouts({ model }: { model: YearsModel }) {
  const { peak } = model
  const peakHref = model.chips.find((chip) => chip.year === peak.year)?.href ?? null
  const peakSub = `${formatInt(peak.total)} ${plural(peak.total, 'contribution')}${peak.isInProgress ? ' so far, and counting.' : '.'}`
  const growth = model.growth ? growthCallout(model.growth) : null
  const growthIcon: IconName = growth?.tone === 'down' ? 'arrow-down' : growth?.tone === 'flat' ? 'check' : 'arrow-up-right'

  return (
    <ul className="wr-years__callouts" aria-label="Highlights from your years">
      <li className="wr-card wr-years__call wr-years__call--peak">
        <span className="wr-years__call-label">
          <Icon name="star" size={16} />
          Your biggest year
        </span>
        <span className="wr-years__call-value">{peak.year}</span>
        <p className="wr-years__call-sub">{peakSub}</p>
        {peak.isSelected ? (
          <span className="wr-chip wr-chip--accent wr-years__call-chip">
            <Icon name="sparkle" size={14} />
            The year you’re viewing
          </span>
        ) : (
          peakHref && (
            <a className="wr-years__call-link" href={peakHref}>
              See {peak.year}
              <Icon name="arrow-right" size={14} />
            </a>
          )
        )}
      </li>
      <CalloutCard icon="calendar" callout={ageCallout(model)} />
      {growth && <CalloutCard icon={growthIcon} callout={growth} />}
      {model.streak && <CalloutCard icon="flame" callout={streakCallout(model.streak)} />}
    </ul>
  )
}
