import { useId, useState } from 'react'
import type { FormEvent, ReactNode, Ref } from 'react'
import { Icon } from '../app/components/icons.tsx'
import type { IconName } from '../app/components/icons.tsx'
import { classicTokenUrl, fineGrainedTokenUrl, TOKEN_SETTINGS_URL } from './links.ts'
import { clearBoostToken, isPlausibleToken, setBoostToken, setIncludePrivate, useHasBoostToken, useIncludePrivate } from './tokenStore.ts'
import './boost.css'

function Ext({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <span className="wr-sr-only"> (opens in a new tab)</span>
    </a>
  )
}

const adds: { icon: IconName; label: string }[] = [
  { icon: 'calendar', label: 'Exact calendar and yearly totals' },
  { icon: 'code', label: 'Lines added and removed' },
  { icon: 'pr', label: 'Biggest pull request' },
  { icon: 'eye', label: 'Review outcomes' },
  { icon: 'comment', label: 'Discussions' },
  { icon: 'heart', label: 'Reactions received' },
  { icon: 'bolt', label: 'Copilot premium requests' },
  { icon: 'lock', label: 'Private work, only if you allow it' },
]

const safety: { icon: IconName; title: string; text: string }[] = [
  {
    icon: 'lock',
    title: 'Stays in this tab',
    text: 'Held in memory only. It is never saved, never put in a link, and a reload forgets it.',
  },
  {
    icon: 'globe',
    title: 'Goes to GitHub, nowhere else',
    text: 'Your stats requests go from your browser straight to api.github.com. A token is never stored by Wrapped; if you publish a public share, the API briefly checks it with GitHub and never saves it.',
  },
  {
    icon: 'refresh',
    title: 'Yours to revoke',
    text: 'Pick a short expiry and delete the token on GitHub whenever you like.',
  },
]

export interface TokenPanelProps {
  /** Called right after a token was stored (in memory). */
  onSaved?: () => void
  /** Called right after the token was forgotten. */
  onForgotten?: () => void
  /** Lets a parent move focus into the field (e.g. after a rejected token). */
  inputRef?: Ref<HTMLInputElement>
  /** Skips the intro paragraph and the "what you get" chips when the surrounding card already says it. */
  compact?: boolean
  /**
   * Shows the "Include private contributions" choice. Off where it cannot apply (Repository Wrapped is public-only),
   * which also keeps the choice off for any token added there.
   */
  showPrivate?: boolean
  /** The held token was just turned down by GitHub, so it is not described as active. */
  rejected?: boolean
}

/**
 * Token entry for Boost. The pasted value lives in this component's state only until it is handed to the
 * memory-only token store, and it is cleared from the field the moment it is accepted.
 */
export function TokenPanel({ onSaved, onForgotten, inputRef, compact = false, showPrivate = true, rejected = false }: TokenPanelProps) {
  const uid = useId()
  const inputId = `${uid}-token`
  const messageId = `${uid}-message`
  const holding = useHasBoostToken()
  const privateOn = useIncludePrivate()
  // Before a token is stored the choice is only a pending preference; once one is held the store owns it.
  const [pendingPrivate, setPendingPrivate] = useState(false)
  const includePrivate = holding ? privateOn : pendingPrivate
  const [value, setValue] = useState('')
  const [shown, setShown] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const changePrivate = (next: boolean) => {
    if (holding) setIncludePrivate(next)
    else setPendingPrivate(next)
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const candidate = value.trim()
    if (!candidate) {
      setError('Paste a token first.')
      return
    }
    if (!isPlausibleToken(candidate)) {
      setError('That does not look like a GitHub token. It is one unbroken string, usually starting with ghp_ or github_pat_.')
      return
    }
    setError(null)
    setValue('')
    setShown(false)
    setBoostToken(candidate, { includePrivate: showPrivate && includePrivate })
    onSaved?.()
  }

  const forget = () => {
    clearBoostToken()
    setPendingPrivate(false)
    setValue('')
    setError(null)
    onForgotten?.()
  }

  return (
    <div className="wr-token">
      {!compact && (
        <div className="wr-token__intro">
          <p>
            A personal access token (PAT) lets Wrapped request extra stats that public data cannot provide: an exact contribution calendar,
            lines changed, PR and review details, discussions, reactions, and eligible Copilot usage. Which numbers appear depends on your
            token permissions and GitHub account. Private contributions stay off unless you opt in below.
          </p>
          <p>
            Choose a fine-grained PAT for read-only access. The classic <code>repo</code> scope can grant write access, even though Wrapped
            only sends read requests; see the permission guide below.
          </p>
          <ul className="wr-token__adds" aria-label="What Boost adds">
            {adds.map((a) => (
              <li key={a.label} className="wr-chip">
                <Icon name={a.icon} size={14} />
                {a.label}
              </li>
            ))}
          </ul>
        </div>
      )}

      <form className="wr-token__form" onSubmit={submit} noValidate>
        <label className="wr-token__label" htmlFor={inputId}>
          Personal access token (PAT)
        </label>
        <div className="wr-token__row">
          <div className="wr-token__field">
            <input
              ref={inputRef}
              id={inputId}
              type={shown ? 'text' : 'password'}
              value={value}
              onChange={(e) => {
                setValue(e.target.value)
                if (error) setError(null)
              }}
              placeholder="ghp_… or github_pat_…"
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              data-lpignore="true"
              data-1p-ignore="true"
              data-bwignore="true"
              data-form-type="other"
              aria-invalid={error ? true : undefined}
              aria-describedby={messageId}
            />
            <button
              type="button"
              className="wr-token__eye"
              onClick={() => setShown((s) => !s)}
              aria-pressed={shown}
              aria-label={shown ? 'Hide token' : 'Show token'}
            >
              <Icon name="eye" size={18} />
            </button>
          </div>
          <button type="submit" className="wr-button wr-button--primary wr-token__submit">
            <Icon name="bolt" size={16} />
            {holding ? 'Replace PAT' : 'Add PAT'}
          </button>
        </div>
        <p id={messageId} className={`wr-token__message ${error ? 'is-error' : ''}`} role="status" aria-live="polite">
          {error ?? ''}
        </p>

        {showPrivate ? (
          <div className="wr-token__private">
            <label className="wr-token__toggle" htmlFor={`${uid}-private`}>
              <input
                id={`${uid}-private`}
                type="checkbox"
                checked={includePrivate}
                onChange={(e) => changePrivate(e.target.checked)}
                aria-describedby={`${uid}-private-note`}
              />
              <span>
                <strong>Include private contributions</strong>
                <span className="wr-token__toggle-state">{includePrivate ? 'On' : 'Off (default)'}</span>
              </span>
            </label>
            <p id={`${uid}-private-note`} className="wr-token__toggle-note">
              {includePrivate
                ? 'On: private contributions and private-repository work count towards your numbers. Private repository names and pull request titles are never shown on cards, video or share text.'
                : 'Off: Wrapped only uses numbers anyone could see on your profile. Nothing from private repositories is counted.'}{' '}
              The contribution calendar follows your own GitHub profile setting, <em>Include private contributions on my profile</em>, which
              GitHub applies to your public profile too.
            </p>
          </div>
        ) : (
          <p className="wr-token__toggle-note">
            Any PAT works here, even one with no scopes ticked: it only raises the request limit. Private repositories are never read, even
            ones your token can see.
          </p>
        )}
      </form>

      {holding && (
        <p className={`wr-token__active ${rejected ? 'is-rejected' : ''}`}>
          <Icon name={rejected ? 'lock' : 'check'} size={16} />
          <span>{rejected ? 'GitHub turned down the token held in this tab.' : 'A token is active in this tab.'}</span>
          <button type="button" className="wr-link-button" onClick={forget}>
            Forget token
          </button>
        </p>
      )}

      <ul className="wr-token__safety">
        {safety.map((s) => (
          <li key={s.title}>
            <Icon name={s.icon} size={16} />
            <span>
              <strong>{s.title}.</strong> {s.text}
            </span>
          </li>
        ))}
      </ul>

      <details className="wr-token__more">
        <summary>
          Create a PAT: permissions and setup links <Icon name="chevron" size={16} />
        </summary>
        <div className="wr-token__kinds">
          <section className="wr-token__kind" aria-labelledby={`${uid}-classic`}>
            <h4 id={`${uid}-classic`}>
              Classic token <span className="wr-tag wr-tag--accent">most numbers</span>
            </h4>
            <ul>
              <li>
                <code>read:user</code> for your private contribution count, used only when <em>Include private contributions</em> is on. It
                only counts if <em>Include private contributions on my profile</em> is switched on in your profile settings.
              </li>
              <li>
                <code>repo</code> (optional) for lines changed, biggest pull request and review outcomes in private repositories, used only
                when <em>Include private contributions</em> is on. GitHub has no read-only classic scope for this, so it is broad even
                though Wrapped only reads. Skip it to stay on public repositories.
              </li>
            </ul>
            <p className="wr-token__links">
              <Ext href={classicTokenUrl()}>Create a token with read:user</Ext>
              <Ext href={classicTokenUrl({ repo: true })}>…or with read:user and repo</Ext>
            </p>
          </section>
          <section className="wr-token__kind" aria-labelledby={`${uid}-fine`}>
            <h4 id={`${uid}-fine`}>
              Fine-grained token <span className="wr-tag">least privilege</span>
            </h4>
            <ul>
              <li>
                Account permission <strong>Plan: read</strong> for Copilot usage (premium requests, plus tokens and cost where GitHub
                reports them). These numbers only exist for Copilot plans billed to your personal account; a seat managed by an organization
                or enterprise is not included.
              </li>
              <li>
                Repository permissions <strong>Pull requests</strong> and <strong>Discussions</strong>, read-only, for the private
                repositories you pick. Only needed when <em>Include private contributions</em> is on.
              </li>
              <li>It covers one owner (you or one organization), so totals can come out lower than with a classic token.</li>
            </ul>
            <p className="wr-token__links">
              <Ext href={fineGrainedTokenUrl()}>Create a fine-grained token</Ext>
            </p>
          </section>
        </div>
        <p className="wr-token__note">
          Create the PAT with the setup link, then paste it above. The fine-grained option is read-only; the optional classic{' '}
          <code>repo</code> scope can grant write access even though Wrapped only sends read requests. Pick a short expiry, then revoke it
          any time at <Ext href={TOKEN_SETTINGS_URL}>github.com/settings/tokens</Ext>.
        </p>
      </details>

      <details className="wr-token__more">
        <summary>
          What Boost cannot do <Icon name="chevron" size={16} />
        </summary>
        <ul className="wr-token__cant">
          <li>
            It cannot see anyone else’s private activity. A token only shows what its owner can see, so Boost is meant for{' '}
            <strong>your own</strong> Wrapped.
          </li>
          <li>It cannot change anything: Wrapped only sends read queries, and only to api.github.com.</li>
          <li>
            When GitHub withholds a number (a plan type, a profile setting, an organization policy), that card says so instead of guessing.
          </li>
          <li>
            There is no “Sign in with GitHub” button on purpose: signing in with OAuth needs a server to keep a secret, and this site has
            none.
          </li>
        </ul>
      </details>
    </div>
  )
}
