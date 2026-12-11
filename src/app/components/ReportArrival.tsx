import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Button, Heading } from '@primer/react-brand/esm'
import { Icon } from './icons.tsx'
import { FlashbackTape } from './FlashbackTape.tsx'
import '../styles/status.css'
import '../styles/motion.css'

interface ReportArrivalProps {
  /** Which report is ready; exposed as `data-kind` for tests and styling hooks. The heading always reads “Your Flashback is ready.” */
  kind: 'profile' | 'repository' | 'Copilot usage' | 'AI usage'
  subject: string
  year: number
  reveal: boolean
  canPlayVideo?: boolean
  onArrive?: () => void
  children: (openVideo: boolean) => ReactNode
}

/** An explicit lookup gets one reveal; links, refreshes, and history visits go straight to the report. */
export function ReportArrival({ kind, subject, year, reveal, canPlayVideo = true, onArrive, children }: ReportArrivalProps) {
  const [phase, setPhase] = useState<'ready' | 'video' | 'stats'>(() => reveal ? 'ready' : 'stats')
  const [requested] = useState(reveal)
  const tape = kind === 'profile' ? 'profile' : kind === 'repository' ? 'repo' : 'ai'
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
    <div ref={host} className={requested && phase === 'stats' ? 'fb-arrive' : undefined}>
      {phase === 'ready' ? (
        <section className={`wr-ready wr-container fb-kind-scope--${tape}`} aria-labelledby="ready-title" data-testid="report-ready" data-kind={kind}>
          <FlashbackTape kind={tape} year={year} />
          <Heading as="h1" size="1" id="ready-title" tabIndex={-1} className="wr-h1 wr-ready__title">
            Your Flashback is <span>ready.</span>
          </Heading>
          <p className="wr-ready__subject">{subject} <span aria-hidden="true">/</span> {year}</p>
          {!canPlayVideo && <p className="wr-ready__copy">Your report is ready. Open it to explore the details.</p>}
          <div className="wr-ready__actions">
            <Button variant="primary" size="large" leadingVisual={<Icon name="play" fill="currentColor" />} onClick={() => open(canPlayVideo)}>
              Press play
            </Button>
            {canPlayVideo && <Button variant="secondary" size="large" onClick={() => open(false)}>View stats instead</Button>}
          </div>
        </section>
      ) : children(phase === 'video')}
    </div>
  )
}
