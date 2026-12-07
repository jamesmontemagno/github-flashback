import { useEffect, useRef, useState } from 'react'
import { brandConfig } from '../../brand/brand.config.ts'
import { AccountControl } from '../../auth/SignIn.tsx'
import type { ActivityKind } from '../../stats/activityApi.ts'
import { useActivityCounts } from '../../stats/useActivityCounts.ts'
import { formatNumber } from '../../stats/format.ts'
import type { Route } from '../router.ts'
import { Icon } from './icons.tsx'
import type { IconName } from './icons.tsx'
import { Invertocat, Lockup } from './Logo.tsx'
import '../styles/layout.css'

export function SiteHeader({ route }: { route: Route }) {
  const [open, setOpen] = useState(false)
  const menu = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const compact = window.matchMedia('(max-width: 800px)')
    const close = () => setOpen(false)
    const dismissOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !menu.current?.contains(event.target)) setOpen(false)
    }
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        toggle.current?.focus()
      }
    }
    document.addEventListener('pointerdown', dismissOutside)
    document.addEventListener('keydown', dismissOnEscape)
    window.addEventListener('hashchange', close)
    compact.addEventListener('change', close)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside)
      document.removeEventListener('keydown', dismissOnEscape)
      window.removeEventListener('hashchange', close)
      compact.removeEventListener('change', close)
    }
  }, [open])

  return (
    <header className="wr-header">
      <div className="wr-container wr-header__inner">
        <a className="wr-brand" href="#/" aria-label={`${brandConfig.productName} home`}>
          <Lockup height={28} />
          <span className="wr-brand__sep" aria-hidden="true" />
          <span className="wr-brand__name">Wrapped</span>
        </a>
        <div
          ref={menu}
          onBlur={(event) => {
            if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false)
          }}
        >
          <button
            type="button"
            className="wr-button wr-header__toggle"
            aria-label="Navigation menu"
            aria-expanded={open}
            aria-controls="site-navigation"
            ref={toggle}
            onClick={() => setOpen(!open)}
          >
            <Icon name={open ? 'x' : 'menu'} />
          </button>
          <div
            id="site-navigation"
            className="wr-header__panel"
            onClick={(event) => {
              if (open && event.target instanceof Element && event.target.closest('a, button')) {
                setOpen(false)
                toggle.current?.focus()
              }
            }}
          >
            <nav className="wr-nav" aria-label="Primary">
              <a href="#/compare" aria-current={route.name === 'compare' ? 'page' : undefined}>Compare</a>
              <a href="#/repo" aria-current={route.name === 'repo' ? 'page' : undefined}>Repo</a>
              <a href="#/copilot" aria-current={route.name === 'copilot' ? 'page' : undefined}>AI Usage</a>
              <a href="#/demo" aria-current={route.name === 'demo' ? 'page' : undefined}>Demo</a>
              <a href="#/about" aria-current={route.name === 'about' ? 'page' : undefined}>About</a>
            </nav>
            <AccountControl />
          </div>
        </div>
      </div>
    </header>
  )
}

function activityForRoute(route: Route): ActivityKind[] {
  if (route.name === 'landing' || route.name === 'results') return ['wrapped']
  if (route.name === 'shared') return ['wrapped', 'shared']
  if (route.name === 'compare' && !route.demo) return ['compare']
  if (route.name === 'repo' && !route.demo) return ['repo']
  return []
}

export function PageActivity({ route }: { route: Route }) {
  const kinds = activityForRoute(route)
  return kinds.length > 0 ? <ActivityBadges kinds={kinds} /> : null
}

function ActivityBadges({ kinds }: { kinds: ActivityKind[] }) {
  const counts = useActivityCounts()
  if (!counts) return null
  return (
    <div className="wr-container wr-activity">
      {kinds.map((kind) => (
        <ActivityBadge key={kind} kind={kind} count={counts[kind]} />
      ))}
    </div>
  )
}

function ActivityBadge({ kind, count }: { kind: ActivityKind; count: number }) {
  const badges: Record<ActivityKind, { icon: IconName; label: string; detail: string }> = {
    wrapped: {
      icon: 'sparkle',
      label: count === 1 ? 'coding story wrapped' : 'coding stories wrapped',
      detail: 'Fresh Wrappeds made by the community',
    },
    compare: {
      icon: 'users',
      label: count === 1 ? 'friendly matchup made' : 'friendly matchups made',
      detail: 'Fresh comparisons completed by the community',
    },
    repo: {
      icon: 'repo',
      label: count === 1 ? 'repo story celebrated' : 'repo stories celebrated',
      detail: 'Fresh repository Wrappeds made by the community',
    },
    shared: {
      icon: 'heart',
      label: count === 1 ? 'story shared with the world' : 'stories shared with the world',
      detail: 'Public Wrapped profiles published by the community',
    },
  }
  const { icon, label, detail } = badges[kind]
  return (
    <p className={`wr-activity__badge wr-activity__badge--${kind}`} title={detail}>
      <span className="wr-activity__icon"><Icon name={icon} size={16} /></span>
      <span><span className="wr-activity__number">{formatNumber(count)}</span> {label}</span>
    </p>
  )
}

export function SiteFooter() {
  return (
    <footer className="wr-footer">
      <div className="wr-container wr-footer__inner">
        <div className="wr-footer__brand">
          <Invertocat size={32} />
          <p className="wr-footer__tag">{brandConfig.productName}. Your year in code, made in your browser.</p>
        </div>
        <nav className="wr-footer__links" aria-label="Footer">
          <a href="#/compare">Compare</a>
          <a href="#/repo">Repo</a>
          <a href="#/copilot">AI Usage</a>
          <a href="#/demo">Demo</a>
          <a href="#/about/methodology">Methodology</a>
          <a href="#/about/privacy">Privacy</a>
        </nav>
        <p className="wr-footer__legal">
          {brandConfig.showUnofficialDisclaimer ? brandConfig.disclaimer : brandConfig.trademarkNotice}
        </p>
      </div>
    </footer>
  )
}
