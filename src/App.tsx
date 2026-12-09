import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { ErrorBoundary } from './app/components/ErrorBoundary.tsx'
import { PageActivity, SiteFooter, SiteHeader } from './app/components/SiteChrome.tsx'
import { routeKey, useHashRoute, type Navigate } from './app/router.ts'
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
  const [repoLaunch, setRepoLaunch] = useState<string | null>(null)
  const clearRepoLaunch = useCallback(() => setRepoLaunch(null), [])
  const openRepo: Navigate = (target, options) => {
    setRepoLaunch(target.name === 'repo' && !options?.replace && (target.owner || target.demo) ? routeKey(target) : null)
    navigate(target, options)
  }
  const [previousPage, setPreviousPage] = useState(key)
  if (previousPage !== key) {
    setPreviousPage(key)
    if (repoLaunch !== key) setRepoLaunch(null)
  }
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

  return (
    <>
      <SiteHeader route={route} />
      <main id="main" className="wr-main" tabIndex={-1} ref={mainRef}>
        <PageActivity route={route} />
        <ErrorBoundary resetKey={key} fallback={(reset, error) => <CrashScreen onReset={reset} error={error} navigate={navigate} />}>
          <Suspense fallback={<PageFallback />}>
            {route.name === 'landing' && <Landing navigate={navigate} />}
            {route.name === 'about' && <About section={route.section} navigate={navigate} />}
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
                  onDemo={() => openRepo({ name: 'repo', year: route.year, demo: true, hideBots: route.hideBots })}
                />
              ) : (
                <RepoScreen owner={route.owner} repo={route.repo} year={route.year} demo={route.demo} hideBots={route.hideBots} navigate={openRepo}
                  reveal={repoLaunch === key} onArrive={clearRepoLaunch} />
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
