import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Button, Heading } from '@primer/react-brand/esm'
import { Icon } from './icons.tsx'
import '../styles/status.css'

interface ReportArrivalProps {
  kind: 'profile' | 'repository'
  subject: string
  year: number
  reveal: boolean
  canPlayVideo?: boolean
  onArrive?: () => void
  children: (openVideo: boolean) => ReactNode
}

/** An explicit lookup gets one reveal; links, refreshes and history visits go straight to the report. */
export function ReportArrival({ kind, subject, year, reveal, canPlayVideo = true, onArrive, children }: ReportArrivalProps) {
  const [phase, setPhase] = useState<'ready' | 'video' | 'stats'>(() => reveal ? 'ready' : 'stats')
  const [requested] = useState(reveal)
  const host = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!requested || phase === 'video') return
    const frame = requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: 'instant' })
      host.current?.querySelector('h1')?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [phase, requested])

  const open = (video: boolean) => {
    setPhase(video ? 'video' : 'stats')
    onArrive?.()
    window.scrollTo({ top: 0, behavior: 'instant' })
  }

  return (
    <div ref={host}>
      {phase === 'ready' ? (
        <section className="wr-ready wr-container" aria-labelledby="ready-title" data-testid="report-ready">
          <div className="wr-ready__seal" aria-hidden="true"><Icon name="check" size={40} /></div>
          <p className="wr-eyebrow">The wait is over</p>
          <Heading as="h1" size="1" id="ready-title" tabIndex={-1} className="wr-h1 wr-ready__title">
            Your {kind} is <span>ready.</span>
          </Heading>
          <p className="wr-ready__subject">{subject} <span aria-hidden="true">/</span> {year}</p>
          <p className="wr-ready__copy">
            {canPlayVideo ? 'A year of building, ready to reveal. Open your video recap, then explore the numbers.' : 'Your report is ready. Open it to explore the details.'}
          </p>
          <div className="wr-ready__actions">
            <Button variant="primary" size="large" trailingVisual={<Icon name="arrow-right" />} onClick={() => open(canPlayVideo)}>
              Unwrap
            </Button>
            {canPlayVideo && <Button variant="secondary" size="large" onClick={() => open(false)}>View stats instead</Button>}
          </div>
          {canPlayVideo && <p className="wr-ready__note">You control the playback. Nothing plays until you press Play.</p>}
        </section>
      ) : children(phase === 'video')}
    </div>
  )
}
