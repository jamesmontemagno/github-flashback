import type { WrappedStats } from '../../stats/types.ts'
import type { SampleVariant } from '../../stats/sample.ts'
import type { Navigate } from '../router.ts'
import { BadgeSection } from '../../badge/BadgeSection.tsx'
import { BoostSection } from '../../boost/BoostSection.tsx'
import { CopilotCliSection } from '../../copilotCli/CopilotCliSection.tsx'
import { hasYearsSection, YearsSection } from '../../years/YearsSection.tsx'
import { Accuracy } from '../dashboard/Accuracy.tsx'
import { CalendarSection, RhythmSection } from '../dashboard/Charts.tsx'
import { ArchetypeSection, CopilotSection } from '../dashboard/CopilotArchetype.tsx'
import { DashboardHeader, SectionNav } from '../dashboard/Header.tsx'
import { CardsSection, ShareSection, VideoSection } from '../dashboard/Panels.tsx'
import { Summary } from '../dashboard/Summary.tsx'
import { VoiceSection } from '../dashboard/Voice.tsx'
import { WorkSection } from '../dashboard/Work.tsx'
import '../styles/dashboard.css'
import '../styles/story.css'

interface DashboardProps {
  stats: WrappedStats
  mode: 'live' | 'demo'
  navigate: Navigate
  variant?: SampleVariant
}

export function Dashboard({ stats, mode, navigate, variant }: DashboardProps) {
  const showYears = hasYearsSection(stats)
  return (
    <div className="wr-dashboard">
      <DashboardHeader stats={stats} mode={mode} navigate={navigate} variant={variant} />
      <SectionNav hidden={showYears ? [] : ['years']} />
      <VideoSection stats={stats} />
      <CardsSection stats={stats} />
      <ShareSection stats={stats} />
      <BadgeSection stats={stats} />
      <Summary stats={stats} />
      {showYears && <YearsSection stats={stats} />}
      <CalendarSection stats={stats} />
      <RhythmSection stats={stats} />
      <WorkSection stats={stats} />
      <VoiceSection stats={stats} />
      <BoostSection stats={stats} mode={mode} navigate={navigate} />
      <CopilotSection stats={stats} />
      <CopilotCliSection stats={stats} />
      <ArchetypeSection stats={stats} />
      <Accuracy stats={stats} />
    </div>
  )
}
