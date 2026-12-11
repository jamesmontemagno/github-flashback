import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChapterProgress } from './Header.tsx'

function alignChapter(chapter: HTMLElement, bar: HTMLElement) {
  const pinnedBottom = Number.parseFloat(getComputedStyle(bar).top) + bar.getBoundingClientRect().height
  window.scrollBy({ top: chapter.getBoundingClientRect().top - pinnedBottom, behavior: 'instant' })
}

export function ReportChapters({ chapters, id = 'report-chapters', label = 'Your GitHub Flashback story', navigationLabel = 'Your Flashback chapters' }: {
  chapters: readonly { label: string; content: ReactNode }[]
  id?: string
  label?: string
  navigationLabel?: string
}) {
  const [activeChapter, setActiveChapter] = useState(0)
  const reportRef = useRef<HTMLDivElement>(null)
  const chapterRefs = useRef<(HTMLDivElement | null)[]>([])
  const lastJump = useRef<{ index: number; scrollY: number } | null>(null)

  useEffect(() => {
    const report = reportRef.current
    const bar = report?.querySelector<HTMLElement>('.wr-chapter-progress')
    if (!report || !bar) return
    let frame = 0
    const sync = () => {
      frame = 0
      const jump = lastJump.current
      // Keep an explicit jump aligned while earlier lazy panels load, until the reader scrolls.
      if (jump && window.scrollY === jump.scrollY) {
        const chapter = chapterRefs.current[jump.index]
        if (chapter) alignChapter(chapter, bar)
        jump.scrollY = window.scrollY
      } else {
        lastJump.current = null
      }
      const readingLine = bar.getBoundingClientRect().bottom + 1
      let current = 0
      for (const [index, chapter] of chapterRefs.current.entries()) {
        if (!chapter || chapter.getBoundingClientRect().top > readingLine) break
        current = index
      }
      setActiveChapter(current)
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(sync)
    }
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    // Lazy panels and disclosures can move chapter boundaries without a scroll.
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule)
    observer?.observe(report)
    observer?.observe(bar)
    schedule()
    return () => {
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      observer?.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [chapters.length])

  const selectChapter = (index: number) => {
    const chapter = chapterRefs.current[index]
    const bar = reportRef.current?.querySelector<HTMLElement>('.wr-chapter-progress')
    if (!chapter || !bar) return
    alignChapter(chapter, bar)
    lastJump.current = { index, scrollY: window.scrollY }
    chapter.focus({ preventScroll: true })
    setActiveChapter(index)
  }

  return (
    <div className="wr-story" ref={reportRef} role="region" aria-label={label}>
      <ChapterProgress chapters={chapters} current={activeChapter} onChange={selectChapter} controls={id} label={navigationLabel} />
      {chapters.map((chapter, index) => (
        <div key={chapter.label} id={`${id}-${index}`} ref={(node) => { chapterRefs.current[index] = node }}
          tabIndex={-1} className="wr-story__chapter" role="group" aria-label={chapter.label}>
          {chapter.content}
        </div>
      ))}
    </div>
  )
}
