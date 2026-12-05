import { lazy, Suspense, useCallback, useState } from 'react'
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
import { DashboardHeader, SectionNav } from '../dashboard/Header.tsx'
import { CardsSection, ShareSection, VideoSection } from '../dashboard/Panels.tsx'
import { Summary } from '../dashboard/Summary.tsx'
import { VoiceSection } from '../dashboard/Voice.tsx'
import { WorkSection } from '../dashboard/Work.tsx'
import { SavedBanner } from '../../offline/SavedBanner.tsx'
import type { SavedInfo } from '../../offline/SavedBanner.tsx'
import { SavedBoostSection } from '../../offline/SavedBoostSection.tsx'
import '../styles/dashboard.css'
import '../styles/story.css'

const VideoTheater = lazy(() => import('../../video/VideoTheater.tsx'))
const theaterKeyPrefix = 'wrapped:theater:'

/** Opens the full-screen video once per report per tab; skipped for reduced motion and automated browsers. */
function shouldOpenTheater(key: string): boolean {
  if (typeof window === 'undefined') return false
  try {
    if (window.localStorage.getItem('wrapped:theater') === 'off') return false
    if (window.localStorage.getItem('wrapped:theater') !== 'on') {
      if (navigator.webdriver) return false
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false
    }
    return window.sessionStorage.getItem(key) === null
  } catch {
    return false
  }
}

function markTheaterSeen(key: string): void {
  try {
    window.sessionStorage.setItem(key, '1')
  } catch {
    // storage unavailable: it simply reopens next time
  }
}

interface DashboardProps {
  stats: WrappedStats
  /** `saved` is a copy opened from a file: it never fetches, has no Boost token UI and shows a banner. */
  mode: 'live' | 'demo' | 'saved'
  navigate: Navigate
  variant?: SampleVariant
  /** Where a saved copy came from; used with `mode="saved"`. */
  saved?: SavedInfo
  /** Live mode: fetch the stats again from GitHub, skipping the copy saved in this browser. */
  onRefresh?: () => void
}

export function Dashboard({ stats: baseStats, mode, navigate, variant, saved, onRefresh }: DashboardProps) {
  const stats = useBlendedStats(baseStats, mode)
  const showYears = hasYearsSection(stats)
  const isSaved = mode === 'saved'
  const hidden = [
    ...(showYears ? [] : ['years']),
    ...(isSaved && !stats.boost ? ['boost'] : []),
    ...(isSaved ? ['copilot-cli'] : []),
  ]
  const theaterKey = `${theaterKeyPrefix}${mode}:${stats.username}:${stats.year}`
  const [theater, setTheater] = useState(() => shouldOpenTheater(theaterKey))
  const closeTheater = useCallback(() => {
    markTheaterSeen(theaterKey)
    setTheater(false)
  }, [theaterKey])
  return (
    <div className="wr-dashboard">
      {theater && (
        <Suspense fallback={null}>
          <VideoTheater stats={stats} onClose={closeTheater} />
        </Suspense>
      )}
      {isSaved && saved && <SavedBanner stats={stats} saved={saved} navigate={navigate} />}
      <DashboardHeader stats={stats} mode={mode} navigate={navigate} variant={variant} onRefresh={onRefresh} />
      <SectionNav hidden={hidden} />
      <Summary stats={stats} />
      <VideoSection stats={stats} />
      <CardsSection stats={stats} />
      <ShareSection stats={stats} />
      <BadgeSection stats={stats} />
      {showYears && <YearsSection stats={stats} />}
      <CalendarSection stats={stats} />
      <RhythmSection stats={stats} />
      <WorkSection stats={stats} />
      <VoiceSection stats={stats} />
      {isSaved ? <SavedBoostSection stats={stats} /> : <BoostSection stats={stats} mode={mode} navigate={navigate} />}
      <CopilotSection stats={stats} />
      <CopilotCliSection year={stats.year} blended={stats.localCopilot !== undefined} mode={mode} />
      <ArchetypeSection stats={stats} />
      <Accuracy stats={stats} />
    </div>
  )
}
