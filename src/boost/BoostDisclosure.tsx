import { useEffect, useId, useRef, useState } from 'react'
import { Icon } from '../app/components/icons.tsx'
import { TokenPanel } from './TokenPanel.tsx'
import { isPatEntryVisible } from '../auth/config.ts'
import { clearBoostToken, peekTokenPanelRequest, takeTokenPanelRequest, useHasBoostToken } from './tokenStore.ts'
import './boost.css'

/**
 * Where the disclosure sits. The landing page sells the extra stats; Compare and Repository Wrapped sell the higher
 * rate limit, since a token only adds Boost stats for its own owner.
 */
export type BoostVariant = 'landing' | 'compare' | 'repo'

export interface BoostDisclosureProps {
  /** Bump to open the panel and move focus into the token field. */
  openRequest?: number
  variant?: BoostVariant
  /** Starts expanded (e.g. on an error screen where a token is the fix). */
  defaultOpen?: boolean
  /** Called right after a token was added or replaced. */
  onSaved?: () => void
  /** Called right after the token was forgotten. */
  onForgotten?: () => void
  /** GitHub just turned the held token down: say so instead of "on", and offer to replace or forget it. */
  rejected?: boolean
}

function Copy({ variant, holding, rejected }: { variant: BoostVariant; holding: boolean; rejected: boolean }) {
  if (holding && rejected) {
    return (
      <span className="wr-boostbar__copy">
        <strong>GitHub did not accept this PAT.</strong>
        <span>Paste a new one, or forget it to carry on without one. It only ever lived in this tab.</span>
      </span>
    )
  }
  if (holding) {
    return variant === 'landing' ? (
      <>
        <strong>Boost is on.</strong> Exact numbers for your own profile. The token stays in this tab.
      </>
    ) : (
      <>
        <strong>Your PAT is on.</strong> GitHub allows 5,000 requests an hour with it. It stays in this tab.
      </>
    )
  }
  const [title, detail] =
    variant === 'compare'
      ? [
          'Add a GitHub PAT for faster comparisons.',
          'GitHub allows 60 requests an hour without one and 5,000 with one, so new profiles load with fewer pauses. Comparisons always use public data for both profiles.',
        ]
      : variant === 'repo'
        ? [
            'Add a GitHub PAT for a higher limit.',
            'GitHub allows 60 requests an hour without one and 5,000 with one. Reports still read public repositories only.',
          ]
        : [
            'Add a GitHub PAT for more stats.',
            'Exact calendar, PR and review details, discussions, reactions, and eligible Copilot usage. Private contributions stay off unless you opt in.',
          ]
  return (
    <span className="wr-boostbar__copy">
      <strong>{title}</strong>
      <span>{detail}</span>
    </span>
  )
}

/**
 * Optional token entry: a quiet one-line invitation that opens the token panel. On the landing page another screen
 * can ask for it to open (and for a rejected token to be dropped) via `requestTokenPanel`. Hidden while
 * "Sign in with GitHub" replaces it (see `isPatEntryVisible`).
 */
export function BoostDisclosure(props: BoostDisclosureProps) {
  return isPatEntryVisible() ? <TokenDisclosure {...props} /> : null
}

function TokenDisclosure({
  openRequest = 0,
  variant = 'landing',
  defaultOpen = false,
  onSaved,
  onForgotten,
  rejected = false,
}: BoostDisclosureProps) {
  const panelId = `${useId()}-boost-panel`
  const holding = useHasBoostToken()
  const on = holding && !rejected
  const landing = variant === 'landing'
  const [request] = useState(() => (landing ? peekTokenPanelRequest() : null))
  const [open, setOpen] = useState(defaultOpen || request !== null || openRequest > 0)
  const [seenOpenRequest, setSeenOpenRequest] = useState(openRequest)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const toggleRef = useRef<HTMLButtonElement | null>(null)
  if (openRequest !== seenOpenRequest) {
    setSeenOpenRequest(openRequest)
    setOpen(true)
  }

  useEffect(() => {
    if (!landing) return
    const pending = takeTokenPanelRequest()
    if (pending?.forget) clearBoostToken()
    if (request) inputRef.current?.focus()
  }, [landing, request])

  useEffect(() => {
    if (openRequest > 0) inputRef.current?.focus()
  }, [openRequest])

  const forget = () => {
    clearBoostToken()
    toggleRef.current?.focus()
    onForgotten?.()
  }

  return (
    <div className={`wr-boostbar wr-boostbar--${variant} ${on ? 'is-on' : ''}`}>
      <div className="wr-boostbar__head">
        <button
          ref={toggleRef}
          type="button"
          className="wr-boostbar__toggle"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((o) => !o)}
        >
          <span className="wr-boostbar__icon" aria-hidden="true">
            <Icon name={on ? 'check' : 'bolt'} size={16} />
          </span>
          <span className="wr-boostbar__text">
            <Copy variant={variant} holding={holding} rejected={rejected} />
          </span>
          <Icon name="chevron" size={18} className="wr-boostbar__chev" />
        </button>
        {holding && !landing && !open && !rejected && (
          <button type="button" className="wr-link-button wr-boostbar__forget" onClick={forget}>
            Forget token
          </button>
        )}
      </div>
      <div id={panelId} className="wr-boostbar__panel" hidden={!open}>
        <TokenPanel
          inputRef={inputRef}
          compact={!landing}
          showPrivate={variant !== 'repo'}
          rejected={rejected}
          onSaved={onSaved}
          onForgotten={onForgotten}
        />
      </div>
    </div>
  )
}
