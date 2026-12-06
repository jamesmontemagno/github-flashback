import { useEffect, useMemo, useState } from 'react'
import { Button } from '@primer/react-brand/esm'
import { formatCountdown } from '../app/fmt.ts'
import { useDocumentTitle, useElapsed, useMatchMedia } from '../app/hooks.ts'
import { parseWaitSeconds, progressFraction } from '../app/wrappedState.ts'
import { Icon } from '../app/components/icons.tsx'
import { useHasBoostToken, useTokenSource } from '../boost/tokenStore.ts'
import { REPO_REQUEST_BUDGET, REPO_STEPS, type RepoProgress } from './collect.ts'

const captions = [
  'Counting commits, one cheerful push at a time…',
  'Finding the busiest day of the year…',
  'Looking for first-time contributors to thank…',
  'Asking pull requests how fast they merged…',
  'Teaching the commit chart to count in green…',
  'Checking which language did the heavy lifting…',
  'Dusting off the release notes…',
]

const COLS_WIDE = 26
const COLS_NARROW = 14

const levelFor = (index: number): 1 | 2 | 3 | 4 => {
  const h = ((index * 2654435761) >>> 0) % 10
  return h < 2 ? 1 : h < 5 ? 2 : h < 8 ? 3 : 4
}

const isRateLimitWait = (message: string | undefined): boolean => !!message && /^rate limit/i.test(message)

/** Seconds left on a "Rate limit: waiting 12s" message. The client sends a fresh message every second. */
const waitSecondsOf = (message: string | undefined): number | null => (isRateLimitWait(message) ? parseWaitSeconds(message) : null)

interface RepoLoadingProps {
  owner: string
  repo: string
  year: number
  progress: RepoProgress | null
  onCancel: () => void
}

export function RepoLoading({ owner, repo, year, progress, onCancel }: RepoLoadingProps) {
  useDocumentTitle(`Wrapping ${owner}/${repo}… · GitHub Wrapped`)
  const compact = useMatchMedia('(max-width: 640px)')
  const cols = compact ? COLS_NARROW : COLS_WIDE
  const total = cols * 7
  const fraction = progress ? Math.max(0.04, progressFraction(progress)) : 0.03
  const lit = Math.round(fraction * total)
  const elapsed = useElapsed()
  const [captionIndex, setCaptionIndex] = useState(0)
  const [avatarOk, setAvatarOk] = useState(true)
  const waitSeconds = waitSecondsOf(progress?.message)
  const hasToken = useHasBoostToken()
  const tokenSource = useTokenSource()
  const finished = new Set(progress?.finished ?? [])
  const active = progress?.step ?? 'repo'
  const crunching = !!progress?.message && !isRateLimitWait(progress.message)

  useEffect(() => {
    const id = window.setInterval(() => setCaptionIndex((i) => (i + 1) % captions.length), 3600)
    return () => window.clearInterval(id)
  }, [])

  const cells = useMemo(() => Array.from({ length: total }, (_, i) => i), [total])
  const percent = Math.round(fraction * 100)
  const label = progress?.label ?? 'Finding the repository'

  return (
    <section className="wr-loading wr-container" aria-labelledby="loading-title" aria-busy="true">
      <span className="wr-loading__who">
        {avatarOk && (
          <img src={`https://github.com/${encodeURIComponent(owner)}.png?size=64`} alt="" width={32} height={32} onError={() => setAvatarOk(false)} />
        )}
        {owner}/{repo} · {year}
      </span>
      <h1 id="loading-title" className="wr-h1 wr-loading__title">
        Wrapping the repo’s year…
      </h1>

      <div className="wr-fill" style={{ ['--cols' as string]: cols }} aria-hidden="true">
        {cells.map((i) => (
          <i
            key={i}
            className={`wr-heat wr-heat--${i < lit ? levelFor(i) : 0}${i < lit ? ' wr-heat--lit' : ''}${i >= lit && i < lit + 3 ? ' wr-heat--next' : ''}`}
            style={i >= lit && i < lit + 3 ? { animationDelay: `${(i - lit) * 160}ms` } : undefined}
          />
        ))}
      </div>

      <div className="wr-progress">
        <div className="wr-progress__bar" role="progressbar" aria-label="Loading progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
          <div className="wr-progress__fill" style={{ transform: `scaleX(${fraction})` }} />
        </div>
        <div className="wr-progress__meta">
          <span>{progress ? `${Math.min(progress.done, progress.total)} of ${progress.total} steps` : 'Getting started'}</span>
          <span>{elapsed}s</span>
        </div>
      </div>

      <p className="wr-loading__label" aria-live="polite" role="status">
        {crunching ? 'GitHub is still crunching this repository’s numbers…' : `${label}…`}
      </p>

      <ol className="rp-steps" aria-label="Steps">
        {REPO_STEPS.map((step) => {
          const done = finished.has(step.id)
          const current = !done && step.id === active
          return (
            <li key={step.id} className={`rp-steps__item${done ? ' is-done' : ''}${current ? ' is-current' : ''}`} aria-current={current ? 'step' : undefined}>
              <span className="rp-steps__mark" aria-hidden="true">
                {done ? <Icon name="check" size={12} /> : null}
              </span>
              <span>{step.label}</span>
              {done && <span className="wr-sr-only"> (done)</span>}
            </li>
          )
        })}
      </ol>

      <p key={captionIndex} className="wr-loading__caption" aria-hidden="true">
        {captions[captionIndex % captions.length]}
      </p>
      {hasToken && tokenSource === 'github' && (
        <p className="wr-loading__boost">
          <span className="wr-boost__badge">
            <Icon name="check" size={12} /> Signed in
          </span>
          Reading public repository data with read-only GitHub access.
        </p>
      )}
      {hasToken && tokenSource === 'pat' && (
        <p className="wr-loading__boost">
          <span className="wr-boost__badge">
            <Icon name="bolt" size={12} /> Boost on
          </span>
          Your token stays in this tab and goes only to GitHub.
        </p>
      )}

      {isRateLimitWait(progress?.message) && (
        <div className="wr-wait" role="status">
          <strong>GitHub asked us to slow down</strong>
          {waitSeconds !== null ? (
            <span>
              Resuming in <span className="wr-wait__count">{formatCountdown(waitSeconds)}</span>. No need to do anything.
            </span>
          ) : (
            <span>{progress?.message}</span>
          )}
        </div>
      )}
      {crunching && (
        <p className="wr-muted">
          GitHub builds a repository’s activity charts on first request, and big repositories take a few seconds. We will keep asking politely.
        </p>
      )}
      {elapsed >= 15 && !crunching && !isRateLimitWait(progress?.message) && (
        <p className="wr-muted">Search requests are paced to stay within GitHub’s limits, so this takes about ten seconds.</p>
      )}
      <p className="wr-muted rp-budget">
        This uses about {REPO_REQUEST_BUDGET.typical} of the {hasToken ? '5,000' : '60'} requests GitHub gives you each hour.
      </p>

      <div className="wr-loading__actions">
        <Button variant="secondary" onClick={onCancel} leadingVisual={<Icon name="x" />}>
          Cancel
        </Button>
      </div>
    </section>
  )
}
