import { Button, Heading, Text } from '@primer/react-brand/esm'
import { Invertocat } from '../app/components/Logo.tsx'
import { getIncludePrivate, useHasBoostToken, useTokenLogin, useTokenSource } from '../boost/tokenStore.ts'
import { requestUnwrap } from '../app/unwrapRequest.ts'
import { isSignInEnabled } from './config.ts'
import { beginSignIn, signOut, useSignInStatus } from './session.ts'
import './auth.css'

/** The "Sign in with GitHub" call to action, its progress, and errors. */
export function SignInPanel({ onDemo, returnHash, compact = false }: { onDemo?: () => void; returnHash?: string; compact?: boolean }) {
  const status = useSignInStatus()
  const busy = status.kind === 'working' || status.kind === 'redirecting'
  return (
    <div className="wr-signin">
      <div className="wr-signin__actions">
        <Button
          type="button"
          className="wr-signin__button"
          size="medium"
          variant="primary"
          leadingVisual={<Invertocat size={20} />}
          onClick={() => void beginSignIn(returnHash)}
          disabled={busy}
          aria-describedby="wr-signin-status"
        >
          {status.kind === 'working' ? 'Signing you in…' : status.kind === 'redirecting' ? 'Opening GitHub…' : 'Sign in with GitHub'}
        </Button>
        {onDemo && (
          <Button type="button" size="medium" variant="secondary" onClick={onDemo}>
            See a demo
          </Button>
        )}
      </div>
      <p id="wr-signin-status" className={`wr-signin__status ${compact && status.kind !== 'error' ? 'wr-sr-only' : ''} ${status.kind === 'error' ? 'is-error' : ''}`} role="status" aria-live="polite">
        {status.kind === 'error'
          ? status.message
          : 'Read-only access. Your sign-in stays in this tab and is forgotten when you close it.'}
      </p>
    </div>
  )
}

/** Header account control: who is signed in, or a sign-in button. Renders nothing when sign-in is not configured. */
export function AccountControl() {
  const holding = useHasBoostToken()
  const login = useTokenLogin()
  const source = useTokenSource()
  const status = useSignInStatus()
  if (!isSignInEnabled()) return null
  if (holding && source === 'github' && login) {
    return (
      <div className="wr-account">
        <a
          className="wr-account__who"
          href={`#/u/${encodeURIComponent(login)}`}
          aria-label={`Flash back on @${login}`}
          title={`Flash back on @${login}`}
          onClick={(event) => {
            if (getIncludePrivate() || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
            // Private data is off: go through the landing page so the power-ups can offer it first.
            event.preventDefault()
            requestUnwrap(login)
            if (window.location.hash !== '#/' && window.location.hash !== '') window.location.hash = '#/'
          }}
        >
          <img className="wr-account__avatar" src={`https://github.com/${encodeURIComponent(login)}.png?size=64`} alt="" width={28} height={28} />
          <span className="wr-account__login">@{login}</span>
        </a>
        <button type="button" className="wr-link-button wr-account__out" onClick={() => signOut()}>
          Sign out
        </button>
      </div>
    )
  }
  if (holding) return null
  return (
    <Button
      type="button"
      className="wr-account__in"
      size="small"
      variant="secondary"
      leadingVisual={<Invertocat size={16} />}
      aria-label={status.kind === 'working' ? 'Signing in' : 'Sign in with GitHub'}
      onClick={() => void beginSignIn()}
      disabled={status.kind === 'working' || status.kind === 'redirecting'}
    >
      <span className="wr-account__label">{status.kind === 'working' ? 'Signing in…' : 'Sign in'}</span>
    </Button>
  )
}

/** Shown instead of a screen that needs GitHub access when the visitor has not signed in yet. */
export function SignInGate({ title, onDemo }: { title: string; onDemo: () => void }) {
  return (
    <section className="wr-section wr-signin-gate" aria-labelledby="signin-gate-title">
      <div className="wr-container wr-signin-gate__inner">
        <Heading as="h1" size="2" id="signin-gate-title">
          {title}
        </Heading>
        <Text as="p" size="200" variant="muted">
          Sign in with GitHub so Flashback can read your stats with your own rate limit and the extra details public data
          cannot show. It only asks for read access, and you can still flash back on anyone once you are in.
        </Text>
        <SignInPanel onDemo={onDemo} />
      </div>
    </section>
  )
}
