/**
 * "Updated 5 minutes ago · Refresh". Shows how old the data on screen is (it may come from this browser's cache) and
 * lets the visitor fetch it again from GitHub. The age ticks every minute; the exact time is in the tooltip.
 */
import { useEffect, useState } from 'react'
import { formatAge, formatTimestamp } from '../fmt.ts'
import { Icon } from './icons.tsx'

interface FreshnessProps {
  /** When the data was fetched from GitHub: an ISO timestamp or epoch milliseconds. */
  fetchedAt: string | number
  /** Fetches again, skipping the saved copy. Without it only the age is shown. */
  onRefresh?: () => void
  /** Visible button text. */
  refreshLabel?: string
  /** Accessible name of the button, e.g. "Refresh these stats from GitHub". */
  refreshName?: string
  /** True while a refresh is already running. */
  busy?: boolean
  /** Added to the tooltip, e.g. each side's age on Compare. */
  detail?: string
  className?: string
}

function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(id)
  }, [intervalMs])
  return now
}

export function Freshness({ fetchedAt, onRefresh, refreshLabel = 'Refresh', refreshName, busy = false, detail, className }: FreshnessProps) {
  const now = useNow(60_000)
  const time = typeof fetchedAt === 'number' ? fetchedAt : Date.parse(fetchedAt)
  if (!Number.isFinite(time)) return null
  const exact = `Fetched from GitHub ${formatTimestamp(time)}`
  return (
    <span className={className ? `wr-fresh ${className}` : 'wr-fresh'}>
      <span className="wr-fresh__age">
        <Icon name="clock" size={14} />
        <span>
          Updated{' '}
          <time dateTime={new Date(time).toISOString()} title={detail ? `${exact}. ${detail}` : exact}>
            {formatAge(Math.max(0, now - time))}
          </time>
        </span>
      </span>
      {onRefresh && (
        <button
          type="button"
          className="wr-link-button wr-fresh__refresh"
          onClick={onRefresh}
          disabled={busy}
          aria-label={busy ? undefined : refreshName}
        >
          <Icon name="refresh" size={14} />
          {busy ? 'Refreshing…' : refreshLabel}
        </button>
      )}
    </span>
  )
}
