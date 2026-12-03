import { useMemo } from 'react'
import { useDocumentTitle } from '../hooks.ts'
import type { Navigate } from '../router.ts'
import { requestExactCalendar, useExactCalendarRequest } from '../exactCalendar.ts'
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
  const exactRequested = useExactCalendarRequest(username, year)
  const exactCalendar = useMemo(
    () => ({ requested: exactRequested, request: () => requestExactCalendar(username, year) }),
    [exactRequested, username, year],
  )

  const title =
    state.status === 'ready'
      ? `${state.stats.profile.name?.trim() || state.stats.username}'s ${year} Wrapped · GitHub Wrapped`
      : state.status === 'error'
        ? null
        : `Wrapping @${username}… · GitHub Wrapped`
  useDocumentTitle(title)

  if (state.status === 'ready') {
    return <Dashboard stats={state.stats} mode="live" navigate={navigate} exactCalendar={exactCalendar} />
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
