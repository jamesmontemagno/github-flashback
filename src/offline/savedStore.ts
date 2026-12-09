/**
 * Holds the Unwrapped the visitor opened from a saved file. In memory only: it is never written to the shared
 * Unwrapped cache, localStorage or anywhere else, so reloading the page drops it (the saved screen then asks
 * for the file again).
 */
import type { WrappedStats } from '../stats/types.ts'

export interface SavedCopy {
  stats: WrappedStats
  /** ISO timestamp from the file. */
  savedAt: string
  /** Name of the file the visitor picked, for the banner. */
  fileName: string
}

let current: SavedCopy | null = null

export const setSaved = (copy: SavedCopy): void => {
  current = copy
}

export const getSaved = (): SavedCopy | null => current

export const clearSaved = (): void => {
  current = null
}
