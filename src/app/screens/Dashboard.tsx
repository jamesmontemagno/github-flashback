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
import { canInviteYears, YearsInvite } from '../dashboard/ExactCalendar.tsx'
import { ExactCalendarContext } from '../dashboard/exactCalendarContext.ts'
import type { ExactCalendarOffer } from '../dashboard/exactCalendarContext.ts'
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

interface DashboardProps {
  stats: WrappedStats
  /** `saved` is a copy opened from a file: it never fetches, has no Boost token UI and shows a banner. */
  mode: 'live' | 'demo' | 'saved'
  navigate: Navigate
  variant?: SampleVariant
  /** Lets the visitor opt in to the exact calendar (live lookups only). */
  exactCalendar?: ExactCalendarOffer
  /** Where a saved copy came from; used with `mode="saved"`. */
  saved?: SavedInfo
}

export function Dashboard({ stats: baseStats, mode, navigate, variant, exactCalendar, saved }: DashboardProps) {
  const stats = useBlendedStats(baseStats, mode)
  const showYears = hasYearsSection(stats)
  const inviteYears = !showYears && exactCalendar !== undefined && canInviteYears(stats)
  const isSaved = mode === 'saved'
  const hidden = [...(showYears || inviteYears ? [] : ['years']), ...(isSaved && !stats.boost ? ['boost'] : []), ...(isSaved ? ['copilot-cli'] : [])]
  return (
    <ExactCalendarContext.Provider value={exactCalendar ?? null}>
      <div className="wr-dashboard">
        {isSaved && saved && <SavedBanner stats={stats} saved={saved} navigate={navigate} />}
        <DashboardHeader stats={stats} mode={mode} navigate={navigate} variant={variant} />
        <SectionNav hidden={hidden} />
        <VideoSection stats={stats} />
        <CardsSection stats={stats} />
        <ShareSection stats={stats} />
        <BadgeSection stats={stats} />
        <Summary stats={stats} />
        {showYears ? <YearsSection stats={stats} /> : inviteYears ? <YearsInvite stats={stats} /> : null}
        <CalendarSection stats={stats} />
        <RhythmSection stats={stats} />
        <WorkSection stats={stats} />
        <VoiceSection stats={stats} />
        {isSaved ? <SavedBoostSection stats={stats} /> : <BoostSection stats={stats} mode={mode} navigate={navigate} />}
        <CopilotSection stats={stats} />
        <CopilotCliSection stats={stats} mode={mode} />
        <ArchetypeSection stats={stats} />
        <Accuracy stats={stats} />
      </div>
    </ExactCalendarContext.Provider>
  )
}
