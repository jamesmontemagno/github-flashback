import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { TouchEvent } from 'react'
import type { WrappedStats } from '../../stats/types.ts'
import type { SampleVariant } from '../../stats/sample.ts'
import type { Navigate } from '../router.ts'
import { BadgeSection } from '../../badge/BadgeSection.tsx'
import { BoostSection } from '../../boost/BoostSection.tsx'
import { CopilotCliSection } from '../../copilotCli/CopilotCliSection.tsx'
import { useBlendedStats } from '../../copilotCli/useBlendedStats.ts'
import { hasYearsSection, YearsSection } from '../../years/YearsSection.tsx'
import { Accuracy } from '../dashboard/Accuracy.tsx'
import { CalendarSection, RhythmSection } from '../dashboard/Charts.tsx'
import { ArchetypeSection, CopilotSection } from '../dashboard/CopilotArchetype.tsx'
import { ChapterProgress, DashboardHeader, progressChapters } from '../dashboard/Header.tsx'
import { CardsSection, VideoSection } from '../dashboard/Panels.tsx'
import { Summary } from '../dashboard/Summary.tsx'
import { VoiceSection } from '../dashboard/Voice.tsx'
import { WorkSection } from '../dashboard/Work.tsx'
import { SavedBanner } from '../../offline/SavedBanner.tsx'
import type { SavedInfo } from '../../offline/SavedBanner.tsx'
import { SavedBoostSection } from '../../offline/SavedBoostSection.tsx'
import { SaveOfflineButton } from '../../offline/SaveOfflineButton.tsx'
import { ErrorBoundary } from '../components/ErrorBoundary.tsx'
import '../styles/dashboard.css'
import '../styles/story.css'

import { shouldOpenTheater } from '../../video/theaterPrefs.ts'

const VideoTheater = lazy(() => import('../../video/VideoTheater.tsx'))
interface DashboardProps {
  stats: WrappedStats
  /** `saved` is a copy opened from a file: it never fetches, has no Boost token UI and shows a banner. */
  mode: 'live' | 'demo' | 'saved'
  navigate: Navigate
  variant?: SampleVariant
  /** Where a saved copy came from; used with `mode="saved"`. */
  saved?: SavedInfo
  /** Explicitly chosen from the ready screen; bypasses the legacy automatic-theater preference. */
  openVideo?: boolean
}

export function Dashboard({ stats: baseStats, mode, navigate, variant, saved, openVideo }: DashboardProps) {
  const stats = useBlendedStats(baseStats, mode)
  const showYears = hasYearsSection(stats)
  const isSaved = mode === 'saved'
  const [theater, setTheater] = useState(() => openVideo ?? (mode !== 'demo' && shouldOpenTheater()))
  const [activeChapter, setActiveChapter] = useState(0)
  const [chapterAnnouncement, setChapterAnnouncement] = useState('')
  const touchStart = useRef<{ x: number; y: number } | null>(null)
  const slideRef = useRef<HTMLDivElement>(null)
  const jumpPending = useRef(false)
  const closeTheater = useCallback(() => {
    setTheater(false)
    requestAnimationFrame(() => document.getElementById('dash-title')?.focus({ preventScroll: true }))
  }, [])
  /** Lines the chapter's top up under the sticky chapter bar if the reader has scrolled past it. */
  const revealChapterTop = useCallback(() => {
    const slide = slideRef.current
    if (!slide) return
    const barBottom = slide.parentElement?.querySelector('.wr-chapter-progress')?.getBoundingClientRect().bottom ?? 0
    const gap = slide.getBoundingClientRect().top - barBottom
    if (gap < -1) window.scrollBy({ top: gap, behavior: 'instant' })
  }, [])
  const selectChapter = useCallback((chapter: number) => {
    if (chapter === activeChapter) {
      revealChapterTop()
      return
    }
    jumpPending.current = true
    setActiveChapter(chapter)
    setChapterAnnouncement(`${progressChapters[chapter].label}, ${chapter + 1} of ${progressChapters.length}`)
  }, [activeChapter, revealChapterTop])

  useLayoutEffect(() => {
    if (!jumpPending.current) return
    jumpPending.current = false
    revealChapterTop()
  }, [activeChapter, revealChapterTop])

  useEffect(() => {
    setActiveChapter(0)
  }, [stats.username, stats.year, mode])

  const onTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    if (event.touches.length !== 1 || (event.target instanceof Element && event.target.closest('a, button, input, select, textarea, video, [contenteditable="true"]'))) {
      touchStart.current = null
      return
    }
    touchStart.current = { x: event.touches[0].clientX, y: event.touches[0].clientY }
  }
  const onTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    const start = touchStart.current
    touchStart.current = null
    if (!start || (event.target instanceof Element && event.target.closest('a, button, input, select, textarea, video, [contenteditable="true"]'))) return
    const touch = event.changedTouches[0]
    const deltaX = touch.clientX - start.x
    const deltaY = touch.clientY - start.y
    if (Math.abs(deltaX) < 60 || Math.abs(deltaX) < Math.abs(deltaY) * 1.25) return
    selectChapter(Math.max(0, Math.min(progressChapters.length - 1, activeChapter + (deltaX < 0 ? 1 : -1))))
  }

  const chapters = [
    <Summary key="overview" stats={stats} footer={<SaveOfflineButton stats={stats} />} />,
    <>
      {showYears && <YearsSection stats={stats} />}
      <CalendarSection stats={stats} />
      <RhythmSection stats={stats} />
    </>,
    <>
      <WorkSection stats={stats} />
      <VoiceSection stats={stats} />
      {isSaved ? <SavedBoostSection stats={stats} /> : <BoostSection stats={stats} mode={mode} navigate={navigate} />}
    </>,
    <>
      <CopilotSection stats={stats} />
      <CopilotCliSection year={stats.year} blended={stats.localCopilot !== undefined} mode={mode} />
    </>,
    <>
      <ArchetypeSection stats={stats} />
      <Accuracy stats={stats} />
    </>,
    <VideoSection key="video" stats={stats} />,
    <>
      <CardsSection stats={stats} demo={mode === 'demo'} />
      <BadgeSection stats={stats} />
    </>,
  ]

  return (
    <div className="wr-dashboard">
      {theater && (
        <ErrorBoundary fallback={() => <p role="alert">The recap could not load. <button type="button" onClick={closeTheater}>See your stats</button></p>}>
          <Suspense fallback={null}>
            <VideoTheater stats={stats} onClose={closeTheater} />
          </Suspense>
        </ErrorBoundary>
      )}
      {isSaved && saved && <SavedBanner stats={stats} saved={saved} navigate={navigate} />}
      <DashboardHeader stats={stats} mode={mode} navigate={navigate} variant={variant} />
      <div className="wr-story" role="region" aria-roledescription="carousel" aria-label="Your GitHub Unwrapped story">
        <ChapterProgress current={activeChapter} onChange={selectChapter} />
        <p className="wr-sr-only" aria-live="polite" aria-atomic="true">{chapterAnnouncement}</p>
        <div
          id="wrapped-carousel-slide"
          ref={slideRef}
          className="wr-story__slide"
          role="group"
          aria-roledescription="slide"
          aria-label={`${progressChapters[activeChapter].label}, ${activeChapter + 1} of ${progressChapters.length}`}
          onTouchStartCapture={onTouchStart}
          onTouchEndCapture={onTouchEnd}
        >
          {chapters[activeChapter]}
        </div>
      </div>
    </div>
  )
}
