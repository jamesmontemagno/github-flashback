import { useSyncExternalStore } from 'react'
import { getPublishProgress, subscribePublishProgress } from './publicShareApi.ts'
import './PublishProgress.css'

/** Live step label and bar while a public-only copy is collected and published; renders nothing otherwise. */
export function PublishProgress({ className }: { className?: string }) {
  const progress = useSyncExternalStore(subscribePublishProgress, getPublishProgress, getPublishProgress)
  if (!progress) return null
  const pct = Math.max(4, Math.min(100, Math.round((progress.done / Math.max(1, progress.total)) * 100)))
  return (
    <div className={`pub-progress${className ? ` ${className}` : ''}`} role="status" aria-live="polite" data-testid="publish-progress">
      <div className="pub-progress__row">
        <span className="pub-progress__label">{progress.label}</span>
        <span className="pub-progress__pct">{pct}%</span>
      </div>
      <div
        className="pub-progress__track"
        role="progressbar"
        aria-label="Publishing progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <span style={{ transform: `scaleX(${pct / 100})` }} />
      </div>
    </div>
  )
}
