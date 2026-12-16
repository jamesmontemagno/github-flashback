import { useEffect, useMemo, useState } from 'react'
import { Button, Heading } from '@primer/react-brand/esm'
import { formatCountdown } from '../app/fmt.ts'
import { useDocumentTitle, useElapsed, useMatchMedia } from '../app/hooks.ts'
import { parseWaitSeconds, progressFraction } from '../app/wrappedState.ts'
import { Icon } from '../app/components/icons.tsx'
import { RewindCounter } from '../app/components/RewindCounter.tsx'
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
  useDocumentTitle(`Flashing back on ${owner}/${repo}… · GitHub Flashback`)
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
  const scan = progress?.contributorScan
  const offer = scan?.status === 'offered' ? scan : undefined

  useEffect(() => {
    const id = window.setInterval(() => setCaptionIndex((i) => (i + 1) % captions.length), 3600)
    return () => window.clearInterval(id)
  }, [])

  const cells = useMemo(() => Array.from({ length: total }, (_, i) => i), [total])
  const percent = Math.round(fraction * 100)
  const label = progress?.label ?? 'Finding the repository'

  return (
    <section className="wr-loading wr-container fb-kind-scope--repo rp-loading" aria-labelledby="loading-title">
      <span className="wr-loading__who">
        {avatarOk && (
          <img src={`https://github.com/${encodeURIComponent(owner)}.png?size=64`} alt="" width={32} height={32} onError={() => setAvatarOk(false)} />
        )}
        {owner}/{repo} · {year}
      </span>
      <Heading as="h1" size="1" id="loading-title" className="wr-h1 wr-loading__title">
        Flashing back on the repo’s year…
      </Heading>

      <RewindCounter fraction={fraction} year={year} />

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
        {offer ? (offer.retry ? 'The deeper contributor scan was interrupted.' : 'Choose how far to scan for contributors.')
          : scan?.status === 'scanning' ? 'Scanning more commits for contributor profiles…'
          : crunching ? 'GitHub is still crunching this repository’s numbers…' : `${label}…`}
      </p>

      {scan && (
        <div className="wr-count-offer" role="group" aria-labelledby="rp-scan-title" aria-describedby="rp-scan-copy">
          <strong id="rp-scan-title">Look for more contributors</strong>
          <span id="rp-scan-copy">
            {offer?.retry ? 'Retry from the last page, or finish with the standard list.'
              : scan.status === 'finishing' ? 'Finishing the report with the contributors found.'
              : `Look for more contributors in up to 2,000 default-branch commits from ${year}. The list may still be incomplete.`}
          </span>
          <div className="rp-scan__actions">
            <Button type="button" aria-disabled={!offer || undefined} onClick={() => offer?.choose(true)}>
              Find more contributors
            </Button>
            <Button type="button" variant="secondary" aria-disabled={!offer || undefined} onClick={() => offer?.choose(false)}>
              Continue with current list
            </Button>
          </div>
        </div>
      )}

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
      {elapsed >= 15 && !scan && !crunching && !isRateLimitWait(progress?.message) && (
        <p className="wr-muted">Search requests are paced to stay within GitHub’s limits, so this takes about ten seconds.</p>
      )}
      <p className="wr-muted rp-budget">
        This uses about {hasToken ? REPO_REQUEST_BUDGET.authenticatedTypical : REPO_REQUEST_BUDGET.typical} of the {hasToken ? '5,000' : '60'} requests GitHub gives you each hour.
        {' '}Lifetime star history may use extra requests if there’s room.
      </p>

      <div className="wr-loading__actions">
        <Button variant="secondary" onClick={onCancel} leadingVisual={<Icon name="x" />}>
          Cancel
        </Button>
      </div>
    </section>
  )
}
