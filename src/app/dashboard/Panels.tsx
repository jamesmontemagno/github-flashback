import { lazy, Suspense } from 'react'
import type { ReactNode } from 'react'
import { Button } from '@primer/react-brand/esm'
import type { WrappedStats } from '../../stats/types.ts'
import { ErrorBoundary } from '../components/ErrorBoundary.tsx'
import { useInView } from '../hooks.ts'
import { Section } from './common.tsx'

const VideoPanel = lazy(() => import('../../video/VideoPanel.tsx'))
const CardsGallery = lazy(() => import('../../cards/CardsGallery.tsx'))
const PublicLinkPanel = lazy(() => import('../../share/PublicLinkPanel.tsx').then((m) => ({ default: m.PublicLinkPanel })))

function PanelSkeleton({ label }: { label: string }) {
  return (
    <div className="wr-card wr-panel-skeleton" role="status" aria-live="polite">
      <span className="wr-sr-only">{label}</span>
      <div className="wr-skeleton" style={{ height: 22, width: '38%' }} />
      <div className="wr-skeleton" style={{ height: 16, width: '62%' }} />
      <div className="wr-skeleton" style={{ flex: 1, minHeight: 80 }} />
    </div>
  )
}

/** Loads the panel's code only when its chapter is about to scroll into view (or straight away when `eager`). `kind` reserves the panel's real height (see story.css) so nothing jumps when it arrives. */
function Deferred({ kind, label, eager = false, children }: { kind: 'video' | 'cards'; label: string; eager?: boolean; children: ReactNode }) {
  const [ref, inView] = useInView<HTMLDivElement>({ rootMargin: '600px 0px', threshold: 0 })
  const near = eager || inView
  return (
    <div ref={ref} className={`wr-deferred wr-deferred--${kind}`}>
      {near ? (
        <ErrorBoundary
          fallback={(reset) => (
            <div className="wr-card wr-panel-error" role="alert">
              <p>This part could not load. Your stats are fine.</p>
              <Button variant="secondary" onClick={reset} >
                Try again
              </Button>
            </div>
          )}
        >
          <Suspense fallback={<PanelSkeleton label={label} />}>{children}</Suspense>
        </ErrorBoundary>
      ) : (
        <PanelSkeleton label={label} />
      )}
    </div>
  )
}

export function VideoSection({ stats }: { stats: WrappedStats }) {
  return (
    <Section
      id="video"
      eyebrow="Video"
      title="Your year as a video"
      lead="Download a short video of your stats."
    >
      <Deferred kind="video" label="Loading the video studio" eager>
        <VideoPanel stats={stats} />
      </Deferred>
    </Section>
  )
}

export function CardsSection({ stats, demo = false }: { stats: WrappedStats; demo?: boolean }) {
  return (
    <Section
      id="cards"
      title="Share your Unwrapped"
    >
      {!demo && (
        <ErrorBoundary fallback={() => null}>
          <Suspense fallback={null}>
            <PublicLinkPanel stats={stats} />
          </Suspense>
        </ErrorBoundary>
      )}
      <Deferred kind="cards" label="Loading the card gallery">
        <CardsGallery stats={stats} />
      </Deferred>
    </Section>
  )
}
