import { Button } from '@primer/react-brand/esm'
import { useCallback, useLayoutEffect, useRef, useState, type ReactNode, type TouchEvent } from 'react'
import { Icon } from '../components/icons.tsx'
import { ChapterProgress } from './Header.tsx'
import '../styles/motion.css'

export function ChapterCarousel({ chapters, id = 'wrapped-carousel-slide', label = 'Your GitHub Flashback story', navigationLabel = 'Your Flashback chapters' }: {
  chapters: readonly { label: string; content: ReactNode }[]
  id?: string
  label?: string
  navigationLabel?: string
}) {
  const [activeChapter, setActiveChapter] = useState(0)
  const [seek, setSeek] = useState<'back' | 'forward'>()
  const [announcement, setAnnouncement] = useState('')
  const touchStart = useRef<{ x: number; y: number } | null>(null)
  const slideRef = useRef<HTMLDivElement>(null)
  const jumpPending = useRef<'scroll' | 'focus' | null>(null)
  const nextIndex = (activeChapter + 1) % chapters.length
  const backToStart = nextIndex === 0
  const revealChapterTop = useCallback(() => {
    const slide = slideRef.current
    const bar = slide?.parentElement?.querySelector('.wr-chapter-progress')
    if (!slide || !bar) return
    const { bottom, height } = bar.getBoundingClientRect()
    // A shorter chapter can push the sticky bar above its pinned position.
    const pinnedBottom = Number.parseFloat(getComputedStyle(bar).top) + height
    const gap = slide.getBoundingClientRect().top - Math.max(bottom, pinnedBottom)
    if (gap < -1) window.scrollBy({ top: gap, behavior: 'instant' })
  }, [])
  const selectChapter = useCallback((chapter: number, focusSlide = false) => {
    if (chapter === activeChapter) {
      revealChapterTop()
      return
    }
    jumpPending.current = focusSlide ? 'focus' : 'scroll'
    setSeek(chapter < activeChapter ? 'back' : 'forward')
    setActiveChapter(chapter)
    setAnnouncement(focusSlide ? '' : `${chapters[chapter].label}, ${chapter + 1} of ${chapters.length}`)
  }, [activeChapter, chapters, revealChapterTop])

  useLayoutEffect(() => {
    const jump = jumpPending.current
    if (!jump) return
    jumpPending.current = null
    revealChapterTop()
    if (jump === 'focus') slideRef.current?.focus({ preventScroll: true })
  }, [activeChapter, revealChapterTop])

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
    selectChapter(Math.max(0, Math.min(chapters.length - 1, activeChapter + (deltaX < 0 ? 1 : -1))))
  }

  return (
    <div className="wr-story" role="region" aria-roledescription="carousel" aria-label={label}>
      <ChapterProgress chapters={chapters} current={activeChapter} onChange={selectChapter} controls={id} label={navigationLabel} />
      <p className="wr-sr-only" aria-live="polite" aria-atomic="true">{announcement}</p>
      <div id={id} key={activeChapter} ref={slideRef} tabIndex={-1} className="wr-story__slide" data-seek={seek} role="group" aria-roledescription="slide"
        aria-label={`${chapters[activeChapter].label}, ${activeChapter + 1} of ${chapters.length}`}
        onTouchStartCapture={onTouchStart} onTouchEndCapture={onTouchEnd}>
        {chapters[activeChapter].content}
        {chapters.length > 1 && (
          <div className="wr-container wr-story__next">
            <Button type="button" variant="primary" size="medium"
              leadingVisual={backToStart ? <Icon name="arrow-left" /> : undefined}
              trailingVisual={backToStart ? undefined : <Icon name="arrow-right" />}
              onClick={() => selectChapter(nextIndex, true)}>
              {backToStart ? 'Back to ' : 'Next: '}{chapters[nextIndex].label}
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
