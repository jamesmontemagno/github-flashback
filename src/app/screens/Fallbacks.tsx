import { Button } from '@primer/react-brand/esm'
import type { Navigate } from '../router.ts'
import { StatusPanel } from '../components/StatusPanel.tsx'
import { isChunkLoadError } from '../staleBuild.ts'
import { isSignInEnabled } from '../../auth/config.ts'
import { usePublicSharingEnabled } from '../../share/config.ts'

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
export function CrashScreen({ onReset, error, navigate }: { onReset: () => void; error?: Error; navigate: Navigate }) {
  // React caches a failed lazy import, so re-rendering can't fetch the new build; only a page reload can.
  const staleBuild = isChunkLoadError(error)
  const publicSharing = usePublicSharingEnabled()
  return (
    <StatusPanel
      glyph="bang"
      eyebrow="Something broke"
      title="That one is on us."
      role="alert"
      actions={
        <>
          <Button variant="primary" onClick={staleBuild ? () => window.location.reload() : onReset} >
            {staleBuild ? 'Reload' : 'Try again'}
          </Button>
          <Button variant="secondary" onClick={() => navigate({ name: 'landing' })}>
            Back to start
          </Button>
        </>
      }
    >
      <p>
        {staleBuild
          ? 'Flashback was updated while this tab was open. Reload to get the latest version.'
          : 'Part of the page hit an unexpected error.'}{' '}
        {isSignInEnabled() ? 'Your GitHub sign-in stays in this tab. ' : ''}
        {publicSharing ? 'Stats stay in your browser unless you choose to publish a public share snapshot.' : 'Your report stays in your browser.'}
      </p>
    </StatusPanel>
  )
}
