import type { MouseEvent } from 'react'
import { MinimalFooter, SubdomainNavBar } from '@primer/react-brand/esm'
import { brandConfig } from '../../brand/brand.config.ts'
import { AccountControl } from '../../auth/SignIn.tsx'
import type { ActivityKind } from '../../stats/activityApi.ts'
import { useActivityCounts } from '../../stats/useActivityCounts.ts'
import { formatNumber } from '../../stats/format.ts'
import type { Route } from '../router.ts'
import { Icon } from './icons.tsx'
import type { IconName } from './icons.tsx'
import '../styles/layout.css'

const MAIN_ID = 'main'

const navLinks: { href: string; label: string; route: Route['name'] }[] = [
  { href: '#/compare', label: 'Compare', route: 'compare' },
  { href: '#/repo', label: 'Repo', route: 'repo' },
  { href: '#/copilot', label: 'AI Usage', route: 'copilot' },
  { href: '#/demo', label: 'Demo', route: 'demo' },
  { href: '#/about', label: 'About', route: 'about' },
]

/**
 * Primer's skip link changes the hash to `#main`, which the hash router would read as a route. Cancelling the click
 * in the capture phase makes Primer's own handler bail out, so the link only moves focus.
 */
function skipToMain(event: MouseEvent<HTMLDivElement>) {
  if (!(event.target instanceof Element) || !event.target.closest(`a[href="#${MAIN_ID}"]`)) return
  event.preventDefault()
  const main = document.getElementById(MAIN_ID)
  main?.focus()
  main?.scrollIntoView()
}

export function SiteHeader({ route }: { route: Route }) {
  return (
    <div className="wr-navbar" onClickCapture={skipToMain}>
      <SubdomainNavBar
        title="Wrapped"
        titleHref="#/"
        logoHref="#/"
        fixed={false}
        skipToContentTargetId={MAIN_ID}
        trailingComponent={<AccountControl />}
      >
        {navLinks.map((link) => (
          <SubdomainNavBar.Link key={link.href} href={link.href} aria-current={route.name === link.route ? 'page' : undefined}>
            {link.label}
          </SubdomainNavBar.Link>
        ))}
      </SubdomainNavBar>
    </div>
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
    <MinimalFooter className="wr-footer" logoHref="#/" socialLinks={false}>
      <MinimalFooter.Footnotes>
        {brandConfig.showUnofficialDisclaimer ? brandConfig.disclaimer : brandConfig.trademarkNotice}
      </MinimalFooter.Footnotes>
      <MinimalFooter.Link href="#/about/methodology">Methodology</MinimalFooter.Link>
      <MinimalFooter.Link href="#/about/privacy">Privacy</MinimalFooter.Link>
      <MinimalFooter.Link href="#/about/accessibility">Accessibility</MinimalFooter.Link>
      <MinimalFooter.Link href="#/about/legal">Legal</MinimalFooter.Link>
    </MinimalFooter>
  )
}
