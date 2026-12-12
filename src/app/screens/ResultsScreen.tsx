import { useState } from 'react'
import { useDocumentTitle } from '../hooks.ts'
import { ReportArrival } from '../components/ReportArrival.tsx'
import type { Navigate } from '../router.ts'
import { useWrapped } from '../useWrapped.ts'
import { getOpenedProfile } from '../../profileFile/openedStore.ts'
import { Dashboard } from './Dashboard.tsx'
import { ErrorScreen } from './ErrorScreens.tsx'
import { LoadingScreen } from './LoadingScreen.tsx'

interface ResultsScreenProps {
  username: string
  year: number
  navigate: Navigate
  reveal?: boolean
  onArrive?: () => void
}

export default function ResultsScreen({ username, year, navigate, reveal = false, onArrive }: ResultsScreenProps) {
  // A data file the visitor opened stands in for GitHub; the route key remounts this screen for every profile and year.
  const [opened] = useState(() => getOpenedProfile(username, year))
  const { state, retry, skip } = useWrapped(opened ? null : username, year)
  const stats = opened?.stats ?? (state.status === 'ready' ? state.stats : null)

  const title = stats
    ? `${stats.profile.name?.trim() || stats.username}'s ${year} Flashback · GitHub Flashback`
    : state.status === 'error'
      ? null
      : `Rewinding @${username}… · GitHub Flashback`
  useDocumentTitle(title)

  if (stats) {
    return (
      <ReportArrival kind="profile" subject={`@${stats.username}`} year={year} reveal={reveal} onArrive={onArrive}>
        {(openVideo) => (
          <Dashboard stats={stats} mode="live" navigate={navigate} openVideo={openVideo}
            {...(opened ? { openedFrom: opened.savedAt } : {})} />
        )}
      </ReportArrival>
    )
  }
  if (state.status === 'error') {
    return <ErrorScreen error={state.error} username={username} year={year} navigate={navigate} onRetry={retry} />
  }
  return (
    <LoadingScreen
      username={username}
      year={year}
      progress={state.status === 'loading' ? state.progress : null}
      onCancel={() => navigate({ name: 'landing' })}
      onSkip={skip}
    />
  )
}
