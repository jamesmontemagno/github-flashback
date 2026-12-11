import { useEffect, useState, useSyncExternalStore } from 'react'
import { getActivityCounts, loadActivityCounts, subscribeActivityCounts } from './activityApi.ts'

export function useActivityCounts() {
  const counts = useSyncExternalStore(subscribeActivityCounts, getActivityCounts, () => null)
  const [unavailable, setUnavailable] = useState(false)
  useEffect(() => {
    let active = true
    void loadActivityCounts().then((result) => {
      if (active && !result) setUnavailable(true)
    })
    return () => { active = false }
  }, [])
  return { counts, loading: !counts && !unavailable }
}
