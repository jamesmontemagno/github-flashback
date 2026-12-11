import { lazy, Suspense, useLayoutEffect, useRef, type MouseEvent, type ReactNode } from 'react'
import { Breadcrumbs } from '@primer/react-brand/esm'
import { brandConfig } from '../../brand/brand.config.ts'
import { AccountControl } from '../../auth/SignIn.tsx'
import { routeHref, type Route } from '../router.ts'
import { FlashbackMark, Invertocat } from './Logo.tsx'
import { Icon } from './icons.tsx'
import '../styles/layout.css'

const DataDetails = lazy(() => import('./DataDetails.tsx'))

export function SiteHeader() {
  const header = useRef<HTMLElement>(null)
  // The header's height changes with viewport width; sticky bars below it use --header-h to sit flush.
  useLayoutEffect(() => {
    const el = header.current
    if (!el) return
    const root = document.documentElement
    const sync = () => root.style.setProperty('--header-h', `${el.getBoundingClientRect().height}px`)
    sync()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(sync)
    observer.observe(el)
    return () => {
      observer.disconnect()
      root.style.removeProperty('--header-h')
    }
  }, [])
  // The hash router would treat a #main skip href as a route, so focus <main> directly instead.
  const skipToContent = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault()
    const main = document.getElementById('main')
    main?.focus()
    main?.scrollIntoView()
  }

  return (
    <header ref={header} className="wr-header">
      <a className="wr-skip" href="#main" onClick={skipToContent}>Skip to content</a>
      <div className="wr-container wr-header__bar">
        <a className="wr-brand" href="#/" aria-label={`${brandConfig.productName}, home`}>
          <FlashbackMark className="wr-brand__mark" height={24} />
          <span className="wr-brand__name">
            <span className="wr-brand__gh">GitHub</span> {brandConfig.shortName}
          </span>
        </a>
        <span className="wr-unofficial" title={brandConfig.unofficialNotice}>Unofficial</span>
        <a className="wr-header__source" href={brandConfig.repoUrl} target="_blank" rel="noopener noreferrer">
          View on GitHub <Icon name="arrow-up-right" size={16} />
        </a>
        <div className="wr-header__account"><AccountControl /></div>
        <span className="wr-header__promise">No Ads. No Tracking. <strong>Just Stats</strong></span>
      </div>
    </header>
  )
}

export function ExperienceBreadcrumbs({ route }: { route: Route }) {
  const label = route.name === 'results' || route.name === 'shared'
    ? `@${route.username} · ${route.year}`
    : route.name === 'compare'
      ? route.a && route.b ? `@${route.a} and @${route.b} · ${route.year}` : 'Compare'
      : route.name === 'repo'
        ? route.owner && route.repo ? `${route.owner}/${route.repo} · ${route.year}` : route.demo ? 'Repository demo' : 'Repo'
        : route.name === 'demo' ? 'Sample Flashback'
          : route.name === 'copilot' ? 'AI usage'
            : route.name === 'copilotReport' ? `AI usage · ${route.year}${route.demo ? ' · Example' : ''}` : null
  if (!label) return null
  return (
    <div className="wr-container wr-breadcrumbs">
      <Breadcrumbs aria-label="Breadcrumbs">
        <Breadcrumbs.Item href="#/">{brandConfig.productName}</Breadcrumbs.Item>
        <Breadcrumbs.Item href={routeHref(route)} selected>{label}</Breadcrumbs.Item>
      </Breadcrumbs>
    </div>
  )
}

export function SiteFooter({ reportFaqItem }: { reportFaqItem?: ReactNode }) {
  const { author, company, copyrightYear, builtWith, repoUrl } = brandConfig
  return (
    <div className="wr-footer">
      <div className="wr-container wr-data-details">
        <Suspense fallback={<p role="status">Loading frequently asked questions…</p>}>
          <DataDetails reportFaqItem={reportFaqItem} />
        </Suspense>
      </div>
      <footer className="wr-footer__bar" aria-label="About this site">
        <div className="wr-container wr-footer__inner">
          <div className="wr-footer__credit">
            <FlashbackMark className="wr-footer__mark" height={22} />
            <p className="wr-footer__made">
              Made by <a href={author.url} target="_blank" rel="noopener noreferrer">{author.name}</a>
            </p>
          </div>
          <p className="wr-footer__legal">
            © {copyrightYear} {company}. Built with <a href={builtWith.url} target="_blank" rel="noopener noreferrer">{builtWith.name}</a>.
          </p>
          <a className="wr-footer__repo" href={repoUrl} target="_blank" rel="noopener noreferrer">
            <Invertocat size={16} />
            View on GitHub
          </a>
          <p className="wr-footer__notice">{brandConfig.unofficialNotice} {brandConfig.trademarkNotice}</p>
        </div>
      </footer>
    </div>
  )
}
