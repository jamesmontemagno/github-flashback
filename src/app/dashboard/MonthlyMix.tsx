import { useState } from 'react'
import { MONTH_NAMES, formatInt, plural } from '../fmt.ts'
import { onRadioGroupKeyDown, radioTabIndex } from '../radioGroup.ts'
import '../styles/monthlyMix.css'

interface MonthlyMixProps {
  /** January first. Omit months outside the report period instead of displaying zeroes. */
  counts: readonly number[]
  metric: 'contribution' | 'commit' | 'prompt'
  estimated?: boolean
  atLeast?: boolean
}

/** Hover to audition a month; clicking or using the keyboard pins its reading. */
export function MonthlyMix({ counts, metric, estimated, atLeast }: MonthlyMixProps) {
  const [pinned, setPinned] = useState<number | null>(null)
  const [preview, setPreview] = useState<number | null>(null)
  const peak = Math.max(0, ...counts)
  if (!peak) return null

  const selected = pinned !== null && pinned < counts.length ? pinned : counts.indexOf(peak)
  const active = preview !== null && preview < counts.length ? preview : selected
  const reading = (count: number, spoken = false) => {
    const quantity = formatInt(count)
    const unit = plural(count, metric)
    if (atLeast) return spoken ? `at least ${quantity} ${unit}` : `${quantity}+ ${unit}`
    if (estimated) return spoken ? `about ${quantity} ${unit}` : `≈${quantity} ${unit}`
    return `${quantity} ${unit}`
  }

  return (
    <figure className="fb-mix">
      <figcaption className="fb-mix__reading">
        <strong>{MONTH_NAMES[active]}</strong>
        <span>{reading(counts[active])}</span>
      </figcaption>
      <div className="fb-mix__levels" role="radiogroup" aria-label={`Monthly ${metric}s`} onKeyDown={onRadioGroupKeyDown}
        onMouseLeave={() => setPreview(null)}>
        {counts.map((count, index) => (
          <button
            key={index}
            type="button"
            className="fb-mix__month"
            role="radio"
            tabIndex={radioTabIndex(selected === index)}
            aria-checked={selected === index}
            aria-label={`${MONTH_NAMES[index]}: ${reading(count, true)}`}
            data-active={index === active || undefined}
            onMouseEnter={() => setPreview(index)}
            onClick={() => {
              setPinned(index)
              setPreview(null)
            }}
          >
            <span className="fb-mix__track" aria-hidden="true">
              <span className="fb-mix__fill" style={{ height: `${count / peak * 100}%`, animationDelay: `${index * 45}ms` }} />
            </span>
            <span className="fb-mix__label" aria-hidden="true">
              {MONTH_NAMES[index][0]}<span>{MONTH_NAMES[index].slice(1, 3)}</span>
            </span>
          </button>
        ))}
      </div>
    </figure>
  )
}
