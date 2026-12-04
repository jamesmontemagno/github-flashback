import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import type { WrappedStats } from '../../stats/types.ts'
import { Icon } from '../components/icons.tsx'
import { Section } from './common.tsx'
import { useExactCalendarOffer } from './exactCalendarContext.ts'
import './exactCalendar.css'

/** True when the calendar is the official-API estimate rather than an exact one. */
export const isEstimatedCalendar = (stats: WrappedStats) => stats.calendar.source === 'search-fallback'

interface PromptProps {
  stats: WrappedStats
  /** Why this matters in the surrounding card's own words. */
  children?: ReactNode
  /** Show the offer even when the calendar is already exact (e.g. to add yearly totals to a token run). */
  forYears?: boolean
  className?: string
}

/**
 * "Use the exact calendar": an inline, plain-language disclosure that must be confirmed before anything is sent to
 * the community service. It renders nothing in the demo, and nothing once the calendar is already exact.
 */
export function ExactCalendarPrompt({ stats, children, forYears = false, className = '' }: PromptProps) {
  const offer = useExactCalendarOffer()
  const [open, setOpen] = useState(false)
  const uid = useId()
  const panelId = `${uid}-panel`
  const titleId = `${uid}-title`
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)
  const wasOpen = useRef(false)

  useEffect(() => {
    if (open) panelRef.current?.focus()
    else if (wasOpen.current) triggerRef.current?.focus()
    wasOpen.current = open
  }, [open])

  if (!offer) return null
  const estimated = isEstimatedCalendar(stats)
  if (!forYears && !estimated) return null

  if (offer.requested) {
    return estimated ? (
      <p className={`wr-exact__done ${className}`}>
        The exact calendar was not available this time, so these numbers stay estimated.
      </p>
    ) : null
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      setOpen(false)
    }
  }

  return (
    <div className={`wr-exact ${className}`}>
      {children && <p className="wr-exact__lead">{children}</p>}
      <button
        ref={triggerRef}
        type="button"
        className="wr-button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="calendar" size={16} />
        Use the exact calendar
      </button>
      {open && (
        <div
          id={panelId}
          ref={panelRef}
          tabIndex={-1}
          role="group"
          aria-labelledby={titleId}
          className="wr-exact__disclosure"
          onKeyDown={onKeyDown}
        >
          <p id={titleId}>
            <strong>Before you do this</strong>
          </p>
          <p>
            This sends the username to github-contributions-api.jogruber.de, a community service that is not run by GitHub.
          </p>
          <p className="wr-exact__small">
            It answers with the daily counts from your public contribution graph and your yearly totals. Wrapped only asks
            if you say yes, and it forgets your answer when you close this tab.
          </p>
          <div className="wr-exact__actions">
            <button type="button" className="wr-button wr-button--primary" onClick={offer.request}>
              Send the username and continue
            </button>
            <button type="button" className="wr-button" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

/** One quiet line under calendar-derived numbers (streaks, busiest day) while they are estimates. */
export function EstimateNote({ stats }: { stats: WrappedStats }) {
  if (!isEstimatedCalendar(stats)) return null
  return (
    <p className="wr-estimate-note wr-exact--inline">
      ≈ Busiest day, streaks and active days are estimated from public GitHub search results, so quiet days may be
      understated.
    </p>
  )
}

/** Whether the account is old enough that earlier years could exist. */
export const canInviteYears = (stats: WrappedStats) => {
  const joined = new Date(stats.profile.createdAt).getUTCFullYear()
  return Number.isFinite(joined) && joined < stats.year
}

/** Stands in for "Your years on GitHub" when there are no yearly totals: offers the exact calendar instead of guessing. */
export function YearsInvite({ stats }: { stats: WrappedStats }) {
  const offer = useExactCalendarOffer()
  if (!offer || !canInviteYears(stats)) return null
  return (
    <Section
      id="years"
      eyebrow="Your years on GitHub"
      title="Your years, side by side."
      lead="Yearly totals need GitHub's contribution graph for every past year. Wrapped does not guess them, so this chapter waits for the exact calendar."
    >
      <div className="wr-card wr-exact-card">
        {offer.requested ? (
          <p>The exact calendar did not return yearly totals this time, so this chapter stays empty instead of showing a guess.</p>
        ) : (
          <ExactCalendarPrompt stats={stats} forYears>
            Want to see how each year compares? The exact calendar adds your totals for every year since you joined.
          </ExactCalendarPrompt>
        )}
      </div>
    </Section>
  )
}
