import { useEffect, useSyncExternalStore } from 'react'
import { getActivityCounts, loadActivityCounts, subscribeActivityCounts, type ActivityCounts } from './activityApi.ts'

/** Public community counters; readable without signing in, null until (or unless) the broker answers. */
export function useActivityCounts(): ActivityCounts | null {
  const counts = useSyncExternalStore(subscribeActivityCounts, getActivityCounts, () => null)
  useEffect(() => {
    void loadActivityCounts()
  }, [])
  return counts
}
