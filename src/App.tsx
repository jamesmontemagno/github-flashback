import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ErrorBoundary } from './app/components/ErrorBoundary.tsx'
import { ExperienceBreadcrumbs, SiteFooter, SiteHeader } from './app/components/SiteChrome.tsx'
import { ReportFaqItemContext } from './app/components/reportFaq.ts'
import { routeKey, useHashRoute, type Navigate } from './app/router.ts'
import { Landing } from './app/screens/Landing.tsx'
import { PageFallback, CrashScreen } from './app/screens/Fallbacks.tsx'
import { EasterEggs } from './easter/EasterEggs.tsx'
import { isSignInEnabled } from './auth/config.ts'
import { SignInGate } from './auth/SignIn.tsx'
import { useHasBoostToken } from './boost/tokenStore.ts'
import { getOpenedProfile } from './profileFile/openedStore.ts'

const CompareScreen = lazy(() => import('./compare/CompareScreen.tsx'))
const CopilotReportScreen = lazy(() => import('./copilotCli/CopilotReportScreen.tsx'))
const DemoScreen = lazy(() => import('./app/screens/DemoScreen.tsx'))
const RepoScreen = lazy(() => import('./repo/RepoScreen.tsx'))
const ResultsScreen = lazy(() => import('./app/screens/ResultsScreen.tsx'))
const PublicShareScreen = lazy(() => import('./share/PublicShareScreen.tsx'))

function App() {
  const { route, navigate } = useHashRoute()
  const holding = useHasBoostToken()
  // With sign-in configured, live lookups need GitHub access; the demo and About stay open to everyone.
  const needsSignIn = isSignInEnabled() && !holding
  const isCompareLookup = route.name === 'compare' && !route.a && !route.b && !route.demo
  const isRepoLookup = route.name === 'repo' && !route.owner && !route.repo && !route.demo
  const mainRef = useRef<HTMLElement>(null)
  const key = routeKey(route)
  const previousRouteKey = useRef(key)
  const [reportFaq, setReportFaq] = useState<{ key: string; item: ReactNode } | null>(null)
  const setReportFaqItem = useCallback((item: ReactNode) => {
    setReportFaq(item ? { key, item } : null)
  }, [key])
  const [reportLaunch, setReportLaunch] = useState<string | null>(null)
  const clearReportLaunch = useCallback(() => setReportLaunch(null), [])
  const openReport: Navigate = (target, options) => {
    const isReport = target.name === 'results' || target.name === 'copilotReport' || (target.name === 'repo' && (target.owner || target.demo))
    setReportLaunch(isReport && !options?.replace ? routeKey(target) : null)
    navigate(target, options)
  }

  // New page: back to the top and hand focus to <main> so screen readers announce the change.
  useEffect(() => {
    if (previousRouteKey.current === key) return
    previousRouteKey.current = key
    setReportLaunch((launch) => launch === key ? launch : null)
    window.scrollTo({ top: 0, behavior: 'instant' })
    mainRef.current?.focus({ preventScroll: true })
  }, [key])

  const revealDataDetails = useRef(false)
  useEffect(() => {
    if (route.name === 'about') {
      revealDataDetails.current = true
      navigate({ name: 'landing' }, { replace: true })
      return
    }
    if (route.name !== 'landing' || !revealDataDetails.current) return
    const reveal = () => {
      const details = document.getElementById('wrapped-data-details')
      if (!(details instanceof HTMLDetailsElement)) return
      revealDataDetails.current = false
      details.open = true
      details.querySelector('summary')?.focus()
      details.scrollIntoView({ block: 'start' })
      observer.disconnect()
    }
    const observer = new MutationObserver(reveal)
    observer.observe(document.body, { childList: true, subtree: true })
    reveal()
    return () => observer.disconnect()
  }, [route, navigate])

  return (
    <>
      <SiteHeader />
      <main id="main" className="wr-main" tabIndex={-1} ref={mainRef}>
        <ExperienceBreadcrumbs route={route} />
        <ErrorBoundary resetKey={key} fallback={(reset, error) => <CrashScreen onReset={reset} error={error} navigate={navigate} />}>
          <Suspense fallback={<PageFallback />}>
            {route.name === 'landing' && <Landing key={key} navigate={openReport} initialKind={route.kind} initialYear={route.year} />}
            {route.name === 'about' && <Landing navigate={navigate} />}
            {route.name === 'demo' && <DemoScreen variant={route.variant} year={route.year} navigate={navigate} />}
            {route.name === 'copilot' && <Landing key="ai" navigate={openReport} initialKind="ai" initialYear={route.year} />}
            {route.name === 'copilotReport' && (
              <ReportFaqItemContext value={setReportFaqItem}>
                <CopilotReportScreen key={key} year={route.year} demo={route.demo} navigate={openReport}
                  reveal={reportLaunch === key} onArrive={clearReportLaunch} />
              </ReportFaqItemContext>
            )}
            {route.name === 'shared' && <PublicShareScreen username={route.username} year={route.year} />}
            {route.name === 'results' &&
              (needsSignIn && !getOpenedProfile(route.username, route.year) ? (
                <SignInGate title={`Sign in to flash back on @${route.username}`} onDemo={() => navigate({ name: 'demo', variant: 'heavy' })} />
              ) : (
                <ResultsScreen key={key} username={route.username} year={route.year} navigate={openReport}
                  reveal={reportLaunch === key} onArrive={clearReportLaunch} />
              ))}
            {route.name === 'compare' &&
              (isCompareLookup ? (
                <Landing key="compare" navigate={openReport} initialKind="compare" initialYear={route.year} />
              ) : needsSignIn && !route.demo ? (
                <SignInGate title="Sign in to compare" onDemo={() => navigate({ name: 'compare', year: route.year, demo: true })} />
              ) : (
                <CompareScreen a={route.a} b={route.b} year={route.year} demo={route.demo} navigate={navigate} />
              ))}
            {route.name === 'repo' &&
              (isRepoLookup ? (
                <Landing key="repo" navigate={openReport} initialKind="repo" initialYear={route.year} />
              ) : needsSignIn && !route.demo ? (
                <SignInGate
                  title="Sign in for Repository Flashback"
                  onDemo={() => openReport({ name: 'repo', year: route.year, demo: true })}
                />
              ) : (
                <ReportFaqItemContext value={setReportFaqItem}>
                  <RepoScreen owner={route.owner} repo={route.repo} year={route.year} demo={route.demo} navigate={openReport}
                    reveal={reportLaunch === key} onArrive={clearReportLaunch} />
                </ReportFaqItemContext>
              ))}
          </Suspense>
        </ErrorBoundary>
      </main>
      <SiteFooter reportFaqItem={reportFaq?.key === key ? reportFaq.item : undefined} />
      <EasterEggs route={route} />
    </>
  )
}

export default App
