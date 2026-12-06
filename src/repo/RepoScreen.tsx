/**
 * Repository Wrapped: `#/repo[/owner/name]?year=&demo=1`.
 *
 * - no owner/name: the form (with a demo link),
 * - `demo=1`: a bundled sample, zero network,
 * - otherwise: collect the report (see `collect.ts` for the request budget), then show it.
 */
import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import type { Navigate } from '../app/router.ts'
import { useDocumentTitle } from '../app/hooks.ts'
import { Icon } from '../app/components/icons.tsx'
import type { IconName } from '../app/components/icons.tsx'
import { BoostDisclosure } from '../boost/BoostDisclosure.tsx'
import { useBoostTokenVersion, useHasBoostToken } from '../boost/tokenStore.ts'
import '../app/styles/landing.css'
import '../app/styles/dashboard.css'
import '../app/styles/story.css'
import '../app/styles/status.css'
import './repo.css'
import { collectRepo, REPO_REQUEST_BUDGET, repoToken } from './collect.ts'
import type { RepoProgress } from './collect.ts'
import { DEMO_OWNER, DEMO_REPO, demoRepoStats } from './demo.ts'
import { classifyRepoError } from './errors.ts'
import type { RepoErrorInfo } from './errors.ts'
import { RepoError } from './RepoErrors.tsx'
import { RepoForm } from './RepoForm.tsx'
import { RepoLoading } from './RepoLoading.tsx'
import { cacheReport, forgetCachedReport, getCachedReport, loadSavedReport, repoKey } from './session.ts'
import type { RepoStats } from './types.ts'
import { isSignInEnabled } from '../auth/config.ts'

const RepoResults = lazy(() => import('./RepoResults.tsx'))

export interface RepoScreenProps {
  owner?: string
  repo?: string
  year: number
  demo?: boolean
  navigate: Navigate
}

type Load =
  | { key: string; status: 'loading'; progress: RepoProgress | null }
  | { key: string; status: 'ready'; stats: RepoStats }
  | { key: string; status: 'error'; error: RepoErrorInfo }

const trust: { icon: IconName; text: string }[] = [
  { icon: 'lock', text: 'Runs in your browser' },
  isSignInEnabled() ? { icon: 'user', text: 'Read-only sign-in' } : { icon: 'user', text: 'No sign-in' },
  { icon: 'globe', text: 'Public repositories' },
]

const gets: { icon: IconName; title: string; body: string }[] = [
  { icon: 'commit', title: 'A year of commits', body: 'Week by week, with the busiest day, month and hour.' },
  { icon: 'users', title: 'A thank-you wall', body: 'Every contributor, with a welcome for first-timers.' },
  { icon: 'clock', title: 'The pace', body: 'How fast pull requests merge and issues close.' },
  { icon: 'sparkle', title: 'A personality', body: 'The repository, described kindly, on a card you can share.' },
]

function RepoIntro({ year, navigate }: { year: number; navigate: Navigate }) {
  useDocumentTitle('Repository Wrapped · GitHub Wrapped')
  const boost = useHasBoostToken()
  const demo = (y: number) => navigate({ name: 'repo', owner: DEMO_OWNER, repo: DEMO_REPO, year: y, demo: true })
  return (
    <section className="wr-hero rp-hero" aria-labelledby="repo-hero-title">
      <div className="wr-hero__bg" aria-hidden="true" />
      <div className="wr-container wr-hero__inner">
        <div className="wr-hero__copy">
          <p className="wr-eyebrow wr-rise" style={{ ['--i' as string]: 0 }}>
            Repository Wrapped · {year}
          </p>
          <h1 id="repo-hero-title" className="wr-hero__title wr-rise" style={{ ['--i' as string]: 1 }}>
            Your repo's year,
            <span className="wr-hero__accent"> wrapped.</span>
          </h1>
          <p className="wr-lead wr-hero__lead wr-rise" style={{ ['--i' as string]: 2 }}>
            Paste any public GitHub repository and celebrate what its community built: commits, pull requests, new faces and releases, ready to share.
          </p>
          <div className="wr-rise" style={{ ['--i' as string]: 3 }}>
            <RepoForm initialYear={year} onSubmit={(owner, repo, y) => navigate({ name: 'repo', owner, repo, year: y })} onDemo={demo} />
          </div>
          <div className="wr-hero__invite wr-rise" style={{ ['--i' as string]: 4 }}>
            <BoostDisclosure variant="repo" />
          </div>
          <ul className="wr-trust wr-rise" style={{ ['--i' as string]: 5 }} aria-label="Privacy at a glance">
            {trust.map((t) => (
              <li key={t.text}>
                <Icon name={t.icon} size={18} />
                {t.text}
              </li>
            ))}
          </ul>
        </div>
        <div className="wr-hero__visual rp-hero__visual">
          <div className="wr-card rp-gets">
            <h2 className="rp-gets__title">What you'll get</h2>
            <ul className="rp-gets__list">
              {gets.map((g) => (
                <li key={g.title}>
                  <span className="rp-gets__icon" aria-hidden="true">
                    <Icon name={g.icon} size={18} />
                  </span>
                  <span className="rp-gets__text">
                    <strong>{g.title}</strong>
                    <span className="wr-muted">{g.body}</span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="wr-muted rp-gets__budget">
              {boost
                ? `A report uses about ${REPO_REQUEST_BUDGET.typical} of the 5,000 requests an hour ${isSignInEnabled() ? 'GitHub gives your account' : 'your PAT allows'}.`
                : `A report uses about ${REPO_REQUEST_BUDGET.typical} of GitHub's 60 free requests an hour.`}
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}

function ResultsFallback() {
  return (
    <div className="wr-container rp-fallback" role="status" aria-live="polite">
      <span className="wr-sr-only">Loading the report</span>
      <div className="wr-skeleton" style={{ height: 120, width: '60%' }} />
      <div className="wr-skeleton" style={{ height: 220 }} />
    </div>
  )
}

function Report({ stats, navigate, onRefresh }: { stats: RepoStats; navigate: Navigate; onRefresh?: () => void }) {
  useDocumentTitle(`${stats.repo.fullName} ${stats.year} Wrapped · GitHub Wrapped`)
  return (
    <Suspense fallback={<ResultsFallback />}>
      <RepoResults stats={stats} navigate={navigate} onRefresh={onRefresh} />
    </Suspense>
  )
}

/** A saved report shown because GitHub's rate limit stopped a new one. */
function withRateLimitNote(stats: RepoStats, storedAt: number): RepoStats {
  const saved = new Date(storedAt).toISOString().slice(0, 10)
  return { ...stats, warnings: [...stats.warnings, `GitHub's rate limit was reached, so this is the report saved on ${saved}.`] }
}

/**
 * Loads one live report: this tab's memory first, then a usable copy saved in the browser, then GitHub. `refresh`
 * goes straight to GitHub (a saved copy is still the fallback when the rate limit gets in the way). `key` changes
 * whenever the repository, year, token (added, replaced or forgotten) or refresh count does.
 */
function useLiveReport(owner: string | undefined, repo: string | undefined, year: number, enabled: boolean) {
  const boost = useHasBoostToken()
  const tokenVersion = useBoostTokenVersion()
  const live = enabled && !!owner && !!repo
  const id = live ? repoKey(owner, repo, year) : null
  // Counted for the report on screen only: opening another repository or year (or coming back) resets it, so a
  // report refreshed earlier is served from memory or its saved copy again instead of being fetched once more.
  const [refreshes, setRefreshes] = useState<{ id: string | null; n: number }>({ id, n: 0 })
  if (refreshes.id !== id) setRefreshes({ id, n: 0 })
  const attempt = refreshes.id === id ? refreshes.n : 0
  const [load, setLoad] = useState<Load | null>(null)
  const key = live ? `${id}|${boost ? `token-${tokenVersion}` : 'anon'}|${attempt}` : null
  const cached = live && attempt === 0 ? getCachedReport(owner, repo, year, boost) : undefined

  useEffect(() => {
    if (!live || !key || cached) return
    const controller = new AbortController()
    const { signal } = controller
    const fail = async (error: unknown) => {
      const info = classifyRepoError(error, `${owner}/${repo}`)
      const saved = info.kind === 'rate-limit' ? await loadSavedReport(owner, repo, year, { fallback: true }) : undefined
      if (signal.aborted) return
      setLoad(saved ? { key, status: 'ready', stats: withRateLimitNote(saved.stats, saved.storedAt) } : { key, status: 'error', error: info })
    }
    const collect = () =>
      collectRepo({
        owner,
        repo,
        year,
        signal,
        token: repoToken(),
        onProgress: (progress) => {
          if (signal.aborted) return
          setLoad((prev) => (prev && prev.key === key && prev.status !== 'loading' ? prev : { key, status: 'loading', progress }))
        },
      })
        .then((stats) => {
          if (signal.aborted) return
          cacheReport(stats, stats.budget.authenticated)
          setLoad({ key, status: 'ready', stats })
        })
        .catch((error: unknown) => {
          if (!signal.aborted) void fail(error)
        })
    if (attempt > 0) {
      void collect()
    } else {
      void loadSavedReport(owner, repo, year).then((saved) => {
        if (signal.aborted) return
        if (saved) setLoad({ key, status: 'ready', stats: saved.stats })
        else void collect()
      })
    }
    return () => controller.abort()
  }, [live, key, cached, owner, repo, year, attempt])

  const state: Load | null =
    !live || !key ? null : cached ? { key, status: 'ready', stats: cached } : load && load.key === key ? load : { key, status: 'loading', progress: null }
  const refresh = () => {
    if (!owner || !repo || !id) return
    forgetCachedReport(owner, repo, year)
    setRefreshes((prev) => ({ id, n: (prev.id === id ? prev.n : 0) + 1 }))
  }
  return { state, retry: refresh }
}

export default function RepoScreen({ owner, repo, year, demo, navigate }: RepoScreenProps) {
  const sample = useMemo(() => (demo ? demoRepoStats(year) : null), [demo, year])
  const { state, retry } = useLiveReport(owner, repo, year, !demo)

  if (sample) return <Report stats={sample} navigate={navigate} />
  if (!owner || !repo || !state) return <RepoIntro year={year} navigate={navigate} />
  if (state.status === 'ready') return <Report stats={state.stats} navigate={navigate} onRefresh={retry} />
  if (state.status === 'error') {
    return <RepoError error={state.error} slug={`${owner}/${repo}`} year={year} navigate={navigate} onRetry={retry} />
  }
  return <RepoLoading owner={owner} repo={repo} year={year} progress={state.progress} onCancel={() => navigate({ name: 'repo', year })} />
}
