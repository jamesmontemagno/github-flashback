import { lazy, Suspense, type MouseEvent, type ReactNode } from 'react'
import { Breadcrumbs, MinimalFooter, SubdomainNavBar } from '@primer/react-brand/esm'
import { brandConfig } from '../../brand/brand.config.ts'
import { AccountControl } from '../../auth/SignIn.tsx'
import { OpenSaved } from '../../offline/OpenSaved.tsx'
import { routeHref, type Route } from '../router.ts'
import '../styles/layout.css'

const DataDetails = lazy(() => import('./DataDetails.tsx'))
export function SiteHeader() {
  // The hash router would treat Primer's #main skip href as a route, so focus <main> directly instead.
  const keepSkipLinkOffRouter = (event: MouseEvent<HTMLDivElement>) => {
    if (!(event.target instanceof Element) || !event.target.closest('a[class*="SubdomainNavBar-skip-to-content"]')) return
    event.preventDefault()
    const main = document.getElementById('main')
    main?.focus()
    main?.scrollIntoView()
  }

  return (
    <div className="wr-header" onClickCapture={keepSkipLinkOffRouter}>
      <SubdomainNavBar
        title="GitHub Unwrapped"
        titleHref="#/"
        fixed={false}
        skipToContentTargetId="main"
      />
      <div className="wr-header__account"><AccountControl /></div>
    </div>
  )
}

export function ExperienceBreadcrumbs({ route }: { route: Route }) {
  const label = route.name === 'results' || route.name === 'shared'
    ? `@${route.username} · ${route.year}`
    : route.name === 'compare'
      ? route.a && route.b ? `@${route.a} and @${route.b} · ${route.year}` : 'Compare'
      : route.name === 'repo'
        ? route.owner && route.repo ? `${route.owner}/${route.repo} · ${route.year}` : route.demo ? 'Repository demo' : 'Repo'
        : route.name === 'demo' ? 'Sample Unwrapped'
          : route.name === 'saved' ? 'Saved Unwrapped'
            : route.name === 'copilot' ? 'AI usage' : null
  if (!label) return null
  return (
    <div className="wr-container wr-breadcrumbs">
      <Breadcrumbs aria-label="Breadcrumbs">
        <Breadcrumbs.Item href="#/">GitHub Unwrapped</Breadcrumbs.Item>
        <Breadcrumbs.Item href={routeHref(route)} selected>{label}</Breadcrumbs.Item>
      </Breadcrumbs>
    </div>
  )
}

export function SiteFooter({ onSavedOpened, reportFaqItem }: { onSavedOpened?: () => void; reportFaqItem?: ReactNode }) {
  return (
    <div className="wr-footer">
      <div className="wr-container wr-data-details">
        <Suspense fallback={<p role="status">Loading frequently asked questions…</p>}>
          <DataDetails reportFaqItem={reportFaqItem} />
        </Suspense>
        {onSavedOpened && (
          <div className="wr-data-details__saved">
            <OpenSaved acceptDrop={false} variant="subtle" onOpened={onSavedOpened} />
          </div>
        )}
      </div>
      <MinimalFooter
        socialLinks={false}
        copyrightStatement={brandConfig.showUnofficialDisclaimer ? brandConfig.disclaimer : brandConfig.trademarkNotice}
      />
    </div>
  )
}
