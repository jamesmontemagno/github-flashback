import { useEffect, useRef, useState } from 'react'
import { brandConfig } from '../../brand/brand.config.ts'
import { AccountControl } from '../../auth/SignIn.tsx'
import type { Route } from '../router.ts'
import { Icon } from './icons.tsx'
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
