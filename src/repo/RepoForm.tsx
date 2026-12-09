import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { Button, FormControl, Select, TextInput } from '@primer/react-brand/esm'
import { currentYear, yearOptions } from '../app/years.ts'
import { parseRepoInput } from './parse.ts'
import { ContributorFilter, type ContributorFilterProps } from './ContributorFilter.tsx'
import './repo.css'

interface RepoFormProps extends ContributorFilterProps {
  initialValue?: string
  initialYear?: number
  selectedYear?: number
  onSubmit: (owner: string, repo: string, year: number) => void
  onDemo?: (year: number) => void
}

export function RepoForm({ initialValue = '', initialYear, selectedYear, hideBots, onHideBotsChange, onSubmit, onDemo }: RepoFormProps) {
  const uid = useId()
  const inputId = `${uid}-repo`
  const errorId = `${uid}-error`
  const [value, setValue] = useState(initialValue)
  const [localYear, setYear] = useState(String(initialYear ?? currentYear()))
  const year = String(selectedYear ?? Number(localYear))
  const [error, setError] = useState<string | null>(null)
  const years = yearOptions()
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
            <FormControl.Label>Repository</FormControl.Label>
            <TextInput
              name="repository"
              size="medium"
              fullWidth
              placeholder="owner/name or GitHub URL"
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
        {selectedYear === undefined && <div className="wr-form__year">
          <FormControl id={`${uid}-year`} size="medium" fullWidth>
            <FormControl.Label visuallyHidden>Year</FormControl.Label>
            <Select size="medium" fullWidth name="year" value={year} onChange={(e) => setYear(e.target.value)}>
              {yearList.map((y) => (
                <Select.Option key={y} value={String(y)}>
                  {y}
                </Select.Option>
              ))}
            </Select>
          </FormControl>
        </div>}
      </div>
      <ContributorFilter hideBots={hideBots} onHideBotsChange={onHideBotsChange} />
      <div className="wr-form__actions">
        <Button type="submit" variant="primary" size="medium">
          Wrap this repo
        </Button>
        {onDemo && <Button type="button" variant="subtle" size="medium" onClick={() => onDemo(Number(year))}>Try the demo</Button>}
      </div>
      <p className="rp-budget">Uses about 19 of GitHub's 60 free requests.</p>
      <p id={errorId} className="wr-form__error" role="status" aria-live="polite">
        {error ?? ''}
      </p>
    </form>
  )
}
