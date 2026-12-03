import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { Button, FormControl, Select, TextInput } from '@primer/react-brand/esm'
import { Icon } from '../app/components/icons.tsx'
import { parseUsernameInput } from '../app/username.ts'
import { currentYear, yearOptions } from '../app/years.ts'
import '../app/styles/landing.css'
import { DEMO_LOGIN_A, DEMO_LOGIN_B, compareHref, sameUser } from './url.ts'

export interface CompareFormProps {
  initialA?: string
  initialB?: string
  initialYear?: number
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
          size="large"
          fullWidth
          leadingText="@"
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

export function CompareForm({ initialA = '', initialB = '', initialYear, pairError = null, onSubmit }: CompareFormProps) {
  const uid = useId()
  const idA = `${uid}-a`
  const idB = `${uid}-b`
  const [a, setA] = useState(initialA)
  const [b, setB] = useState(initialB)
  const [year, setYear] = useState(String(initialYear ?? currentYear()))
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

  const swap = () => {
    setA(b)
    setB(a)
    setErrorA(null)
    setErrorB(null)
  }

  const shownB = errorB ?? pairError

  return (
    <form className="wr-form wr-cmp-form" onSubmit={handleSubmit} noValidate aria-label="Compare two GitHub users">
      <div className="wr-cmp-form__people">
        <PersonField
          id={idA}
          label="First developer"
          placeholder="octocat"
          value={a}
          error={errorA}
          onChange={(value) => {
            setA(value)
            if (errorA) setErrorA(null)
          }}
        />
        <button type="button" className="wr-cmp-swap" onClick={swap} aria-label="vs: swap the two usernames">
          <span className="wr-cmp-swap__vs" aria-hidden="true">
            vs
          </span>
          <span className="wr-cmp-swap__icon" aria-hidden="true">
            <Icon name="refresh" size={18} />
          </span>
        </button>
        <PersonField
          id={idB}
          label="Second developer"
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
        <div className="wr-cmp-form__year">
          <FormControl id={`${uid}-year`}>
            <FormControl.Label>Year</FormControl.Label>
            <Select size="large" name="year" value={year} onChange={(e) => setYear(e.target.value)}>
              {yearList.map((y) => (
                <Select.Option key={y} value={String(y)}>
                  {y}
                </Select.Option>
              ))}
            </Select>
          </FormControl>
        </div>
        <Button type="submit" variant="primary" size="large" trailingVisual={<Icon name="arrow-right" />}>
          Compare
        </Button>
        <a className="wr-cmp-demo" href={compareHref(DEMO_LOGIN_A, DEMO_LOGIN_B, Number(year), true)}>
          <Icon name="play" size={16} />
          Try the demo
        </a>
      </div>
    </form>
  )
}
