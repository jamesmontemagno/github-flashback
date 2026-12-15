import { useId, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Button, FormControl, Select, TextInput } from '@primer/react-brand/esm'
import { isOwnProfile, parseUsernameInput } from '../username.ts'
import { Icon } from './icons.tsx'
import { onRadioGroupKeyDown, radioTabIndex } from '../radioGroup.ts'
import { setFastPref, useFastPref } from '../speedPref.ts'
import { setIncludePrivate, useIncludePrivate } from '../../boost/tokenStore.ts'
import { brandConfig } from '../../brand/brand.config.ts'
import { currentYear, yearOptions } from '../years.ts'
import { findSavedProfile } from '../savedCopy.ts'
import { useSavedCopy } from '../useSavedCopy.ts'
import { SavedCopyButton } from './SavedCopyButton.tsx'
import '../styles/landing.css'

// Primer forwards these attributes to its validation span, but its public type omits them.
const validationLiveProps = { role: 'status', 'aria-live': 'polite' } as const

interface UsernameFormProps {
  initialUsername?: string
  initialYear?: number
  selectedYear?: number
  /** A fresh object each time the year should jump (for example when a Copilot export for another year loads). */
  suggestedYear?: { year: number }
  /** The signed-in account. Private contributions and personal extras only appear for this profile. */
  privateFor?: string | null
  ownProfileExtras?: ReactNode
  /** Shown beside the submit button, e.g. the folder that reopens a saved data file. */
  actionExtras?: ReactNode
  onYearChange?: (year: number) => void
  /** `refresh`: a saved copy was offered beside the main button, so the main button fetches from GitHub again. */
  onSubmit: (username: string, year: number, refresh: boolean) => void
  /** Offers "Load last Flashback" when this browser holds a usable copy of the typed profile and year. */
  onOpenSaved?: (username: string, year: number) => void
}

export function UsernameForm({
  initialUsername = '',
  initialYear,
  selectedYear,
  suggestedYear,
  privateFor = null,
  ownProfileExtras,
  actionExtras,
  onYearChange,
  onSubmit,
  onOpenSaved,
}: UsernameFormProps) {
  const uid = useId()
  const inputId = `${uid}-user`
  const [value, setValue] = useState(initialUsername)
  const [localYear, setYear] = useState(String(initialYear ?? currentYear()))
  const year = String(selectedYear ?? Number(localYear))
  const [error, setError] = useState<string | null>(null)
  const [seenSuggestion, setSeenSuggestion] = useState(suggestedYear)
  if (suggestedYear !== seenSuggestion) {
    setSeenSuggestion(suggestedYear)
    if (suggestedYear) setYear(String(suggestedYear.year))
  }
  const years = yearOptions()
  // Keep an explicit out-of-range year selectable (e.g. arriving from a deep link).
  const yearList = years.includes(Number(year)) ? years : [Number(year), ...years]
  const includePrivate = useIncludePrivate()
  const fast = useFastPref()
  const typed = parseUsernameInput(value)
  const ownAccount = typed.ok && isOwnProfile(typed.username, privateFor)
  // The same saved-result scope the run would read: private data only for your own account, Fast only when chosen.
  const withPrivate = ownAccount && includePrivate
  const savedKey = onOpenSaved && typed.ok ? `${typed.username.toLowerCase()}:${year}:${withPrivate}:${fast}` : null
  const saved = useSavedCopy(savedKey, () =>
    typed.ok ? findSavedProfile(typed.username, Number(year), withPrivate, fast) : Promise.resolve(null),
  )

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const result = parseUsernameInput(value)
    if (!result.ok) {
      setError(result.message)
      document.getElementById(inputId)?.focus()
      return
    }
    setError(null)
    onSubmit(result.username, Number(year), saved !== null)
  }

  const form = (
    <form className="wr-form wr-form--username" onSubmit={handleSubmit} noValidate>
      <div className="wr-form__row">
        <div className="wr-form__user">
          <FormControl id={inputId} fullWidth validationStatus={error ? 'error' : undefined}>
            <FormControl.Label>GitHub username</FormControl.Label>
            <TextInput
              name="username"
              size="medium"
              fullWidth
              placeholder="octocat"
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
              aria-invalid={error ? true : undefined}
            />
            <FormControl.Validation className="wr-form__error wr-form__validation" {...validationLiveProps}>
              {error ?? ''}
            </FormControl.Validation>
          </FormControl>
        </div>
        {selectedYear === undefined && <div className="wr-form__year">
          <FormControl id={`${uid}-year`} size="medium" fullWidth>
            <FormControl.Label visuallyHidden>Year</FormControl.Label>
            <Select
              size="medium"
              fullWidth
              name="year"
              value={year}
              onChange={(e) => {
                setYear(e.target.value)
                onYearChange?.(Number(e.target.value))
              }}
            >
              {yearList.map((y) => (
                <Select.Option key={y} value={String(y)}>
                  {y}
                </Select.Option>
              ))}
            </Select>
          </FormControl>
        </div>}
      </div>
      {ownAccount && (
        <label className="wr-form__private">
          <input
            type="checkbox"
            checked={includePrivate}
            onChange={(e) => setIncludePrivate(e.target.checked)}
            aria-labelledby={`${uid}-private`}
            aria-describedby={`${uid}-private-hint`}
          />
          <span>
            <span id={`${uid}-private`}>Include private contributions</span>
            <span className="wr-form__private-hint" id={`${uid}-private-hint`}>Off by default. {brandConfig.privateActivityNotice}</span>
          </span>
        </label>
      )}
      <div className="wr-form__speed">
        <span id={`${uid}-speed`} className="wr-form__speed-label">Commit count</span>
        <div
          className="wr-form__speed-seg"
          role="radiogroup"
          aria-labelledby={`${uid}-speed`}
          aria-describedby={`${uid}-speed-hint`}
          onKeyDown={onRadioGroupKeyDown}
        >
          {([[true, 'Fast'], [false, 'Exact']] as const).map(([value, label]) => (
            <button
              key={label}
              type="button"
              role="radio"
              aria-checked={fast === value}
              tabIndex={radioTabIndex(fast === value)}
              className="wr-form__speed-chip"
              onClick={(event) => {
                if (value === fast) return
                if (!value && !window.confirm('Switch to Exact? Busy profiles can take 10 minutes or more because GitHub returns at most 100 commits per page. You can skip the remaining pages while loading.')) {
                  event.currentTarget.parentElement?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus()
                  return
                }
                setFastPref(value)
              }}
            >
              {value && <Icon name="bolt" size={14} />}
              {label}
            </button>
          ))}
        </div>
        <span className="wr-form__speed-hint" id={`${uid}-speed-hint`}>
          {fast
            ? 'Samples up to 1,000 commits across the year and estimates the rest.'
            : 'Counts searchable commits page by page. You can skip ahead for an estimate.'}
        </span>
      </div>
      <div className="wr-form__actions">
        <Button type="submit" variant="primary" size="medium" block={selectedYear !== undefined} trailingVisual={<Icon name="play" size={16} fill="currentColor" />}>
          Start my flashback
        </Button>
        {actionExtras}
      </div>
      {saved && typed.ok && onOpenSaved && (
        <SavedCopyButton saved={saved} scope={withPrivate ? 'private' : 'public'} onOpen={() => onOpenSaved(typed.username, Number(year))} />
      )}
    </form>
  )

  return <>{form}{ownAccount && ownProfileExtras}</>
}
