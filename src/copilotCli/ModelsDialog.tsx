import { useEffect, useId, useRef } from 'react'
import { Icon } from '../app/components/icons.tsx'
import { trapDialogTabKeyDown } from '../app/dialogKeys.ts'
import { formatCompact, formatInt, formatPercent, plural } from '../app/fmt.ts'
import type { ModelRow } from './derive.ts'

/** Every model the export saw, with calls, tokens, and premium requests. Mount it to open; onClose unmounts it. */
export function ModelsDialog({ rows, onClose }: { rows: readonly ModelRow[]; onClose: () => void }) {
  const id = useId()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const showPremium = rows.some((r) => r.premiumRequests > 0)
  const showTokens = rows.some((r) => r.tokens > 0)
  const totalCalls = rows.reduce((sum, r) => sum + r.requests, 0)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const overflow = document.body.style.overflow
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (typeof dialog.showModal === 'function') dialog.showModal()
    else dialog.setAttribute('open', '')
    document.body.style.overflow = 'hidden'
    titleRef.current?.focus({ preventScroll: true })
    return () => {
      if (dialog.open) dialog.close()
      document.body.style.overflow = overflow
      opener?.focus({ preventScroll: true })
    }
  }, [])

  return (
    <dialog
      ref={dialogRef}
      className="wr-cli-models"
      aria-labelledby={`${id}-title`}
      onKeyDown={trapDialogTabKeyDown}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        // A click on the backdrop lands on the dialog element itself.
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="wr-cli-models__head">
        <div>
          <h2 id={`${id}-title`} ref={titleRef} tabIndex={-1}>
            All your models
          </h2>
          <p className="wr-muted">
            {formatInt(rows.length)} {plural(rows.length, 'model')} · {formatInt(totalCalls)} model {plural(totalCalls, 'call')}
          </p>
        </div>
        <button type="button" className="wr-cli-models__close" aria-label="Close" onClick={onClose}>
          <Icon name="x" size={20} />
        </button>
      </div>
      <div className="wr-cli-models__body">
        <table className="wr-cli-models__table">
          <thead>
            <tr>
              <th scope="col">Model</th>
              <th scope="col">Share</th>
              <th scope="col">Calls</th>
              {showTokens && <th scope="col">Tokens</th>}
              {showPremium && <th scope="col">Premium</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.name}>
                <th scope="row">
                  <div className="wr-cli-models__model">
                    <span className="wr-cli-models__rank" aria-hidden="true">
                      {i + 1}
                    </span>
                    <span className="wr-cli-models__name">
                      {r.name}
                      <span className="wr-bar" aria-hidden="true">
                        <i style={{ width: `${Math.max(2, r.fraction * 100)}%` }} />
                      </span>
                    </span>
                  </div>
                </th>
                <td>{formatPercent(r.fraction)}</td>
                <td>{formatInt(r.requests)}</td>
                {showTokens && <td title={formatInt(r.tokens)}>{formatCompact(r.tokens)}</td>}
                {showPremium && <td>{formatInt(Math.round(r.premiumRequests))}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </dialog>
  )
}
