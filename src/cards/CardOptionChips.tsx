import { useId } from 'react'
import './CardOptionChips.css'

export function CardOptionChips<T extends string>({ legend, value, options, onChange }: {
  legend: string
  value: T
  options: { value: T; label: string; title?: string }[]
  onChange: (value: T) => void
}) {
  const name = useId()
  return (
    <fieldset className="cg-field">
      <legend className="cg-field__label">{legend}</legend>
      <div className="cg-seg">
        {options.map((option) => (
          <label key={option.value} className="cg-chip" title={option.title}>
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
