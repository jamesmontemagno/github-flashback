import { lazy, Suspense, useEffect, useRef } from 'react'
import { ErrorBoundary } from './app/components/ErrorBoundary.tsx'
import { ExperienceBreadcrumbs, SiteFooter, SiteHeader } from './app/components/SiteChrome.tsx'
import { routeKey, useHashRoute } from './app/router.ts'
import { Landing } from './app/screens/Landing.tsx'
import { PageFallback, CrashScreen } from './app/screens/Fallbacks.tsx'
import { EasterEggs } from './easter/EasterEggs.tsx'
import { isSignInEnabled } from './auth/config.ts'
import { SignInGate } from './auth/SignIn.tsx'
import { useHasBoostToken } from './boost/tokenStore.ts'

const CompareScreen = lazy(() => import('./compare/CompareScreen.tsx'))
const DemoScreen = lazy(() => import('./app/screens/DemoScreen.tsx'))
const RepoScreen = lazy(() => import('./repo/RepoScreen.tsx'))
const ResultsScreen = lazy(() => import('./app/screens/ResultsScreen.tsx'))
const SavedScreen = lazy(() => import('./offline/SavedScreen.tsx'))
const PublicShareScreen = lazy(() => import('./share/PublicShareScreen.tsx'))

function App() {
  const { route, navigate } = useHashRoute()
  const holding = useHasBoostToken()
  // With sign-in configured, live lookups need GitHub access; the demo, About and saved wraps stay open to everyone.
  const needsSignIn = isSignInEnabled() && !holding
  const mainRef = useRef<HTMLElement>(null)
  const key = routeKey(route)
  const previousRouteKey = useRef(key)

  // New page: back to the top and hand focus to <main> so screen readers announce the change.
  useEffect(() => {
    if (previousRouteKey.current === key) return
    previousRouteKey.current = key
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
            {route.name === 'landing' && <Landing navigate={navigate} />}
            {route.name === 'about' && <Landing navigate={navigate} />}
            {route.name === 'demo' && <DemoScreen variant={route.variant} navigate={navigate} />}
            {route.name === 'copilot' && <Landing key="ai" navigate={navigate} initialKind="ai" initialYear={route.year} />}
            {route.name === 'saved' && <SavedScreen navigate={navigate} />}
            {route.name === 'shared' && <PublicShareScreen username={route.username} year={route.year} />}
            {route.name === 'results' &&
              (needsSignIn ? (
                <SignInGate title={`Sign in to wrap @${route.username}`} onDemo={() => navigate({ name: 'demo', variant: 'heavy' })} />
              ) : (
                <ResultsScreen username={route.username} year={route.year} navigate={navigate} />
              ))}
            {route.name === 'compare' &&
              (!route.a && !route.b && !route.demo ? (
                <Landing key="compare" navigate={navigate} initialKind="compare" initialYear={route.year} />
              ) : needsSignIn && !route.demo ? (
                <SignInGate title="Sign in to compare" onDemo={() => navigate({ name: 'compare', year: route.year, demo: true })} />
              ) : (
                <CompareScreen a={route.a} b={route.b} year={route.year} demo={route.demo} navigate={navigate} />
              ))}
            {route.name === 'repo' &&
              (!route.owner && !route.repo && !route.demo ? (
                <Landing key="repo" navigate={navigate} initialKind="repo" initialYear={route.year} />
              ) : needsSignIn && !route.demo ? (
                <SignInGate
                  title="Sign in for Repository Wrapped"
                  onDemo={() => navigate({ name: 'repo', year: route.year, demo: true })}
                />
              ) : (
                <RepoScreen owner={route.owner} repo={route.repo} year={route.year} demo={route.demo} navigate={navigate} />
              ))}
          </Suspense>
        </ErrorBoundary>
      </main>
      <SiteFooter />
      <EasterEggs route={route} />
    </>
  )
}

export default App
