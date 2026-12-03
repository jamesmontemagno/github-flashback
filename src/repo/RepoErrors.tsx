import { useEffect } from 'react'
import { Button } from '@primer/react-brand/esm'
import { type Navigate } from '../app/router.ts'
import { formatClock, formatCountdown } from '../app/fmt.ts'
import { useCountdown, useDocumentTitle } from '../app/hooks.ts'
import { Icon } from '../app/components/icons.tsx'
import { StatusPanel } from '../app/components/StatusPanel.tsx'
import { clearBoostToken, requestTokenPanel } from '../boost/tokenStore.ts'
import { DEMO_OWNER, DEMO_REPO } from './demo.ts'
import type { RepoErrorInfo } from './errors.ts'
import { RepoForm } from './RepoForm.tsx'

interface RepoErrorProps {
  error: RepoErrorInfo
  slug: string
  year: number
  navigate: Navigate
  onRetry: () => void
}

const toRepo = (owner: string, repo: string, year: number) => ({ name: 'repo' as const, owner, repo, year })

function DemoButton({ navigate, year }: { navigate: Navigate; year: number }) {
  return (
    <Button variant="secondary" onClick={() => navigate({ ...toRepo(DEMO_OWNER, DEMO_REPO, year), demo: true })} leadingVisual={<Icon name="play" />}>
      Try the demo
    </Button>
  )
}

export function RepoError(props: RepoErrorProps) {
  switch (props.error.kind) {
    case 'not-found':
      return <RepoNotFound {...props} />
    case 'unsupported':
      return <RepoBlocked {...props} />
    case 'rate-limit':
      return <RepoRateLimited {...props} />
    case 'network':
      return <RepoNetwork {...props} />
    case 'invalid-token':
      return <RepoInvalidToken {...props} />
    default:
      return <RepoGeneric {...props} />
  }
}

function RepoNotFound({ slug, year, navigate }: RepoErrorProps) {
  useDocumentTitle(`${slug} not found · GitHub Wrapped`)
  return (
    <StatusPanel
      glyph="question"
      role="alert"
      eyebrow="Repository not found"
      title={`We couldn’t find ${slug}.`}
      actions={<RepoForm initialYear={year} onSubmit={(o, r, y) => navigate(toRepo(o, r, y))} onDemo={(y) => navigate({ ...toRepo(DEMO_OWNER, DEMO_REPO, y), demo: true })} />}
    >
      <p>
        Check the spelling, or paste a link to the repository. If it is <strong>private</strong>, GitHub answers exactly like it does for a repository that does not exist, and
        Repository Wrapped only reads public data. Your own private work is never read here.
      </p>
    </StatusPanel>
  )
}

function RepoBlocked({ slug, navigate, year }: RepoErrorProps) {
  useDocumentTitle(`${slug} is unavailable · GitHub Wrapped`)
  return (
    <StatusPanel
      glyph="building"
      role="alert"
      eyebrow="Unavailable"
      title={`${slug} can’t be shown.`}
      actions={
        <>
          <Button variant="primary" onClick={() => navigate({ name: 'repo', year })} trailingVisual={<Icon name="arrow-right" />}>
            Try another repository
          </Button>
          <DemoButton navigate={navigate} year={year} />
        </>
      }
    >
      <p>GitHub has blocked access to this repository for legal reasons, so there is nothing we can read.</p>
    </StatusPanel>
  )
}

function RepoRateLimited({ error, onRetry, navigate, year }: RepoErrorProps) {
  useDocumentTitle('GitHub needs a breather · GitHub Wrapped')
  const remaining = useCountdown(error.resetAt ?? null)
  const ready = remaining !== null && remaining <= 0
  const authenticated = error.authenticated === true
  return (
    <StatusPanel
      glyph="hourglass"
      role="alert"
      eyebrow="Rate limit reached"
      title="GitHub needs a breather."
      actions={
        <>
          <Button variant={ready || remaining === null ? 'primary' : 'secondary'} onClick={onRetry} leadingVisual={<Icon name="refresh" />}>
            {ready ? 'Try again now' : 'Try again'}
          </Button>
          {authenticated && (
            <Button variant="secondary" onClick={clearBoostToken}>
              Try without a token
            </Button>
          )}
          <DemoButton navigate={navigate} year={year} />
        </>
      }
    >
      {authenticated ? (
        <p>
          GitHub allows <strong>5,000 requests an hour</strong> per token, and this token’s allowance is used up.
        </p>
      ) : (
        <p>
          Without a token, GitHub allows <strong>60 requests an hour</strong> from one network, and a repository report needs about 15 of them.
        </p>
      )}
      {error.resetAt ? (
        <p>
          {ready ? (
            <strong>The limit has reset, so you are good to go.</strong>
          ) : (
            <>
              You can try again in <strong aria-live="off">{formatCountdown(remaining ?? 0)}</strong> (around {formatClock(error.resetAt)}).
            </>
          )}
        </p>
      ) : (
        <p>GitHub did not say exactly when, but it usually resets within the hour.</p>
      )}
      {!authenticated && (
        <small>
          A read-only token raises your limit to 5,000 an hour. That allowance belongs to the token’s owner, not to anyone else.{' '}
          <button
            type="button"
            className="wr-link-button"
            onClick={() => {
              requestTokenPanel()
              navigate({ name: 'landing' })
            }}
          >
            Add a token
          </button>
        </small>
      )}
    </StatusPanel>
  )
}

function RepoNetwork({ onRetry, navigate, year }: RepoErrorProps) {
  useDocumentTitle('Connection problem · GitHub Wrapped')
  useEffect(() => {
    const retryWhenBack = () => onRetry()
    window.addEventListener('online', retryWhenBack)
    return () => window.removeEventListener('online', retryWhenBack)
  }, [onRetry])
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false
  return (
    <StatusPanel
      glyph="cross"
      role="alert"
      eyebrow={offline ? 'You are offline' : 'Connection problem'}
      title="We can’t reach GitHub."
      actions={
        <>
          <Button variant="primary" onClick={onRetry} leadingVisual={<Icon name="refresh" />}>
            Try again
          </Button>
          <DemoButton navigate={navigate} year={year} />
        </>
      }
    >
      <p>
        {offline
          ? 'Your device looks offline. We will try again automatically as soon as you are back online.'
          : 'The request did not make it there and back. Check your connection (or any VPN or ad blocker), then try again.'}
      </p>
    </StatusPanel>
  )
}

function RepoInvalidToken({ navigate }: RepoErrorProps) {
  useDocumentTitle('Token problem · GitHub Wrapped')
  return (
    <StatusPanel
      glyph="bang"
      role="alert"
      eyebrow="Token not accepted"
      title="GitHub did not accept that token."
      actions={
        <>
          <Button variant="primary" onClick={clearBoostToken}>
            Try without a token
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              requestTokenPanel({ forget: true })
              navigate({ name: 'landing' })
            }}
          >
            Check your token
          </Button>
        </>
      }
    >
      <p>It may have expired, been revoked, or been copied with a character missing. Repository Wrapped works fine without a token, using public data only.</p>
      <small>Either choice forgets that token. It was only ever held in this tab, and nothing was saved anywhere.</small>
    </StatusPanel>
  )
}

function RepoGeneric({ error, onRetry, navigate, year }: RepoErrorProps) {
  useDocumentTitle('Something went sideways · GitHub Wrapped')
  return (
    <StatusPanel
      glyph="bang"
      role="alert"
      eyebrow="Unexpected error"
      title="Something went sideways."
      actions={
        <>
          <Button variant="primary" onClick={onRetry} leadingVisual={<Icon name="refresh" />}>
            Try again
          </Button>
          <Button variant="secondary" onClick={() => navigate({ name: 'repo', year })}>
            Pick another repository
          </Button>
        </>
      }
    >
      <p>We hit a snag while building this report. Trying again usually does the trick.</p>
      {error.message && <small>Details: {error.message}</small>}
    </StatusPanel>
  )
}
