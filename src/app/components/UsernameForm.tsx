import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { Button, FormControl, Select, TextInput } from '@primer/react-brand/esm'
import { parseUsernameInput } from '../username.ts'
import { setIncludePrivate, useIncludePrivate } from '../../boost/tokenStore.ts'
import { currentYear, yearOptions } from '../years.ts'
import { Icon } from './icons.tsx'
import '../styles/landing.css'

interface UsernameFormProps {
  initialUsername?: string
  initialYear?: number
  /** A fresh object each time the year should jump (for example when a Copilot export for another year loads). */
  suggestedYear?: { year: number }
  /** The signed-in account: an "Include private contributions" choice appears while this username is typed. */
  privateFor?: string | null
  onYearChange?: (year: number) => void
  onSubmit: (username: string, year: number) => void
  onDemo?: () => void
}

export function UsernameForm({
  initialUsername = '',
  initialYear,
  suggestedYear,
  privateFor = null,
  onYearChange,
  onSubmit,
  onDemo,
}: UsernameFormProps) {
  const uid = useId()
  const inputId = `${uid}-user`
  const errorId = `${uid}-error`
  const [value, setValue] = useState(initialUsername)
  const [year, setYear] = useState(String(initialYear ?? currentYear()))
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
  const ownAccount = privateFor !== null && typed.ok && typed.username.toLowerCase() === privateFor.toLowerCase()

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

  return (
    <form className="wr-form" onSubmit={handleSubmit} noValidate>
      <div className="wr-form__row">
        <div className="wr-form__user">
          <FormControl id={inputId} fullWidth validationStatus={error ? 'error' : undefined}>
            <FormControl.Label visuallyHidden>GitHub username</FormControl.Label>
            <TextInput
              name="username"
              size="large"
              fullWidth
              leadingText="@"
              placeholder="Your GitHub username"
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
              aria-describedby={error ? errorId : undefined}
              aria-invalid={error ? true : undefined}
            />
          </FormControl>
        </div>
        <div className="wr-form__year">
          <FormControl id={`${uid}-year`} size="large">
            <FormControl.Label visuallyHidden>Year</FormControl.Label>
            <Select
              size="large"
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
        </div>
      </div>
      {ownAccount && (
        <label className="wr-form__private">
          <input type="checkbox" checked={includePrivate} onChange={(e) => setIncludePrivate(e.target.checked)} />
          <span>
            Include private contributions
            <span className="wr-form__private-hint">Counts work in private repositories. Off unless you turn it on.</span>
          </span>
        </label>
      )}
      <div className="wr-form__actions">
        <Button type="submit" variant="primary" size="large" trailingVisual={<Icon name="arrow-right" />}>
          Wrap up my year
        </Button>
        {onDemo && (
          <Button type="button" variant="secondary" size="large" onClick={onDemo} leadingVisual={<Icon name="play" />}>
            See a demo
          </Button>
        )}
      </div>
      <p id={errorId} className="wr-form__error" role="status" aria-live="polite">
        {error ?? ''}
      </p>
    </form>
  )
}
