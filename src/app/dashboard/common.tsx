import { useState } from 'react'
import type { ReactNode } from 'react'
import { Tooltip } from '@primer/react-brand/esm'
import { statBadge } from '../provenance.ts'
import type { Stat } from '../../stats/types.ts'
import { Icon } from '../components/icons.tsx'
import { useInView } from '../hooks.ts'

interface SectionProps {
  id: string
  eyebrow: string
  title: ReactNode
  lead?: ReactNode
  children: ReactNode
  className?: string
}

/** A dashboard chapter: eyebrow, heading and optional lead, revealed as it scrolls into view. */
export function Section({ id, eyebrow, title, lead, children, className = '' }: SectionProps) {
  const [ref, seen] = useInView<HTMLElement>({ threshold: 0.08 })
  return (
    <section
      ref={ref}
      id={`section-${id}`}
      tabIndex={-1}
      aria-labelledby={`heading-${id}`}
      className={`wr-section wr-dash-section ${seen ? 'is-seen' : ''} ${className}`}
    >
      <div className="wr-container">
        <header className="wr-section__head">
          <span className="wr-eyebrow">{eyebrow}</span>
          <h2 id={`heading-${id}`} className="wr-h2">
            {title}
          </h2>
          {lead && <p className="wr-lead">{lead}</p>}
        </header>
        {children}
      </div>
    </section>
  )
}

/** Provenance chip with a tooltip explaining how trustworthy the number is. */
export function ProvChip({ stat, subject }: { stat: Stat<unknown>; subject: string }) {
  const badge = statBadge(stat)
  const icon = badge.tone === 'exact' ? 'check' : badge.tone === 'muted' ? 'x' : 'info'
  return (
    <Tooltip text={badge.description} direction="n" type="description">
      <button type="button" className={`wr-prov wr-prov--${badge.tone}`} aria-label={`${subject}: ${badge.chip}`}>
        <Icon name={icon} size={12} />
        {badge.chip}
      </button>
    </Tooltip>
  )
}

/** Remote avatar that disappears gracefully (keeps layout) when the image is blocked or offline. */
export function Face({ src, label, size = 40 }: { src: string; label: string; size?: number }) {
  const [broken, setBroken] = useState(false)
  const initial = label.replace(/^@/, '').slice(0, 1).toUpperCase()
  return broken || !src ? (
    <span className="wr-face wr-face--fallback" style={{ width: size, height: size }} aria-hidden="true">
      {initial}
    </span>
  ) : (
    <img
      className="wr-face"
      src={src}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
    />
  )
}

export function ExternalLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a className={className} href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <span className="wr-sr-only"> (opens in a new tab)</span>
    </a>
  )
}

/** Kind empty state used wherever a section has nothing to say yet. */
export function Quiet({ children }: { children: ReactNode }) {
  return (
    <p className="wr-quiet">
      <Icon name="sparkle" size={18} />
      <span>{children}</span>
    </p>
  )
}
