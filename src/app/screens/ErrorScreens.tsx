import { useEffect } from 'react'
import { Button } from '@primer/react-brand/esm'
import type { Navigate } from '../router.ts'
import { formatClock, formatCountdown } from '../fmt.ts'
import { useCountdown, useDocumentTitle } from '../hooks.ts'
import { Icon } from '../components/icons.tsx'
import { StatusPanel } from '../components/StatusPanel.tsx'
import { UsernameForm } from '../components/UsernameForm.tsx'
import { clearBoostToken, getTokenSource, requestTokenPanel } from '../../boost/tokenStore.ts'
import { beginSignIn } from '../../auth/session.ts'
import { isSignInEnabled } from '../../auth/config.ts'
import type { ErrorInfo } from '../wrappedState.ts'

interface ScreenProps {
  error: ErrorInfo
  username: string
  year: number
  navigate: Navigate
  onRetry: () => void
}

export function ErrorScreen(props: ScreenProps) {
  switch (props.error.kind) {
    case 'not-found':
      return <UserNotFound {...props} />
    case 'unsupported':
      return <UnsupportedAccount {...props} />
    case 'rate-limit':
      return <RateLimited {...props} />
    case 'network':
      return <NetworkProblem {...props} />
    case 'invalid-token':
      return <InvalidToken {...props} />
    default:
      return <GenericError {...props} />
  }
}

function DemoButton({ navigate }: { navigate: Navigate }) {
  return (
    <Button variant="secondary" onClick={() => navigate({ name: 'demo', variant: 'heavy' })} leadingVisual={<Icon name="play" />}>
      See a demo
    </Button>
  )
}

export function UserNotFound({ username, year, navigate }: ScreenProps) {
  useDocumentTitle(`@${username} not found · GitHub Wrapped`)
  return (
    <StatusPanel
      glyph="question"
      role="alert"
      eyebrow="Profile not found"
      title={`We couldn’t find @${username}.`}
      actions={
        <>
          <UsernameForm
            initialYear={year}
            onSubmit={(next, y) => navigate({ name: 'results', username: next, year: y })}
          />
        </>
      }
    >
      <p>
        Check the spelling, or paste a link to their profile. GitHub usernames use letters, numbers and single hyphens.
      </p>
    </StatusPanel>
  )
}

export function UnsupportedAccount({ error, username, navigate }: ScreenProps) {
  const type = error.accountType ?? 'Organization'
  useDocumentTitle(`@${username} is an ${type.toLowerCase()} · GitHub Wrapped`)
  return (
    <StatusPanel
      glyph="building"
      role="alert"
      eyebrow={`${type} account`}
      title={`@${username} is ${type === 'Organization' ? 'an organization' : `a ${type.toLowerCase()}`}.`}
      actions={
        <>
          <Button variant="primary" onClick={() => navigate({ name: 'landing' })} trailingVisual={<Icon name="arrow-right" />}>
            Try a personal account
          </Button>
          <DemoButton navigate={navigate} />
        </>
      }
    >
      <p>
        Wrapped tells a <strong>personal</strong> story: commits, reviews and streaks. Organizations do not have those, but
        the people who work there do.
      </p>
    </StatusPanel>
  )
}

export function RateLimited({ error, username, onRetry, navigate }: ScreenProps) {
  useDocumentTitle('GitHub needs a breather · GitHub Wrapped')
  const remaining = useCountdown(error.resetAt ?? null)
  const ready = remaining !== null && remaining <= 0
  const authenticated = error.authenticated === true
  const signInMode = isSignInEnabled()
  const signedIn = authenticated && (getTokenSource() === 'github' || isSignInEnabled())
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
          {authenticated && !signInMode && (
            <Button variant="secondary" onClick={clearBoostToken}>
              Try without a token
            </Button>
          )}
          <DemoButton navigate={navigate} />
        </>
      }
    >
      {signedIn ? (
        <p>
          GitHub allows <strong>5,000 requests an hour</strong> per signed-in account, and yours has been used up
          {username ? ` getting @${username}’s year` : ''}.
        </p>
      ) : authenticated ? (
        <p>
          GitHub allows <strong>5,000 requests an hour</strong> per token, and your token’s allowance has been used up
          {username ? ` getting @${username}’s year` : ''}.
        </p>
      ) : (
        <p>
          {signInMode ? 'Without signing in' : 'Without a token'}, GitHub allows <strong>60 requests an hour</strong>{' '}
          from one network, and we have used them up{username ? ` getting @${username}’s year` : ''}.
        </p>
      )}
      {error.resetAt ? (
        <p>
          {ready ? (
            <strong>The limit has reset, so you are good to go.</strong>
          ) : (
            <>
              You can try again in <strong aria-live="off">{formatCountdown(remaining ?? 0)}</strong> (around{' '}
              {formatClock(error.resetAt)}).
            </>
          )}
        </p>
      ) : (
        <p>GitHub did not say exactly when, but it usually resets within the hour.</p>
      )}
      {!authenticated &&
        (signInMode ? (
          <small>
            Signing in with GitHub raises your limit to 5,000 requests an hour, on your own account’s allowance.{' '}
            <button type="button" className="wr-link-button" onClick={() => void beginSignIn(window.location.hash)}>
              Sign in with GitHub
            </button>
          </small>
        ) : (
          <small>
            A PAT raises your limit to 5,000 requests an hour. That allowance belongs to the token’s owner, not to anyone
            else.{' '}
            <button
              type="button"
              className="wr-link-button"
              onClick={() => {
                requestTokenPanel()
                navigate({ name: 'landing' })
              }}
            >
              Add a PAT
            </button>
          </small>
        ))}
    </StatusPanel>
  )
}

export function NetworkProblem({ onRetry, navigate }: ScreenProps) {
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
          <Button variant="secondary" onClick={() => navigate({ name: 'landing' })}>
            Back to start
          </Button>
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

export function InvalidToken({ navigate }: ScreenProps) {
  useDocumentTitle(isSignInEnabled() ? 'Sign-in expired · GitHub Wrapped' : 'Token problem · GitHub Wrapped')
  if (getTokenSource() === 'github' || isSignInEnabled()) {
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
      <p>
        It may have expired, been revoked, or been copied with a character missing. Wrapped works fine without a token
        too, using public data only.
      </p>
      <small>Either choice forgets that token. It was only ever held in this tab, and nothing was saved anywhere.</small>
    </StatusPanel>
  )
}

export function GenericError({ error, onRetry, navigate }: ScreenProps) {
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
          <Button variant="secondary" onClick={() => navigate({ name: 'landing' })}>
            Back to start
          </Button>
        </>
      }
    >
      <p>We hit a snag while building your Wrapped. Trying again usually does the trick.</p>
      {error.message && <small>Details: {error.message}</small>}
    </StatusPanel>
  )
}
