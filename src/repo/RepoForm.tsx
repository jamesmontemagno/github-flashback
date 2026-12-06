import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { Button, FormControl, Select, TextInput } from '@primer/react-brand/esm'
import { currentYear, yearOptions } from '../app/years.ts'
import { Icon } from '../app/components/icons.tsx'
import { useHasBoostToken } from '../boost/tokenStore.ts'
import { isSignInEnabled } from '../auth/config.ts'
import { REPO_REQUEST_BUDGET } from './collect.ts'
import { parseRepoInput } from './parse.ts'

interface RepoFormProps {
  initialValue?: string
  initialYear?: number
  onSubmit: (owner: string, repo: string, year: number) => void
  onDemo: (year: number) => void
}

export function RepoForm({ initialValue = '', initialYear, onSubmit, onDemo }: RepoFormProps) {
  const uid = useId()
  const inputId = `${uid}-repo`
  const errorId = `${uid}-error`
  const hintId = `${uid}-hint`
  const [value, setValue] = useState(initialValue)
  const [year, setYear] = useState(String(initialYear ?? currentYear()))
  const [error, setError] = useState<string | null>(null)
  const years = yearOptions()
  const boost = useHasBoostToken()
  const yearList = years.includes(Number(year)) ? years : [Number(year), ...years]

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const result = parseRepoInput(value)
    if (!result.ok) {
      setError(result.message)
      document.getElementById(inputId)?.focus()
      return
    }
    setError(null)
    onSubmit(result.owner, result.repo, Number(year))
  }

  return (
    <form className="wr-form rp-form" onSubmit={handleSubmit} noValidate>
      <div className="wr-form__row">
        <div className="wr-form__user">
          <FormControl id={inputId} fullWidth validationStatus={error ? 'error' : undefined}>
            <FormControl.Label visuallyHidden>GitHub repository</FormControl.Label>
            <TextInput
              name="repository"
              size="large"
              fullWidth
              placeholder="owner/name or a GitHub link"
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
              aria-describedby={error ? `${errorId} ${hintId}` : hintId}
              aria-invalid={error ? true : undefined}
            />
          </FormControl>
        </div>
        <div className="wr-form__year">
          <FormControl id={`${uid}-year`} size="large">
            <FormControl.Label visuallyHidden>Year</FormControl.Label>
            <Select size="large" name="year" value={year} onChange={(e) => setYear(e.target.value)}>
              {yearList.map((y) => (
                <Select.Option key={y} value={String(y)}>
                  {y}
                </Select.Option>
              ))}
            </Select>
          </FormControl>
        </div>
      </div>
      <div className="wr-form__actions">
        <Button type="submit" variant="primary" size="large" trailingVisual={<Icon name="arrow-right" />}>
          Wrap this repo
        </Button>
        <Button type="button" variant="secondary" size="large" onClick={() => onDemo(Number(year))} leadingVisual={<Icon name="play" />}>
          Try the demo
        </Button>
      </div>
      <p id={errorId} className="wr-form__error" role="status" aria-live="polite">
        {error ?? ''}
      </p>
      <p id={hintId} className="rp-form__hint">
        {boost && isSignInEnabled()
          ? `Public repositories only, even when signed in. A run makes about ${REPO_REQUEST_BUDGET.typical} requests, of the 5,000 an hour GitHub gives your account.`
          : boost
          ? `Public repositories only, even with a PAT. A run makes about ${REPO_REQUEST_BUDGET.typical} requests, of the 5,000 an hour your PAT allows.`
          : `Public repositories only. Private ones look exactly like missing ones to GitHub. A run makes about ${REPO_REQUEST_BUDGET.typical} requests, of the 60 an hour GitHub gives you without ${isSignInEnabled() ? 'signing in' : 'a token'}.`}
      </p>
    </form>
  )
}
