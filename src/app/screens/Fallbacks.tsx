import { Button } from '@primer/react-brand/esm'
import type { Navigate } from '../router.ts'
import { Icon } from '../components/icons.tsx'
import { StatusPanel } from '../components/StatusPanel.tsx'

export function PageFallback() {
  return (
    <div className="wr-container wr-page-fallback" role="status" aria-live="polite">
      <span className="wr-sr-only">Loading…</span>
      <div className="wr-skeleton" style={{ height: 56, width: 'min(520px, 80%)' }} />
      <div className="wr-skeleton" style={{ height: 24, width: 'min(380px, 60%)' }} />
      <div className="wr-skeleton" style={{ height: 280 }} />
    </div>
  )
}

/** Last-resort screen when rendering throws. */
export function CrashScreen({ onReset, navigate }: { onReset: () => void; navigate: Navigate }) {
  return (
    <StatusPanel
      glyph="bang"
      eyebrow="Something broke"
      title="That one is on us."
      role="alert"
      actions={
        <>
          <Button variant="primary" onClick={onReset} leadingVisual={<Icon name="refresh" />}>
            Try again
          </Button>
          <Button variant="secondary" onClick={() => navigate({ name: 'landing' })}>
            Back to start
          </Button>
        </>
      }
    >
      <p>Part of the page hit an unexpected error. Your data never leaves your browser, so nothing is lost.</p>
    </StatusPanel>
  )
}
