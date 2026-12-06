import { useEffect, useState } from 'react'
import { Button } from '@primer/react-brand/esm'
import { type Navigate } from '../app/router.ts'
import { formatClock, formatCountdown } from '../app/fmt.ts'
import { useCountdown, useDocumentTitle } from '../app/hooks.ts'
import { Icon } from '../app/components/icons.tsx'
import { StatusPanel } from '../app/components/StatusPanel.tsx'
import { BoostDisclosure } from '../boost/BoostDisclosure.tsx'
import { clearBoostToken, getTokenSource } from '../boost/tokenStore.ts'
import { isSignInEnabled } from '../auth/config.ts'
import { beginSignIn } from '../auth/session.ts'
import { REPO_REQUEST_BUDGET } from './collect.ts'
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
      return <RepoInvalidToken />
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
  const signInMode = isSignInEnabled()
  return (
    <StatusPanel
      glyph="hourglass"
      role="alert"
      eyebrow="Rate limit reached"
      title="GitHub needs a breather."
      // Saving a PAT here changes the report key, so the report starts again straight away with the higher limit.
      footer={authenticated || signInMode ? undefined : <BoostDisclosure variant="repo" />}
      actions={
        <>
          <Button variant={ready || remaining === null ? 'primary' : 'secondary'} onClick={onRetry} leadingVisual={<Icon name="refresh" />}>
            {ready ? 'Try again now' : 'Try again'}
          </Button>
          {authenticated && !signInMode && (
            <Button variant="secondary" onClick={clearBoostToken}>
              Try without a token
            </Button>
          )}
          <DemoButton navigate={navigate} year={year} />
        </>
      }
    >
      {authenticated && signInMode ? (
        <p>
          GitHub allows <strong>5,000 requests an hour</strong> per signed-in account, and yours is used up.
        </p>
      ) : authenticated ? (
        <p>
          GitHub allows <strong>5,000 requests an hour</strong> per token, and this token’s allowance is used up.
        </p>
      ) : (
        <p>
          {signInMode ? 'Without signing in' : 'Without a token'}, GitHub allows <strong>60 requests an hour</strong> from one network, and a repository report needs about{' '}
          {REPO_REQUEST_BUDGET.typical} of them.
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
      {!authenticated &&
        (signInMode ? (
          <small>
            Signing in with GitHub raises the limit to 5,000 requests an hour.{' '}
            <button type="button" className="wr-link-button" onClick={() => void beginSignIn(window.location.hash)}>
              Sign in with GitHub
            </button>
          </small>
        ) : (
          <small>Or add a PAT below to carry on now: the report starts again as soon as it is saved.</small>
        ))}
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

function RepoInvalidToken() {
  const signInMode = isSignInEnabled() || getTokenSource() === 'github'
  useDocumentTitle(signInMode ? 'Sign-in expired · GitHub Wrapped' : 'Token problem · GitHub Wrapped')
  const [openRequest, setOpenRequest] = useState(0)
  if (signInMode) {
    return (
      <StatusPanel
        glyph="bang"
        role="alert"
        eyebrow="Signed out"
        title="Your GitHub sign-in has expired."
        actions={
          <Button variant="primary" onClick={() => void beginSignIn(window.location.hash)}>
            Sign in again
          </Button>
        }
      >
        <p>GitHub sign-ins last about eight hours, or the access was revoked. Sign in again to pick up where you left off.</p>
      </StatusPanel>
    )
  }
  return (
    <StatusPanel
      glyph="bang"
      role="alert"
      eyebrow="Token not accepted"
      title="GitHub did not accept that token."
      // Either choice changes the report key, so the report starts again on its own.
      footer={<BoostDisclosure variant="repo" rejected openRequest={openRequest} />}
      actions={
        <>
          <Button variant="primary" onClick={clearBoostToken}>
            Try without a token
          </Button>
          <Button variant="secondary" onClick={() => setOpenRequest((n) => n + 1)} leadingVisual={<Icon name="bolt" />}>
            Paste a new PAT
          </Button>
        </>
      }
    >
      <p>It may have expired, been revoked, or been copied with a character missing. Repository Wrapped works fine without a token, using public data only.</p>
      <small>The token was only ever held in this tab, and nothing was saved anywhere.</small>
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
