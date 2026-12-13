import { lazy, Suspense, useCallback, useState } from 'react'
import type { WrappedStats } from '../../stats/types.ts'
import type { SampleVariant } from '../../stats/sample.ts'
import type { Navigate } from '../router.ts'
import { BadgeSection } from '../../badge/BadgeSection.tsx'
import { BoostSection } from '../../boost/BoostSection.tsx'
import { CopilotCliSection } from '../../copilotCli/CopilotCliSection.tsx'
import { useBlendedStats } from '../../copilotCli/useBlendedStats.ts'
import { YearsSection } from '../../years/YearsSection.tsx'
import { hasYearsSection } from '../../years/model.ts'
import { Accuracy } from '../dashboard/Accuracy.tsx'
import { CalendarSection, RhythmSection } from '../dashboard/Charts.tsx'
import { ArchetypeSection, CopilotSection } from '../dashboard/CopilotArchetype.tsx'
import { DashboardHeader } from '../dashboard/Header.tsx'
import { progressChapters } from '../dashboard/chapters.ts'
import { ReportChapters } from '../dashboard/ReportChapters.tsx'
import { CardsSection, VideoSection } from '../dashboard/Panels.tsx'
import { Summary } from '../dashboard/Summary.tsx'
import { VoiceSection } from '../dashboard/Voice.tsx'
import { WorkSection } from '../dashboard/Work.tsx'
import { ErrorBoundary } from '../components/ErrorBoundary.tsx'
import { OtherFlashbacks } from '../components/OtherFlashbacks.tsx'
import '../styles/dashboard.css'
import '../styles/story.css'

import { shouldOpenTheater } from '../../video/theaterPrefs.ts'

const VideoTheater = lazy(() => import('../../video/VideoTheater.tsx'))
interface DashboardProps {
  stats: WrappedStats
  mode: 'live' | 'demo'
  navigate: Navigate
  variant?: SampleVariant
  /** Explicitly chosen from the ready screen; bypasses the legacy automatic-theater preference. */
  openVideo?: boolean
  /** ISO timestamp when the report came from a downloaded data file instead of GitHub. */
  openedFrom?: string
}

export function Dashboard({ stats: baseStats, mode, navigate, variant, openVideo, openedFrom }: DashboardProps) {
  const { stats, allowLocalUsage } = useBlendedStats(baseStats, mode)
  const showYears = hasYearsSection(stats)
  const [theater, setTheater] = useState(() => openVideo ?? (mode !== 'demo' && shouldOpenTheater()))
  const closeTheater = useCallback(() => {
    setTheater(false)
    requestAnimationFrame(() => document.getElementById('dash-title')?.focus({ preventScroll: true }))
  }, [])
  const chapters = [
    <Summary key="overview" stats={stats} />,
    <>
      {showYears && <YearsSection stats={stats} />}
      <CalendarSection stats={stats} />
      <RhythmSection stats={stats} />
    </>,
    <>
      <WorkSection stats={stats} />
      <VoiceSection stats={stats} />
      <BoostSection stats={stats} mode={mode} navigate={navigate} />
    </>,
    <>
      <CopilotSection stats={stats} />
      {allowLocalUsage && <CopilotCliSection year={stats.year} blended={stats.localCopilot !== undefined} />}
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
    <div className="wr-dashboard fb-kind-scope--profile">
      {theater && (
        <ErrorBoundary fallback={() => <p role="alert">The recap could not load. <button type="button" onClick={closeTheater}>See your stats</button></p>}>
          <Suspense fallback={null}>
            <VideoTheater stats={stats} onClose={closeTheater} />
          </Suspense>
        </ErrorBoundary>
      )}
      <DashboardHeader stats={stats} mode={mode} navigate={navigate} variant={variant}
        download={baseStats} {...(openedFrom ? { openedFrom } : {})} />
      <ReportChapters key={`${stats.username}:${stats.year}:${mode}`}
        chapters={progressChapters.map((chapter, index) => ({ ...chapter, content: chapters[index] }))} />
      <OtherFlashbacks current="profile" year={stats.year} onYearChange={(year) =>
        navigate(mode === 'demo'
          ? { name: 'demo', variant: variant ?? 'heavy', year }
          : { name: 'results', username: stats.username, year })} />
    </div>
  )
}
