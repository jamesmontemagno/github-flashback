import { useState } from 'react'
import { Button } from '@primer/react-brand/esm'
import { Icon } from '../app/components/icons.tsx'
import { formatClock, formatCountdown, formatInt } from '../app/fmt.ts'
import { useCountdown } from '../app/hooks.ts'
import { progressFraction } from '../app/wrappedState.ts'
import { BoostDisclosure } from '../boost/BoostDisclosure.tsx'
import { clearBoostToken, useHasBoostToken } from '../boost/tokenStore.ts'
import { isSignInEnabled } from '../auth/config.ts'
import { beginSignIn } from '../auth/session.ts'
import { estimateSeconds } from './budget.ts'
import { sideErrorCopy } from './errorCopy.ts'
import { compareProgressLabel } from './loader.ts'
import type { Side } from './rows.ts'
import type { CompareData, SideState } from './useCompareData.ts'

export interface CompareProgressProps {
  data: CompareData
  logins: { a: string; b: string }
  onEdit: () => void
}

const SIDES: readonly Side[] = ['a', 'b']

function Avatar({ login, url }: { login: string; url: string | undefined }) {
  return url ? (
    <img className="wr-cmp-face" src={url} alt="" width={48} height={48} referrerPolicy="no-referrer" />
  ) : (
    <span className="wr-cmp-face wr-cmp-face--mono" aria-hidden="true">
      {login.slice(0, 1).toUpperCase()}
    </span>
  )
}

function statusLine(state: SideState): string {
  switch (state.status) {
    case 'queued':
      return 'Up next'
    case 'loading':
      return state.progress?.message ?? compareProgressLabel(state.progress)
    case 'ready': {
      const total = state.stats?.totals.contributions
      return total && total.provenance !== 'unavailable' ? `Ready · ${formatInt(total.value)} contributions` : 'Ready'
    }
    default:
      return ''
  }
}

interface SideRowProps {
  side: Side
  login: string
  state: SideState
  canRetry: boolean
  holding: boolean
  onRetry: () => void
  onEdit: () => void
  onAskToken: () => void
  onDropToken: () => void
}

function SideRow({ side, login, state, canRetry, holding, onRetry, onEdit, onAskToken, onDropToken }: SideRowProps) {
  const profile = state.stats?.profile
  const fraction = state.status === 'ready' ? 1 : state.status === 'loading' ? progressFraction(state.progress) : 0
  const reset = state.error?.kind === 'rate-limit' ? (state.error.resetAt ?? null) : null
  const countdown = useCountdown(reset)
  const copy = state.error ? sideErrorCopy(state.error, login) : null
  // Once the rejected token is gone (or a fresh one is in), a plain retry is the right move again.
  const check = copy?.tokenAction === 'check' && holding
  const add = copy?.tokenAction === 'add' && !holding
  const signIn = copy?.tokenAction === 'signin'
  return (
    <li className={`wr-cmp-load__row wr-cmp-load__row--${state.status}`} data-side={side}>
      <Avatar login={login} url={profile?.avatarUrl || undefined} />
      <div className="wr-cmp-load__main">
        <p className="wr-cmp-load__who">
          <strong>{profile?.name || `@${login}`}</strong>
          {profile?.name && <span className="wr-muted">@{login}</span>}
        </p>
        {copy ? (
          <div className="wr-cmp-load__error" role="alert">
            <p className="wr-cmp-load__error-title">{copy.title}</p>
            <p className="wr-cmp-load__error-body">
              {copy.body}
              {countdown !== null && countdown > 0 ? ` That is about ${formatCountdown(countdown)} from now.` : ''}
            </p>
            <div className="wr-cmp-load__error-actions">
              {check ? (
                <>
                  <Button type="button" variant="secondary" size="small" onClick={onDropToken} disabled={!canRetry}>
                    Try without a token
                  </Button>
                  <Button type="button" variant="secondary" size="small" onClick={onAskToken} leadingVisual={<Icon name="bolt" size={14} />}>
                    Paste a new PAT
                  </Button>
                </>
              ) : (
                copy.canRetry && (
                  <Button type="button" variant="secondary" size="small" onClick={onRetry} disabled={!canRetry} leadingVisual={<Icon name="refresh" size={14} />}>
                    Try @{login} again
                  </Button>
                )
              )}
              {add && (
                <Button type="button" variant="secondary" size="small" onClick={onAskToken} leadingVisual={<Icon name="bolt" size={14} />}>
                  Add a PAT
                </Button>
              )}
              {signIn && (
                <Button type="button" variant="secondary" size="small" onClick={() => void beginSignIn(window.location.hash)}>
                  {state.error?.kind === 'invalid-token' ? 'Sign in again' : 'Sign in with GitHub'}
                </Button>
              )}
              {copy.canEdit && (
                <Button type="button" variant="secondary" size="small" onClick={onEdit}>
                  Edit usernames
                </Button>
              )}
            </div>
          </div>
        ) : (
          <>
            <div
              className="wr-cmp-load__bar"
              role="progressbar"
              aria-label={`Loading @${login}`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(fraction * 100)}
            >
              <span style={{ width: `${Math.round(fraction * 100)}%` }} />
            </div>
            <p className="wr-cmp-load__status">
              {state.status === 'ready' && <Icon name="check" size={14} />}
              {statusLine(state)}
            </p>
          </>
        )}
      </div>
    </li>
  )
}

function BudgetNotice({ data, onEdit, onAskToken }: { data: CompareData; onEdit: () => void; onAskToken: () => void }) {
  const budget = data.budget
  const countdown = useCountdown(budget?.resetAt ?? null)
  if (!budget) return null
  const profiles = budget.uncached === 1 ? 'profile' : 'profiles'
  const signIn = isSignInEnabled()
  return (
    <div className="wr-cmp-budget" role="status">
      <p className="wr-cmp-budget__title">
        <Icon name="clock" size={18} /> A quick heads-up before we start
      </p>
      <p>
        GitHub lets anonymous visitors make 60 requests an hour, and loading {budget.uncached} new {profiles} takes about {budget.needed} of them. There are{' '}
        <strong>{formatInt(budget.remaining)}</strong> left right now
        {budget.resetAt ? (
          <>
            , and the count refills at <strong>{formatClock(budget.resetAt)}</strong>
            {countdown !== null && countdown > 0 ? ` (in ${formatCountdown(countdown)})` : ''}
          </>
        ) : null}
        . {signIn ? 'Signing in with GitHub lifts the limit to 5,000 an hour.' : 'A PAT lifts the limit to 5,000 an hour.'}
      </p>
      <div className="wr-cmp-budget__actions">
        <Button type="button" variant="primary" onClick={data.recheck} leadingVisual={<Icon name="refresh" size={16} />}>
          Check again
        </Button>
        {signIn ? (
          <Button type="button" variant="secondary" onClick={() => void beginSignIn(window.location.hash)}>
            Sign in with GitHub
          </Button>
        ) : (
          <Button type="button" variant="secondary" onClick={onAskToken} leadingVisual={<Icon name="bolt" size={16} />}>
            Add a PAT
          </Button>
        )}
        <Button type="button" variant="secondary" onClick={data.proceedAnyway}>
          Try anyway
        </Button>
        <Button type="button" variant="subtle" onClick={onEdit}>
          Edit usernames
        </Button>
      </div>
    </div>
  )
}

/** Plain-language summary for screen readers; it changes only when a side changes status, not on every progress tick. */
function progressAnnouncement(data: CompareData, logins: { a: string; b: string }): string {
  if (data.phase === 'checking') return 'Checking GitHub’s request budget.'
  if (data.phase === 'blocked') return 'GitHub’s request budget is running low. Choose how to continue.'
  return SIDES.map((side) => {
    const state = data.sides[side]
    const who = `@${logins[side]}`
    switch (state.status) {
      case 'ready':
        return `${who} is ready.`
      case 'loading':
        return `Loading ${who}.`
      case 'error':
        return `${who} could not be loaded.`
      default:
        return `${who} is up next.`
    }
  }).join(' ')
}

export function CompareProgress({ data, logins, onEdit }: CompareProgressProps) {
  const idle = data.phase === 'loading' || data.phase === 'done'
  const waitSeconds = estimateSeconds(data.uncached, data.authenticated)
  const holding = useHasBoostToken()
  const [tokenRequest, setTokenRequest] = useState(0)
  const [offered, setOffered] = useState(false)
  const rejected = SIDES.some((side) => data.sides[side].error?.kind === 'invalid-token')
  const limited =
    (data.phase === 'blocked' && !data.authenticated) ||
    SIDES.some((side) => {
      const error = data.sides[side].error
      return error?.kind === 'rate-limit' && !error.authenticated
    })
  // Stays put once shown, so saving a PAT (which clears the errors that brought it here) keeps focus in place.
  if ((rejected || limited || tokenRequest > 0) && !offered) setOffered(true)
  const askToken = () => setTokenRequest((n) => n + 1)
  const dropToken = () => {
    clearBoostToken()
    data.retryFailed()
  }
  const tokenSaved = () => {
    if (data.phase === 'blocked') data.recheck()
    else data.retryFailed()
  }
  const tokenForgotten = () => {
    if (data.phase !== 'blocked') data.retryFailed()
  }
  return (
    <div className="wr-cmp-load">
      <p className="wr-sr-only" role="status" aria-live="polite">
        {progressAnnouncement(data, logins)}
      </p>
      {data.phase === 'checking' && (
        <p className="wr-cmp-load__checking">
          <span className="wr-cmp-spinner" aria-hidden="true" />
          Checking GitHub’s request budget…
        </p>
      )}
      {data.phase === 'blocked' && <BudgetNotice data={data} onEdit={onEdit} onAskToken={askToken} />}
      {(idle || data.phase === 'blocked') && (
        <ul className="wr-cmp-load__rows" aria-label="Loading progress">
          {SIDES.map((side) => (
            <SideRow
              key={side}
              side={side}
              login={logins[side]}
              state={data.sides[side]}
              canRetry={data.phase === 'done'}
              holding={holding}
              onRetry={() => data.retrySide(side)}
              onEdit={onEdit}
              onAskToken={askToken}
              onDropToken={dropToken}
            />
          ))}
        </ul>
      )}
      {offered && (
        <div className="wr-cmp-load__token">
          <BoostDisclosure
            variant="compare"
            rejected={rejected && holding}
            openRequest={tokenRequest}
            onSaved={tokenSaved}
            onForgotten={tokenForgotten}
          />
        </div>
      )}
      {data.phase === 'loading' && waitSeconds > 0 && (
        <p className="wr-cmp-load__note wr-muted">
          New profiles take about a minute each, because GitHub limits how fast we can read them. Anyone loaded before comes back instantly.
        </p>
      )}
    </div>
  )
}
