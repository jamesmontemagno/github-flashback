import { useEffect, useRef, useState } from 'react'
import type { SavedCopy } from './savedCopy.ts'

/** Waits for typing to settle before reading this browser's cache. */
export const SAVED_LOOKUP_DELAY_MS = 300

/**
 * The usable saved copy for whatever the form currently describes. `key` identifies the lookup (null: nothing to
 * look up); `find` runs once the key has been stable for a moment. Only the answer for the current key is returned,
 * so a slow lookup for an earlier name never shows up under a newer one.
 */
export function useSavedCopy(key: string | null, find: () => Promise<SavedCopy | null>): SavedCopy | null {
  const [found, setFound] = useState<{ key: string; saved: SavedCopy | null } | null>(null)
  const findRef = useRef(find)
  useEffect(() => {
    findRef.current = find
  })
  useEffect(() => {
    if (key === null) return
    let live = true
    const timer = setTimeout(() => {
      void findRef.current().then((saved) => {
        if (live) setFound({ key, saved })
      })
    }, SAVED_LOOKUP_DELAY_MS)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [key])
  return found && found.key === key ? found.saved : null
}
