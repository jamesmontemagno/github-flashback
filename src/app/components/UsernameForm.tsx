import { useId, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Button, FormControl, Select, TextInput } from '@primer/react-brand/esm'
import { isOwnProfile, parseUsernameInput } from '../username.ts'
import { Icon } from './icons.tsx'
import { setIncludePrivate, useIncludePrivate } from '../../boost/tokenStore.ts'
import { brandConfig } from '../../brand/brand.config.ts'
import { currentYear, yearOptions } from '../years.ts'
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
  onSubmit: (username: string, year: number) => void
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
  const typed = parseUsernameInput(value)
  const ownAccount = typed.ok && isOwnProfile(typed.username, privateFor)

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const result = parseUsernameInput(value)
    if (!result.ok) {
      setError(result.message)
      document.getElementById(inputId)?.focus()
      return
    }
    setError(null)
    onSubmit(result.username, Number(year))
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
      <div className="wr-form__actions">
        <Button type="submit" variant="primary" size="medium" block={selectedYear !== undefined} trailingVisual={<Icon name="play" size={16} fill="currentColor" />}>
          Start my flashback
        </Button>
        {actionExtras}
      </div>
    </form>
  )

  return <>{form}{ownAccount && ownProfileExtras}</>
}
