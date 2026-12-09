import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { Button, FormControl, Select, TextInput } from '@primer/react-brand/esm'
import { parseUsernameInput } from '../app/username.ts'
import { currentYear, yearOptions } from '../app/years.ts'
import '../app/styles/landing.css'
import { sameUser } from './url.ts'

export interface CompareFormProps {
  initialA?: string
  initialB?: string
  initialYear?: number
  selectedYear?: number
  /** A problem with the pair itself (for example the same person twice), shown under the second field. */
  pairError?: string | null
  onSubmit: (a: string, b: string, year: number) => void
}

interface PersonFieldProps {
  id: string
  label: string
  placeholder: string
  value: string
  error: string | null
  onChange: (value: string) => void
}

function PersonField({ id, label, placeholder, value, error, onChange }: PersonFieldProps) {
  const errorId = `${id}-error`
  return (
    <div className="wr-cmp-field">
      <FormControl id={id} fullWidth validationStatus={error ? 'error' : undefined}>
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
          aria-describedby={error ? errorId : undefined}
          aria-invalid={error ? true : undefined}
        />
      </FormControl>
      <p id={errorId} className="wr-form__error" role="status" aria-live="polite">
        {error ?? ''}
      </p>
    </div>
  )
}

export function CompareForm({ initialA = '', initialB = '', initialYear, selectedYear, pairError = null, onSubmit }: CompareFormProps) {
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

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const ra = parseUsernameInput(a)
    const rb = parseUsernameInput(b)
    const nextA = ra.ok ? null : ra.message
    let nextB = rb.ok ? null : rb.message
    if (ra.ok && rb.ok && sameUser(ra.username, rb.username)) nextB = 'Pick two different people to compare.'
    setErrorA(nextA)
    setErrorB(nextB)
    if (nextA) return void document.getElementById(idA)?.focus()
    if (nextB) return void document.getElementById(idB)?.focus()
    if (ra.ok && rb.ok) onSubmit(ra.username, rb.username, Number(year))
  }

  const shownB = errorB ?? pairError

  return (
    <form className="wr-form wr-cmp-form" onSubmit={handleSubmit} noValidate aria-label="Compare two GitHub users">
      <div className="wr-cmp-form__people">
        <PersonField
          id={idA}
          label="First username"
          placeholder="octocat"
          value={a}
          error={errorA}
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
        <Button type="submit" variant="primary" size="medium">
          Compare
        </Button>
      </div>
    </form>
  )
}
