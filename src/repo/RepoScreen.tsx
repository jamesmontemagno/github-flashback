/**
 * Repository Flashback: `#/repo[/owner/name]?year=&demo=1`.
 *
 * - no owner/name: the repository form,
 * - `demo=1`: a bundled sample, zero network,
 * - otherwise: collect the report (see `collect.ts` for the request budget), then show it.
 */
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Heading } from '@primer/react-brand/esm'
import type { Navigate } from '../app/router.ts'
import { useDocumentTitle } from '../app/hooks.ts'
import { formatInt, plural } from '../app/fmt.ts'
import { useBoostTokenVersion, useHasBoostToken } from '../boost/tokenStore.ts'
import { hasRefresh, hasSaved, repoRefreshKey, takeRefresh, takeSaved } from '../app/refreshIntent.ts'
import '../app/styles/landing.css'
import '../app/styles/dashboard.css'
import '../app/styles/story.css'
import '../app/styles/status.css'
import './repo.css'
import { collectRepo, collectRepoRaw, repoToken } from './collect.ts'
import type { RepoProgress } from './collect.ts'
import { computeRepoStats, withContributorScan } from './compute.ts'
import { demoRepoStats } from './demo.ts'
import { classifyRepoError } from './errors.ts'
import type { RepoErrorInfo } from './errors.ts'
import { RepoError } from './RepoErrors.tsx'
import { RepoForm } from './RepoForm.tsx'
import { RepoLoading } from './RepoLoading.tsx'
import { cacheReport, forgetCachedReport, getCachedReport, loadSavedReport, repoKey } from './session.ts'
import type { RepoStats } from './types.ts'
import { recordActivity } from '../stats/activityApi.ts'

const RepoResults = lazy(() => import('./RepoResults.tsx'))

export interface RepoScreenProps {
  owner?: string
  repo?: string
  year: number
  demo?: boolean
  navigate: Navigate
  reveal?: boolean
  onArrive?: () => void
}

type Load =
  | { key: string; status: 'loading'; progress: RepoProgress | null }
  | { key: string; status: 'ready'; stats: RepoStats }
  | { key: string; status: 'error'; error: RepoErrorInfo }

function RepoIntro({ year, navigate }: { year: number; navigate: Navigate }) {
  useDocumentTitle('Repository Flashback · GitHub Flashback')
  return (
    <section className="wr-hero rp-hero" aria-labelledby="repo-hero-title">
      <div className="wr-hero__bg" aria-hidden="true" />
      <div className="wr-container wr-hero__inner">
        <div className="wr-hero__copy">
          <Heading as="h1" size="1" id="repo-hero-title" className="wr-hero__heading">
            Flash back on a public repository
          </Heading>
          <RepoForm initialYear={year} onSubmit={(owner, repo, y) => navigate({ name: 'repo', owner, repo, year: y })} />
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

function Report({ stats, navigate, onRefresh, reveal, onArrive }: {
  stats: RepoStats; navigate: Navigate; onRefresh?: () => void; reveal: boolean; onArrive?: () => void
}) {
  const signedIn = useHasBoostToken()
  const [scan, setScan] = useState<{ status: 'running' | 'done' | 'error'; message: string; stats?: RepoStats }>()
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])
  const report = scan?.stats ?? stats
  const canScan = !!onRefresh && signedIn && report.people.scope === 'year' && (report.people.truncated || !!scan)
  useDocumentTitle(`${report.repo.fullName} ${report.year} Flashback · GitHub Flashback`)

  const findMore = async () => {
    const token = repoToken()
    if (!token || controller.current || scan?.status === 'done') return
    const active = new AbortController()
    controller.current = active
    setScan({ status: 'running', message: 'Looking for more contributor profiles on the default branch.' })
    try {
      const { owner, name: repo } = report.repo
      const raw = await collectRepoRaw({
        owner, repo, year: report.year, now: new Date(report.generatedAt), signal: active.signal, token, extendContributorScan: true,
      })
      if (active.signal.aborted) return
      if (!raw.budget.authenticated || !raw.contributorSample) {
        const reason = raw.budget.rateLimitedUntil !== null ? 'GitHub reached its rate limit.' : 'The contributor scan could not finish.'
        setScan({ status: 'error', message: `${reason} Your existing credits are unchanged.` })
        return
      }
      const next = withContributorScan(report, computeRepoStats(raw))
      const previous = new Set(report.people.contributors.value.map((p) => p.login.toLowerCase()))
      const names = new Set(next.people.contributors.value.map((p) => p.login.toLowerCase()))
      if ([...previous].some((login) => !names.has(login))) {
        setScan({ status: 'error', message: 'GitHub could not expand this list. Your existing credits are unchanged.' })
        return
      }
      const added = names.size - previous.size
      const found = added > 0 ? `Found ${formatInt(added)} more ${plural(added, 'contributor')}.` : 'No additional contributor profiles found.'
      const message = next.people.truncated ? `${found} The list may still be incomplete.` : found
      cacheReport(next, raw.budget.authenticated)
      setScan({ status: 'done', message, stats: next })
    } catch (error) {
      if (!active.signal.aborted) {
        const info = classifyRepoError(error, report.repo.fullName)
        const reason = info.kind === 'rate-limit' ? 'GitHub reached its rate limit.' : 'The contributor scan could not finish.'
        setScan({ status: 'error', message: `${reason} Your existing credits are unchanged.` })
      }
    } finally {
      controller.current = null
    }
  }

  return (
    <Suspense fallback={<ResultsFallback />}>
      <RepoResults stats={report} navigate={navigate} onRefresh={onRefresh} reveal={reveal} onArrive={onArrive}
        contributorScan={canScan ? { run: findMore, status: scan?.status, message: scan?.message } : undefined} />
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
 * whenever the repository, year, token (added, replaced, or forgotten), or refresh count does.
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
  // The landing pop-up asked to skip saved copies: load as a first refresh (taken once the load starts).
  if (live && refreshes.id === id && refreshes.n === 0 && hasRefresh(repoRefreshKey(owner, repo, year))) setRefreshes({ id, n: 1 })
  const attempt = refreshes.id === id ? refreshes.n : 0
  const [load, setLoad] = useState<Load | null>(null)
  const key = live ? `${id}|${boost ? `token-${tokenVersion}` : 'anon'}|${attempt}` : null
  // Check freshness on entry, not on rerenders of an already open report. `key` changes with the token too.
  const cached = useMemo(() => live && key !== null && attempt === 0 ? getCachedReport(owner, repo, year, boost) : undefined,
    [live, key, attempt, owner, repo, year, boost])

  useEffect(() => {
    if (!live || !key) return
    if (cached) {
      // A fresh copy in memory already answers "Load last Flashback"; a later visit must not inherit the intent.
      takeSaved(repoRefreshKey(owner, repo, year))
      return
    }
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
      if (takeRefresh(repoRefreshKey(owner, repo, year))) forgetCachedReport(owner, repo, year)
      void collect()
    } else {
      // "Load last Flashback" opens the saved report however old it is; the intent is taken once it has loaded.
      const intent = repoRefreshKey(owner, repo, year)
      void loadSavedReport(owner, repo, year, hasSaved(intent) ? { fallback: true } : {}).then((saved) => {
        if (signal.aborted) return
        takeSaved(intent)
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

export default function RepoScreen({ owner, repo, year, demo, navigate, reveal = false, onArrive }: RepoScreenProps) {
  const sample = useMemo(() => (demo ? demoRepoStats(year) : null), [demo, year])
  const { state, retry } = useLiveReport(owner, repo, year, !demo)
  if (sample) return <Report key={`demo:${year}`} stats={sample} navigate={navigate} reveal={reveal} onArrive={onArrive} />
  if (!owner || !repo || !state) return <RepoIntro year={year} navigate={navigate} />
  if (state.status === 'ready') return <Report key={state.key} stats={state.stats} navigate={navigate} onRefresh={retry} reveal={reveal} onArrive={onArrive} />
  if (state.status === 'error') {
    return <RepoError error={state.error} slug={`${owner}/${repo}`} year={year} navigate={navigate} onRetry={retry} />
  }
  return <RepoLoading owner={owner} repo={repo} year={year} progress={state.progress} onCancel={() => { onArrive?.(); navigate({ name: 'repo', year }) }} />
}
