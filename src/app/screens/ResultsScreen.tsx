import { useDocumentTitle } from '../hooks.ts'
import { ReportArrival } from '../components/ReportArrival.tsx'
import type { Navigate } from '../router.ts'
import { useWrapped } from '../useWrapped.ts'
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
  const { state, retry, skip } = useWrapped(username, year)

  const title =
    state.status === 'ready'
      ? `${state.stats.profile.name?.trim() || state.stats.username}'s ${year} Flashback · GitHub Flashback`
      : state.status === 'error'
        ? null
        : `Rewinding @${username}… · GitHub Flashback`
  useDocumentTitle(title)

  if (state.status === 'ready') {
    return (
      <ReportArrival kind="profile" subject={`@${state.stats.username}`} year={year} reveal={reveal} onArrive={onArrive}>
        {(openVideo) => <Dashboard stats={state.stats} mode="live" navigate={navigate} openVideo={openVideo} />}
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
