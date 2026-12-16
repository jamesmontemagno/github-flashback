import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { Button, FormControl, Select, TextInput } from '@primer/react-brand/esm'
import { currentYear, yearOptions } from '../app/years.ts'
import { useHasBoostToken } from '../boost/tokenStore.ts'
import { REPO_REQUEST_BUDGET } from './budget.ts'
import { parseRepoInput } from './parse.ts'
import { SavedCopyButton } from '../app/components/SavedCopyButton.tsx'
import { findSavedRepo } from '../app/savedCopy.ts'
import { useSavedCopy } from '../app/useSavedCopy.ts'
import './repo.css'

interface RepoFormProps {
  initialValue?: string
  initialYear?: number
  selectedYear?: number
  /** `refresh`: a saved copy was offered beside the main button, so the main button fetches from GitHub again. */
  onSubmit: (owner: string, repo: string, year: number, refresh: boolean) => void
  /** Offers "Load last Flashback" when this browser holds a usable report for the typed repository and year. */
  onOpenSaved?: (owner: string, repo: string, year: number) => void
}

export function RepoForm({ initialValue = '', initialYear, selectedYear, onSubmit, onOpenSaved }: RepoFormProps) {
  const uid = useId()
  const inputId = `${uid}-repo`
  const errorId = `${uid}-error`
  const [value, setValue] = useState(initialValue)
  const [localYear, setYear] = useState(String(initialYear ?? currentYear()))
  const year = String(selectedYear ?? Number(localYear))
  const [error, setError] = useState<string | null>(null)
  const signedIn = useHasBoostToken()
  const years = yearOptions()
  const yearList = years.includes(Number(year)) ? years : [Number(year), ...years]
  const typed = parseRepoInput(value)
  const target = typed.ok ? { owner: typed.owner, repo: typed.repo } : null
  const saved = useSavedCopy(
    onOpenSaved && target ? `${target.owner.toLowerCase()}/${target.repo.toLowerCase()}:${year}` : null,
    () => (target ? findSavedRepo(target.owner, target.repo, Number(year)) : Promise.resolve(null)),
  )

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const result = parseRepoInput(value)
    if (!result.ok) {
      setError(result.message)
      document.getElementById(inputId)?.focus()
      return
    }
    setError(null)
    onSubmit(result.owner, result.repo, Number(year), saved !== null)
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
      <div className="wr-form__actions">
        <Button type="submit" variant="primary" size="medium" block={selectedYear !== undefined}>
          Flash back on this repo
        </Button>
      </div>
      {saved && target && onOpenSaved && <SavedCopyButton saved={saved} onOpen={() => onOpenSaved(target.owner, target.repo, Number(year))} />}
      {!signedIn && <p className="rp-budget">Uses about {REPO_REQUEST_BUDGET.typical} of GitHub's 60 free requests, plus extra for lifetime star history when there’s room.</p>}
      <p id={errorId} className="wr-form__error" role="status" aria-live="polite">
        {error ?? ''}
      </p>
    </form>
  )
}
