import { lazy, Suspense, useEffect, useRef } from 'react'
import type { MouseEvent } from 'react'
import { ErrorBoundary } from './app/components/ErrorBoundary.tsx'
import { PageActivity, SiteFooter, SiteHeader } from './app/components/SiteChrome.tsx'
import { routeKey, useHashRoute } from './app/router.ts'
import { Landing } from './app/screens/Landing.tsx'
import { PageFallback, CrashScreen } from './app/screens/Fallbacks.tsx'
import { EasterEggs } from './easter/EasterEggs.tsx'
import { isSignInEnabled } from './auth/config.ts'
import { SignInGate } from './auth/SignIn.tsx'
import { useHasBoostToken } from './boost/tokenStore.ts'

const About = lazy(() => import('./app/screens/About.tsx'))
const CompareScreen = lazy(() => import('./compare/CompareScreen.tsx'))
const CopilotScreen = lazy(() => import('./copilotCli/CopilotScreen.tsx'))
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
  const firstRender = useRef(true)

  // New page: back to the top and hand focus to <main> so screen readers announce the change.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    window.scrollTo({ top: 0, behavior: 'instant' })
    mainRef.current?.focus({ preventScroll: true })
  }, [key])

  // A plain #main link would be read as a route by the hash router, so the skip link focuses it directly.
  const skip = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault()
    mainRef.current?.focus()
    mainRef.current?.scrollIntoView()
  }

  return (
    <>
      <a className="wr-skip-link" href="#main" onClick={skip}>
        Skip to main content
      </a>
      <SiteHeader route={route} />
      <main id="main" className="wr-main" tabIndex={-1} ref={mainRef}>
        <PageActivity route={route} />
        <ErrorBoundary resetKey={key} fallback={(reset, error) => <CrashScreen onReset={reset} error={error} navigate={navigate} />}>
          <Suspense fallback={<PageFallback />}>
            {route.name === 'landing' && <Landing navigate={navigate} />}
            {route.name === 'about' && <About section={route.section} />}
            {route.name === 'demo' && <DemoScreen variant={route.variant} navigate={navigate} />}
            {route.name === 'copilot' && <CopilotScreen year={route.year} navigate={navigate} />}
            {route.name === 'saved' && <SavedScreen navigate={navigate} />}
            {route.name === 'shared' && <PublicShareScreen username={route.username} year={route.year} />}
            {route.name === 'results' &&
              (needsSignIn ? (
                <SignInGate title={`Sign in to wrap @${route.username}`} onDemo={() => navigate({ name: 'demo', variant: 'heavy' })} />
              ) : (
                <ResultsScreen username={route.username} year={route.year} navigate={navigate} />
              ))}
            {route.name === 'compare' &&
              (needsSignIn && !route.demo ? (
                <SignInGate title="Sign in to compare" onDemo={() => navigate({ name: 'compare', year: route.year, demo: true })} />
              ) : (
                <CompareScreen a={route.a} b={route.b} year={route.year} demo={route.demo} navigate={navigate} />
              ))}
            {route.name === 'repo' &&
              (needsSignIn && !route.demo ? (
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
