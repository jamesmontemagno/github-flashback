import { useEffect, useId, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { Button, FormControl, TextInput } from '@primer/react-brand/esm'
import { Icon } from '../app/components/icons.tsx'
import type { Navigate } from '../app/router.ts'
import { parseUsernameInput } from '../app/username.ts'
import { useHasBoostToken, useIncludePrivate } from '../boost/tokenStore.ts'
import type { WrappedStats } from '../stats/types.ts'
import { CORE_COST_PER_USER } from './budget.ts'
import { listCompareMemory, peekCompareMemory } from './loader.ts'
import type { Side } from './rows.ts'
import { compareRoute, sameUser } from './url.ts'
import '../app/styles/landing.css'

/** Enough to cover a casual round-robin without the panel turning into a roster. */
const MAX_LOADED = 8

export interface CompareChallengerProps {
  id: string
  a: string
  b: string
  year: number
  navigate: Navigate
  onClose: () => void
}

const loginOf = (stats: WrappedStats): string => stats.profile.login || stats.username

/**
 * Keeps one person and brings in someone new. People already loaded in this tab come straight from the Compare
 * memory, so nothing new is stored and bringing them back costs no requests.
 */
export function CompareChallenger({ id, a, b, year, navigate, onClose }: CompareChallengerProps) {
  const uid = useId()
  const inputId = `${uid}-login`
  const errorId = `${uid}-error`
  const hintId = `${uid}-hint`
  const loadedId = `${uid}-loaded`
  const [keep, setKeep] = useState<Side>('a')
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const holding = useHasBoostToken()
  const includePrivate = useIncludePrivate()
  const privateOn = holding && includePrivate
  const kept = keep === 'a' ? a : b
  const keptLoaded = Boolean(peekCompareMemory(kept, year, holding, privateOn))
  const loaded = listCompareMemory(year, holding, privateOn)
    .filter((stats) => !sameUser(loginOf(stats), a) && !sameUser(loginOf(stats), b))
    .slice(0, MAX_LOADED)

  useEffect(() => {
    document.getElementById(inputId)?.focus()
  }, [inputId])

  const bringIn = (challenger: string) => navigate(keep === 'a' ? compareRoute(a, challenger, year) : compareRoute(challenger, b, year))

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const parsed = parseUsernameInput(value)
    if (!parsed.ok || sameUser(parsed.username, a) || sameUser(parsed.username, b)) {
      setError(parsed.ok ? `@${parsed.username} is already in this comparison. Pick someone new.` : parsed.message)
      document.getElementById(inputId)?.focus()
      return
    }
    bringIn(parsed.username)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    onClose()
  }

  const cost = holding ? '' : ` A new profile uses up to about ${CORE_COST_PER_USER} of GitHub's 60 free requests an hour.`
  const hint = keptLoaded ? `@${kept} is already loaded, so only the challenger is fetched.${cost}` : cost.trim()

  return (
    <form id={id} className="wr-cmp-challenger" onSubmit={submit} onKeyDown={onKeyDown} noValidate aria-labelledby={`${uid}-title`}>
      <div className="wr-cmp-challenger__head">
        <h2 id={`${uid}-title`} className="wr-cmp-challenger__title">
          <Icon name="users" size={18} /> Bring in a new challenger
        </h2>
        <button type="button" className="wr-cmp-challenger__close" onClick={onClose} aria-label="Close new challenger">
          <Icon name="x" size={16} />
        </button>
      </div>

      <fieldset className="wr-cmp-keep">
        <legend className="wr-cmp-keep__legend">Who stays in?</legend>
        <div className="wr-cmp-keep__options">
          {(['a', 'b'] as const).map((side) => {
            const login = side === 'a' ? a : b
            return (
              <label key={side} className="wr-cmp-keep__opt">
                <input
                  type="radio"
                  name={`${uid}-keep`}
                  value={side}
                  checked={keep === side}
                  onChange={() => {
                    setKeep(side)
                    setError(null)
                  }}
                />
                <span>Keep @{login}</span>
              </label>
            )
          })}
        </div>
      </fieldset>

      <div className="wr-cmp-challenger__row">
        <FormControl id={inputId} fullWidth validationStatus={error ? 'error' : undefined}>
          <FormControl.Label>Challenger for @{kept}</FormControl.Label>
          <TextInput
            name="challenger"
            size="large"
            fullWidth
            leadingText="@"
            placeholder="Their GitHub username"
            value={value}
            onChange={(e) => {
              setValue(e.target.value)
              if (error) setError(null)
            }}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            aria-describedby={[error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined}
            aria-invalid={error ? true : undefined}
          />
        </FormControl>
        <Button type="submit" variant="primary" size="large" trailingVisual={<Icon name="arrow-right" />}>
          Compare
        </Button>
      </div>
      <p id={errorId} className="wr-form__error" role="status" aria-live="polite">
        {error ?? ''}
      </p>
      {hint && (
        <p id={hintId} className="wr-cmp-challenger__hint">
          {hint}
        </p>
      )}

      {loaded.length > 0 && (
        <div className="wr-cmp-loaded">
          <p id={loadedId} className="wr-cmp-loaded__label">
            <Icon name="bolt" size={14} /> Already loaded in this tab, so they are instant
          </p>
          <ul className="wr-cmp-loaded__list" aria-labelledby={loadedId}>
            {loaded.map((stats) => {
              const login = loginOf(stats)
              const avatar = stats.profile.avatarUrl
              return (
                <li key={login.toLowerCase()}>
                  <button type="button" className="wr-cmp-loaded__chip" onClick={() => bringIn(login)}>
                    {avatar ? (
                      <img className="wr-cmp-loaded__face" src={avatar} alt="" width={24} height={24} referrerPolicy="no-referrer" />
                    ) : (
                      <span className="wr-cmp-loaded__face wr-cmp-face--mono" aria-hidden="true">
                        {login.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <span className="wr-sr-only">Bring in </span>@{login}
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </form>
  )
}
