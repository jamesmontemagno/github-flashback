/**
 * Repository Unwrapped: `#/repo[/owner/name]?year=&demo=1`.
 *
 * - no owner/name: the repository form,
 * - `demo=1`: a bundled sample, zero network,
 * - otherwise: collect the report (see `collect.ts` for the request budget), then show it.
 */
import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { Heading } from '@primer/react-brand/esm'
import type { Navigate } from '../app/router.ts'
import { useDocumentTitle } from '../app/hooks.ts'
import { useBoostTokenVersion, useHasBoostToken } from '../boost/tokenStore.ts'
import '../app/styles/landing.css'
import '../app/styles/dashboard.css'
import '../app/styles/story.css'
import '../app/styles/status.css'
import './repo.css'
import { collectRepo, repoToken } from './collect.ts'
import type { RepoProgress } from './collect.ts'
import { demoRepoStats } from './demo.ts'
import { classifyRepoError } from './errors.ts'
import type { RepoErrorInfo } from './errors.ts'
import { RepoError } from './RepoErrors.tsx'
import { RepoForm } from './RepoForm.tsx'
import { RepoLoading } from './RepoLoading.tsx'
import { withoutBotContributors } from './compute.ts'
import type { ContributorFilterProps } from './ContributorFilter.tsx'
import { cacheReport, forgetCachedReport, getCachedReport, loadSavedReport, repoKey } from './session.ts'
import type { RepoStats } from './types.ts'
import { recordActivity } from '../stats/activityApi.ts'

const RepoResults = lazy(() => import('./RepoResults.tsx'))

export interface RepoScreenProps {
  owner?: string
  repo?: string
  year: number
  demo?: boolean
  hideBots?: boolean
  navigate: Navigate
  reveal?: boolean
  onArrive?: () => void
}

type Load =
  | { key: string; status: 'loading'; progress: RepoProgress | null }
  | { key: string; status: 'ready'; stats: RepoStats }
  | { key: string; status: 'error'; error: RepoErrorInfo }

function RepoIntro({ year, navigate, ...filter }: { year: number; navigate: Navigate } & ContributorFilterProps) {
  useDocumentTitle('Repository Unwrapped · GitHub Unwrapped')
  return (
    <section className="wr-hero rp-hero" aria-labelledby="repo-hero-title">
      <div className="wr-hero__bg" aria-hidden="true" />
      <div className="wr-container wr-hero__inner">
        <div className="wr-hero__copy">
          <Heading as="h1" size="1" id="repo-hero-title" className="wr-hero__heading">
            Unwrap a public repository
          </Heading>
          <RepoForm {...filter} initialYear={year} onSubmit={(owner, repo, y) => navigate({ name: 'repo', owner, repo, year: y })} />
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

function Report({ stats, navigate, onRefresh, reveal, onArrive, hideBots, onHideBotsChange }: {
  stats: RepoStats; navigate: Navigate; onRefresh?: () => void; reveal: boolean; onArrive?: () => void
} & ContributorFilterProps) {
  useDocumentTitle(`${stats.repo.fullName} ${stats.year} Unwrapped · GitHub Unwrapped`)
  const visible = useMemo(() => hideBots ? withoutBotContributors(stats) : stats, [hideBots, stats])
  return (
    <Suspense fallback={<ResultsFallback />}>
      <RepoResults stats={visible} navigate={navigate} onRefresh={onRefresh} reveal={reveal} onArrive={onArrive} onHideBotsChange={onHideBotsChange} />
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
  // Check freshness on entry, not when a display-only option changes on an already open report.
  const cached = useMemo(() => live && attempt === 0 ? getCachedReport(owner, repo, year, boost) : undefined,
    [live, attempt, owner, repo, year, boost, tokenVersion])

  useEffect(() => {
    if (!live || !key || cached) return
    const controller = new AbortController()
    const { signal } = controller
    const requestToken = repoToken()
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
        token: requestToken,
        onProgress: (progress) => {
          if (signal.aborted) return
          setLoad((prev) => (prev && prev.key === key && prev.status !== 'loading' ? prev : { key, status: 'loading', progress }))
        },
      })
        .then((stats) => {
          if (signal.aborted) return
          cacheReport(stats, stats.budget.authenticated)
          setLoad({ key, status: 'ready', stats })
          if (requestToken && repoToken() === requestToken) void recordActivity('repo', requestToken)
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

export default function RepoScreen({ owner, repo, year, demo, hideBots = false, navigate, reveal = false, onArrive }: RepoScreenProps) {
  const sample = useMemo(() => (demo ? demoRepoStats(year) : null), [demo, year])
  const { state, retry } = useLiveReport(owner, repo, year, !demo)
  const navigateRepo: Navigate = (target, ...options) =>
    navigate(target.name === 'repo' && hideBots ? { ...target, hideBots: true } : target, ...options)
  const filter: ContributorFilterProps = {
    hideBots,
    onHideBotsChange: (hide) => navigate({ name: 'repo', owner, repo, year, demo, hideBots: hide }, { replace: true }),
  }

  useEffect(() => { if (state?.status === 'error' && reveal) onArrive?.() }, [state?.status, reveal, onArrive])
  if (sample) return <Report {...filter} key={`demo:${year}`} stats={sample} navigate={navigateRepo} reveal={reveal} onArrive={onArrive} />
  if (!owner || !repo || !state) return <RepoIntro {...filter} year={year} navigate={navigateRepo} />
  if (state.status === 'ready') return <Report {...filter} key={state.key} stats={state.stats} navigate={navigateRepo} onRefresh={retry} reveal={reveal} onArrive={onArrive} />
  if (state.status === 'error') {
    return <RepoError {...filter} error={state.error} slug={`${owner}/${repo}`} year={year} navigate={navigateRepo} onRetry={retry} />
  }
  return <RepoLoading owner={owner} repo={repo} year={year} progress={state.progress} onCancel={() => { onArrive?.(); navigateRepo({ name: 'repo', year }) }} />
}
