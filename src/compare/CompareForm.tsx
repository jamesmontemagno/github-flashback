import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { Button, FormControl, Select, TextInput } from '@primer/react-brand/esm'
import { parseUsernameInput } from '../app/username.ts'
import { currentYear, yearOptions } from '../app/years.ts'
import { Face } from '../app/dashboard/common.tsx'
import { Icon } from '../app/components/icons.tsx'
import { SavedCopyButton } from '../app/components/SavedCopyButton.tsx'
import { findSavedComparison } from '../app/savedCopy.ts'
import { useSavedCopy } from '../app/useSavedCopy.ts'
import { beginSignIn } from '../auth/session.ts'
import '../app/styles/landing.css'
import { sideErrorCopy } from './errorCopy.ts'
import { useCompareProfile, type ProfileCheck } from './useCompareProfile.ts'
import { sameUser } from './url.ts'

export interface CompareFormProps {
  initialA?: string
  initialB?: string
  initialYear?: number
  selectedYear?: number
  /** A problem with the pair itself (for example the same person twice), shown under the second field. */
  pairError?: string | null
  /** `refresh`: a saved copy was offered beside the main button, so the main button fetches from GitHub again. */
  onSubmit: (a: string, b: string, year: number, refresh: boolean) => void
  /** Offers "Load last Flashback" when this browser holds usable copies of both people for the year. */
  onOpenSaved?: (a: string, b: string, year: number) => void
}

interface PersonFieldProps {
  id: string
  label: string
  placeholder: string
  value: string
  error: string | null
  check: ProfileCheck
  onRetry: () => void
  onChange: (value: string) => void
}

function PersonField({ id, label, placeholder, value, error, check, onRetry, onChange }: PersonFieldProps) {
  const errorId = `${id}-error`
  const previewId = `${id}-preview`
  const copy = check.status === 'error' ? sideErrorCopy(check.error, check.username) : null
  const message = error ?? (copy ? `${copy.title}. ${copy.body}` : null)
  return (
    <div className="wr-cmp-field">
      <FormControl id={id} fullWidth validationStatus={message ? 'error' : undefined}>
        <FormControl.Label>{label}</FormControl.Label>
        <TextInput
          name={id}
          size="medium"
          fullWidth
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          aria-describedby={message ? errorId : check.status !== 'idle' ? previewId : undefined}
          aria-invalid={message ? true : undefined}
        />
      </FormControl>
      <p id={errorId} className="wr-form__error" role="status" aria-live="polite">
        {message ?? ''}
      </p>
      <div id={previewId} role="status" aria-live="polite" aria-atomic="true">
        {check.status === 'checking' && (
          <p className="wr-cmp-account__checking"><span className="wr-cmp-spinner" aria-hidden="true" />Checking @{check.username}...</p>
        )}
        {check.status === 'ready' && (
          <div className="wr-cmp-account">
            <Face key={check.profile.avatarUrl} src={check.profile.avatarUrl} label={check.profile.login} size={48} />
            <div className="wr-cmp-account__identity">
              <strong>{check.profile.name || check.profile.login}</strong>
              <span>@{check.profile.login}</span>
              <span className="wr-cmp-account__verified"><Icon name="check" size={14} />Account verified</span>
            </div>
          </div>
        )}
      </div>
      {copy?.canRetry && check.status === 'error' && (
        <button type="button" className="wr-link-button" onClick={onRetry}>Check @{check.username} again</button>
      )}
      {copy?.tokenAction === 'signin' && (
        <button type="button" className="wr-link-button" onClick={() => void beginSignIn(window.location.hash)}>Sign in with GitHub</button>
      )}
    </div>
  )
}

export function CompareForm({ initialA = '', initialB = '', initialYear, selectedYear, pairError = null, onSubmit, onOpenSaved }: CompareFormProps) {
  const uid = useId()
  const idA = `${uid}-a`
  const idB = `${uid}-b`
  const [a, setA] = useState(initialA)
  const [b, setB] = useState(initialB)
  const [localYear, setYear] = useState(String(initialYear ?? currentYear()))
  const year = String(selectedYear ?? Number(localYear))
  const [errorA, setErrorA] = useState<string | null>(null)
  const [errorB, setErrorB] = useState<string | null>(null)
  const years = yearOptions()
  const yearList = years.includes(Number(year)) ? years : [Number(year), ...years]
  const parsedA = parseUsernameInput(a)
  const parsedB = parseUsernameInput(b)
  const sameTyped = parsedA.ok && parsedB.ok && sameUser(parsedA.username, parsedB.username)
  const profileA = useCompareProfile(parsedA.ok ? parsedA.username : null)
  const profileB = useCompareProfile(parsedB.ok && !sameTyped ? parsedB.username : null)
  const checkedA = profileA.check
  const checkedB = profileB.check
  const sameAccount = checkedA.status === 'ready' && checkedB.status === 'ready' &&
    (checkedA.profile.id === checkedB.profile.id || sameUser(checkedA.profile.login, checkedB.profile.login))
  const checking = checkedA.status === 'checking' || checkedB.status === 'checking'
  const failed = checkedA.status === 'error' || checkedB.status === 'error'
  const pair = checkedA.status === 'ready' && checkedB.status === 'ready' && !sameAccount
    ? { a: checkedA.profile.login, b: checkedB.profile.login }
    : null
  // Only offered when both people are saved, so the whole comparison loads without GitHub.
  const saved = useSavedCopy(onOpenSaved && pair ? `${pair.a.toLowerCase()}|${pair.b.toLowerCase()}|${year}` : null, async () => {
    if (!pair) return null
    const found = await findSavedComparison(pair.a, pair.b, Number(year))
    return found?.count === 2 ? found : null
  })

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const ra = parseUsernameInput(a)
    const rb = parseUsernameInput(b)
    const nextA = ra.ok ? null : ra.message
    const nextB = rb.ok ? null : rb.message
    setErrorA(nextA)
    setErrorB(nextB)
    if (nextA) return void document.getElementById(idA)?.focus()
    if (nextB || sameTyped || sameAccount) return void document.getElementById(idB)?.focus()
    if (checkedA.status === 'ready' && checkedB.status === 'ready') onSubmit(checkedA.profile.login, checkedB.profile.login, Number(year), saved !== null)
  }

  const shownB = errorB ?? (sameTyped || sameAccount ? 'Pick two different people to compare.' : a === initialA && b === initialB ? pairError : null)

  return (
    <form className="wr-form wr-cmp-form" onSubmit={handleSubmit} noValidate aria-label="Compare two GitHub users">
      <div className="wr-cmp-form__people">
        <PersonField
          id={idA}
          label="First username"
          placeholder="octocat"
          value={a}
          error={errorA}
          check={checkedA}
          onRetry={profileA.retry}
          onChange={(value) => {
            setA(value)
            if (errorA) setErrorA(null)
          }}
        />
        <PersonField
          id={idB}
          label="Second username"
          placeholder="hubot"
          value={b}
          error={shownB}
          check={checkedB}
          onRetry={profileB.retry}
          onChange={(value) => {
            setB(value)
            if (errorB) setErrorB(null)
          }}
        />
      </div>
      <div className="wr-cmp-form__actions">
        {selectedYear === undefined && <div className="wr-cmp-form__year">
          <FormControl id={`${uid}-year`}>
            <FormControl.Label visuallyHidden>Year</FormControl.Label>
            <Select size="medium" name="year" value={year} onChange={(e) => setYear(e.target.value)}>
              {yearList.map((y) => (
                <Select.Option key={y} value={String(y)}>
                  {y}
                </Select.Option>
              ))}
            </Select>
          </FormControl>
        </div>}
        <Button type="submit" variant="primary" size="medium" block={selectedYear !== undefined} disabled={checking || failed || sameAccount} aria-busy={checking}>
          Compare
        </Button>
      </div>
      {saved && pair && onOpenSaved && <SavedCopyButton saved={saved} onOpen={() => onOpenSaved(pair.a, pair.b, Number(year))} />}
    </form>
  )
}
