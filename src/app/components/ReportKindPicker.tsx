import { useEffect, useId, useRef, useState } from 'react'
import { Button } from '@primer/react-brand/esm'
import { Icon } from './icons.tsx'
import { useReducedMotion } from '../hooks.ts'
import { onRadioGroupKeyDown, radioTabIndex } from '../radioGroup.ts'
import { reportIds, reportKinds, type ReportKind } from '../reportKinds.ts'
import { formatList } from '../../stats/format.ts'
import '../styles/kinds.css'

const levels = [1, 2, 4, 3, 1, 2, 1, 3, 4, 2, 3, 5, 3, 2, 4, 1, 3, 2, 4, 5, 4, 2, 3]
const wave = [4, 9, 5, 11, 14, 7, 18, 23, 13, 17, 8, 4, 8, 12, 6, 10, 20, 15, 23, 12, 7, 13, 10, 5, 8, 3, 7, 13, 19, 9, 14, 6, 3]

/** Cover art only: the meter on a finished report uses the visitor's real monthly counts. */
function CoverArt({ kind }: { kind: ReportKind }) {
  const spectrum = useId()
  if (kind === 'repo') {
    // Stretch only the connector. Percentage positions keep the nodes on the branch without scaling their radii.
    return (
      <svg className="fb-kind__art" aria-hidden="true" strokeWidth="2" stroke="currentColor" fill="var(--fb-panel)">
        <line x1="1%" x2="99%" y1="75%" y2="75%" />
        <svg viewBox="0 0 100 4" preserveAspectRatio="none">
          <path d="M16 3C22 3 22 1 29 1H62C69 1 68 3 74 3" fill="none" stroke="var(--kind-to)" vectorEffect="non-scaling-stroke" />
        </svg>
        {[5, 16, 44, 74, 94].map((x) => <circle key={x} cx={`${x}%`} cy="75%" r="3.25" />)}
        {[31, 59].map((x) => <circle key={x} cx={`${x}%`} cy="25%" r="3.25" stroke="var(--kind-to)" />)}
      </svg>
    )
  }
  return (
    <svg className="fb-kind__art" viewBox="0 0 234 48" fill="none" aria-hidden="true" preserveAspectRatio="none">
      {kind === 'profile' && (
        <g stroke={`url(#${spectrum})`} strokeWidth="7.5" strokeDasharray="7 3">
          <defs>
            <linearGradient id={spectrum} gradientUnits="userSpaceOnUse" x2="234">
              <stop stopColor="var(--fb-cyan)" />
              <stop offset=".28" stopColor="var(--fb-lilac)" />
              <stop offset=".55" stopColor="var(--fb-pink)" />
              <stop offset=".77" stopColor="var(--fb-orange)" />
              <stop offset="1" stopColor="var(--fb-gold)" />
            </linearGradient>
          </defs>
          {levels.map((level, i) => (
            <path key={i} d={`M${7 + i * 10} 47v-${10 * level}`} opacity={0.55 + level * 0.09} />
          ))}
        </g>
      )}
      {kind === 'compare' && (
        <g strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 10L28 18L55 13L82 26L109 36L136 29L164 32L195 14L232 24" stroke="var(--kind-to)" />
          <path d="M2 40L30 30L52 37L83 21L112 26L143 9L180 17L208 5L232 9" stroke="currentColor" />
          <circle cx="143" cy="9" r="4" fill="currentColor" /><circle cx="164" cy="32" r="4" fill="var(--kind-to)" />
        </g>
      )}
      {kind === 'ai' && wave.map((amplitude, i) => (
        <rect key={i} x={3 + 7 * i} y={24 - amplitude} width="4" height={2 * amplitude} rx="2"
          fill={amplitude > 11 ? 'var(--kind-to)' : 'currentColor'} opacity={0.55 + amplitude * 0.02} />
      ))}
    </svg>
  )
}

/**
 * The four things you can flash back on, as selectable blocks that list the stats each report tracks. A single tab
 * stop; arrows move and select (wrapping), like a native radio group.
 */
export function ReportKindPicker({ value, onChange, labelledBy }: { value: ReportKind; onChange: (kind: ReportKind) => void; labelledBy: string }) {
  const uid = useId()
  const ref = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion()
  const [paused, setPaused] = useState(false)
  const [inView, setInView] = useState(() => typeof IntersectionObserver === 'undefined')
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || document.visibilityState !== 'hidden')

  useEffect(() => {
    const node = ref.current
    if (!node || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting))
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const update = () => setVisible(document.visibilityState !== 'hidden')
    document.addEventListener('visibilitychange', update)
    return () => document.removeEventListener('visibilitychange', update)
  }, [])

  return (
    <div ref={ref} className="fb-kind-picker" data-motion-paused={paused || !inView || !visible}>
      <div className="fb-kinds" role="radiogroup" aria-labelledby={labelledBy} onKeyDown={onRadioGroupKeyDown}>
        {reportIds.map((id) => {
          const kind = reportKinds[id]
          const checked = id === value
          const titleId = `${uid}-${id}-title`
          const statsId = `${uid}-${id}-stats`
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-labelledby={titleId}
              aria-describedby={statsId}
              tabIndex={radioTabIndex(checked)}
              className={`fb-kind fb-kind-scope--${id}`}
              data-kind={id}
              onClick={() => onChange(id)}
            >
              <span className="fb-kind__head">
                <span id={titleId} className="fb-kind__title">{kind.label}</span>
                <span className="fb-kind__check" aria-hidden="true"><Icon name="check" size={14} /></span>
              </span>
              <CoverArt kind={id} />
              <span id={statsId} className="fb-kind__stats">{formatList(kind.stats)}</span>
            </button>
          )
        })}
      </div>
      {!reduced && (
        <Button type="button" variant="secondary" size="small" className="fb-kind-picker__toggle"
          leadingVisual={<Icon name={paused ? 'play' : 'pause'} size={14} />} onClick={() => setPaused((current) => !current)}>
          {paused ? 'Play' : 'Pause'} animations
        </Button>
      )}
    </div>
  )
}
