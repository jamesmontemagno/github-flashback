import { useId } from 'react'

export interface ContributorFilterProps {
  hideBots: boolean
  onHideBotsChange: (hide: boolean) => void
}

export function ContributorFilter({ hideBots, onHideBotsChange }: ContributorFilterProps) {
  const id = useId()
  return (
    <div className="rp-contributor-filter">
      <label>
        <input type="checkbox" checked={hideBots} onChange={(e) => onHideBotsChange(e.target.checked)} aria-describedby={id} />
        Hide bots/agents from contributors
      </label>
      <p id={id}>Applies to contributor totals, share cards and video credits. Repository activity stays unchanged.</p>
    </div>
  )
}
