import { useEffect, useRef, useState } from 'react'
import { Button, Label } from '@primer/react-brand/esm'
import type { Navigate } from '../router.ts'
import { demoVariants } from '../router.ts'
import type { SampleVariant } from '../../stats/sample.ts'
import type { WrappedStats } from '../../stats/types.ts'
import { contributionsHeadline } from '../../stats/copy.ts'
import { formatDate } from '../fmt.ts'
import { Freshness } from '../components/Freshness.tsx'
import { Icon } from '../components/icons.tsx'
import { ExternalLink, Face } from './common.tsx'

export const sectionLinks = [
  { id: 'numbers', label: 'The numbers', group: 'lead' },
  { id: 'video', label: 'Video', group: 'make' },
  { id: 'cards', label: 'Cards', group: 'make' },
  { id: 'share', label: 'Share', group: 'make' },
  { id: 'badge', label: 'Badge', group: 'make' },
  { id: 'years', label: 'Years', group: 'story' },
  { id: 'calendar', label: 'Calendar', group: 'story' },
  { id: 'rhythm', label: 'Rhythm', group: 'story' },
  { id: 'work', label: 'Work', group: 'story' },
  { id: 'voice', label: 'Voice', group: 'story' },
  { id: 'boost', label: 'Boost', group: 'story' },
  { id: 'copilot', label: 'Copilot', group: 'story' },
  { id: 'copilot-cli', label: 'AI Usage', group: 'story' },
  { id: 'you', label: 'You are…', group: 'story' },
] as const

/** Scrolls to a chapter and moves focus there. Plain `#anchor` links would fight the hash router. */
export function jumpTo(id: string) {
  const el = document.getElementById(`section-${id}`)
  if (!el) return
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
  el.focus({ preventScroll: true })
}

interface HeaderProps {
  stats: WrappedStats
  /** `saved` is a copy opened from a file: no live data. */
  mode: 'live' | 'demo' | 'saved'
  navigate: Navigate
  variant?: SampleVariant
  /** Live mode: fetch the stats again from GitHub, skipping the copy saved in this browser. */
  onRefresh?: () => void
  /** Opens the full-screen video again. */
  onWatch?: () => void
}

const variantLabels: Record<SampleVariant, string> = {
  heavy: 'Power user',
  light: 'Light year',
  'no-copilot': 'No Copilot',
  boost: 'With Boost',
}

export function DashboardHeader({ stats, mode, navigate, variant, onRefresh, onWatch }: HeaderProps) {
  const { profile } = stats
  const display = profile.name?.trim() || profile.login

  return (
    <header className="wr-dash-head wr-container">
      <div className="wr-dash-head__top">
        <span className="wr-eyebrow">
          {mode === 'demo' ? 'Demo · sample data' : mode === 'saved' ? `Saved ${stats.year} Wrapped` : `Your ${stats.year} Wrapped`}
        </span>
        {stats.isPartialYear && (
          <Label color="green" size="small" leadingVisual={<Icon name="calendar" size={14} />}>
            Through {formatDate(stats.through, 'short')}
          </Label>
        )}
        {mode === 'live' && stats.fetchedAt && (
          <Freshness fetchedAt={stats.fetchedAt} onRefresh={onRefresh} refreshName="Refresh these stats from GitHub" />
        )}
        {/* The year is fixed once a Wrapped is made; starting over is how people change it. */}
        {onWatch && (
          <Button variant="primary" size="small" className="wr-dash-head__watch" leadingVisual={<Icon name="play" size={16} />} onClick={onWatch}>
            Watch my video
          </Button>
        )}
        <Button
          size="small"
          className="wr-dash-head__restart"
          leadingVisual={<Icon name={mode === 'demo' ? 'search' : 'refresh'} size={16} />}
          onClick={() => navigate({ name: 'landing' })}
        >
          {mode === 'demo' ? 'Use my username' : 'Start over'}
        </Button>
      </div>

      <div className="wr-dash-head__who">
        <div className="wr-dash-avatar">
          <Face src={profile.avatarUrl} label={display} size={112} />
        </div>
        <div className="wr-dash-head__names">
          <h1 className="wr-h1 wr-dash-title">
            {display},{' '}
            <span className="wr-dash-title__year">{stats.year} Wrapped</span>
          </h1>
          <p className="wr-dash-handle">
            <ExternalLink href={profile.htmlUrl}>@{profile.login}</ExternalLink>
            {profile.bio && <span className="wr-dash-bio"> · {profile.bio}</span>}
          </p>
          <div className="wr-dash-summary">
            <p className="wr-lead wr-dash-headline">{contributionsHeadline(stats)}</p>
            {stats.isPartialYear && (
              <p className="wr-dash-partial">
                {stats.year} {mode === 'saved' ? 'was still in progress when this copy was saved' : 'is still in progress'}, so everything
                below covers January 1 through {formatDate(stats.through, 'long')}.
              </p>
            )}
          </div>
          {mode === 'demo' && (
            <div className="wr-dash-variants" role="group" aria-label="Demo data variant">
              {demoVariants.map((v) => (
                <Button
                  key={v}
                  size="small"
                  variant={variant === v ? 'primary' : 'subtle'}
                  aria-pressed={variant === v}
                  onClick={() => navigate({ name: 'demo', variant: v }, { replace: true })}
                >
                  {variantLabels[v]}
                </Button>
              ))}
            </div>
          )}
        </div>
      </div>
    </header>
  )
}

/** Sticky chapter navigation. Highlights the chapter currently in view; `hidden` lists chapters that are not rendered. */
export function SectionNav({ hidden = [] }: { hidden?: readonly string[] }) {
  const links = sectionLinks.filter((s) => !hidden.includes(s.id))
  const hiddenKey = hidden.join(',')
  const [active, setActive] = useState<string>('')
  const scrollerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const scroller = scrollerRef.current
    const current = scroller?.querySelector<HTMLElement>('[aria-current="location"]')
    if (!scroller || !current) return
    const left =
      scroller.scrollLeft +
      current.getBoundingClientRect().left -
      scroller.getBoundingClientRect().left -
      (scroller.clientWidth - current.offsetWidth) / 2
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    scroller.scrollTo({ left: Math.max(0, left), behavior: reduced ? 'auto' : 'smooth' })
  }, [active])
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return
    const visible = new Set<string>()
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = entry.target.id.replace('section-', '')
          if (entry.isIntersecting) visible.add(id)
          else visible.delete(id)
        }
        setActive(links.map((s) => s.id as string).find((id) => visible.has(id)) ?? '')
      },
      { rootMargin: '-35% 0px -55% 0px' },
    )
    for (const s of links) {
      const el = document.getElementById(`section-${s.id}`)
      if (el) observer.observe(el)
    }
    return () => observer.disconnect()
    // `links` is derived from `hiddenKey`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hiddenKey])

  return (
    <nav className="wr-secnav" aria-label="Sections">
      <div className="wr-container wr-secnav__inner" ref={scrollerRef}>
        <ul>
          <li className="wr-secnav__label" aria-hidden="true">Jump to</li>
          {links.map((s, i) => (
            <li key={s.id}>
              {i > 0 && links[i - 1]?.group !== s.group && <span className="wr-secnav__sep" aria-hidden="true" />}
              <button
                type="button"
                className={s.group === 'make' ? 'is-make' : s.group === 'lead' ? 'is-lead' : undefined}
                aria-current={active === s.id ? 'location' : undefined}
                onClick={() => jumpTo(s.id)}
              >
                {s.label}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  )
}
