import { useState } from 'react'
import type { ReactNode } from 'react'
import { Heading } from '@primer/react-brand/esm'
import { statBadge } from '../provenance.ts'
import type { Stat } from '../../stats/types.ts'
import { Icon } from '../components/icons.tsx'
import { useInView } from '../hooks.ts'

interface SectionProps {
  id: string
  eyebrow?: string
  title: ReactNode
  visuallyHideTitle?: boolean
  lead?: ReactNode
  children: ReactNode
  className?: string
}

/** A dashboard chapter with a consistent heading and content grid. Its content and charts animate in when scrolled to. */
export function Section({ id, title, visuallyHideTitle, children, className = '' }: SectionProps) {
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
        <header className={visuallyHideTitle ? 'wr-sr-only' : 'wr-section__head'}>
          <Heading as="h2" size="4" weight="medium" id={`heading-${id}`} className="wr-h2">
            {title}
          </Heading>
        </header>
        {children}
      </div>
    </section>
  )
}

/** Provenance chip with a tooltip explaining how trustworthy the number is. */
export function ProvChip({ stat, subject }: { stat: Stat<unknown>; subject: string }) {
  const badge = statBadge(stat)
  return (
    <span className="wr-sr-only">{subject}: {badge.description}</span>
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
