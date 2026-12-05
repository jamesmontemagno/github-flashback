import { brandConfig } from '../../brand/brand.config.ts'
import { AccountControl } from '../../auth/SignIn.tsx'
import type { Route } from '../router.ts'
import { Invertocat, Lockup } from './Logo.tsx'
import '../styles/layout.css'

export function SiteHeader({ route }: { route: Route }) {
  return (
    <header className="wr-header">
      <div className="wr-container wr-header__inner">
        <a className="wr-brand" href="#/" aria-label={`${brandConfig.productName} home`}>
          <Lockup height={28} />
          <span className="wr-brand__sep" aria-hidden="true" />
          <span className="wr-brand__name">Wrapped</span>
        </a>
        <nav className="wr-nav" aria-label="Primary">
          <a className="wr-nav__optional" href="#/compare" aria-current={route.name === 'compare' ? 'page' : undefined}>
            Compare
          </a>
          <a className="wr-nav__optional" href="#/repo" aria-current={route.name === 'repo' ? 'page' : undefined}>
            Repo
          </a>
          <a className="wr-nav__optional" href="#/copilot" aria-current={route.name === 'copilot' ? 'page' : undefined}>
            AI Usage
          </a>
          <a href="#/demo" aria-current={route.name === 'demo' ? 'page' : undefined}>
            Demo
          </a>
          <a className="wr-nav__compact" href="#/about" aria-current={route.name === 'about' ? 'page' : undefined}>
            About
          </a>
        </nav>
        <AccountControl />
      </div>
    </header>
  )
}

export function SiteFooter() {
  return (
    <footer className="wr-footer">
      <div className="wr-container wr-footer__inner">
        <div className="wr-footer__brand">
          <Invertocat size={32} />
          <p className="wr-footer__tag">
            {brandConfig.productName}. Your year in code, made in your browser.
          </p>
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
