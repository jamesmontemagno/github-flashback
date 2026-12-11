import { useId } from 'react'
import { Icon } from './icons.tsx'
import { onRadioGroupKeyDown, radioTabIndex } from '../radioGroup.ts'
import { reportKinds, type ReportKind } from '../reportKinds.ts'
import '../styles/kinds.css'

/**
 * The four things you can flash back on, as selectable blocks that list the stats each report tracks. A single tab
 * stop; arrows move and select (wrapping), like a native radio group.
 */
export function ReportKindPicker({ value, onChange, labelledBy }: { value: ReportKind; onChange: (kind: ReportKind) => void; labelledBy: string }) {
  const uid = useId()
  return (
    <div className="fb-kinds" role="radiogroup" aria-labelledby={labelledBy} onKeyDown={onRadioGroupKeyDown}>
      {reportKinds.map((kind) => {
        const checked = kind.id === value
        const titleId = `${uid}-${kind.id}-title`
        const statsId = `${uid}-${kind.id}-stats`
        return (
          <button
            key={kind.id}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-labelledby={titleId}
            aria-describedby={statsId}
            tabIndex={radioTabIndex(checked)}
            className={`fb-kind fb-kind--${kind.id}`}
            data-kind={kind.id}
            onClick={() => onChange(kind.id)}
          >
            <span className="fb-kind__head">
              <span className="fb-kind__icon" aria-hidden="true"><Icon name={kind.icon} size={22} /></span>
              <span id={titleId} className="fb-kind__title">{kind.label}</span>
              <span className="fb-kind__check" aria-hidden="true"><Icon name="check" size={16} /></span>
            </span>
            <span className="fb-kind__blurb">{kind.blurb}</span>
            <span id={statsId} className="fb-kind__stats">
              {kind.stats.map((stat) => (
                <span key={stat} className="fb-kind__stat">{stat}</span>
              ))}
            </span>
          </button>
        )
      })}
    </div>
  )
}
