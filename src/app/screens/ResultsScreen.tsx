import { useDocumentTitle } from '../hooks.ts'
import type { Navigate } from '../router.ts'
import { useWrapped } from '../useWrapped.ts'
import { Dashboard } from './Dashboard.tsx'
import { ErrorScreen } from './ErrorScreens.tsx'
import { LoadingScreen } from './LoadingScreen.tsx'

interface ResultsScreenProps {
  username: string
  year: number
  navigate: Navigate
}

export default function ResultsScreen({ username, year, navigate }: ResultsScreenProps) {
  const { state, retry } = useWrapped(username, year)

  const title =
    state.status === 'ready'
      ? `${state.stats.profile.name?.trim() || state.stats.username}'s ${year} Unwrapped · GitHub Unwrapped`
      : state.status === 'error'
        ? null
        : `Unwrapping @${username}… · GitHub Unwrapped`
  useDocumentTitle(title)

  if (state.status === 'ready') {
    return <Dashboard stats={state.stats} mode="live" navigate={navigate} />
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
    />
  )
}
