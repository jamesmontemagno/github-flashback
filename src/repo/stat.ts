import type { Provenance } from '../stats/types.ts'
import type { RepoStat } from './types.ts'

export const UNAVAILABLE_NOTE = "GitHub didn't have this ready (it hit a limit or is restricted), so it is left out"

const make = <T>(provenance: Provenance, value: T, note: string | undefined, atLeast?: boolean): RepoStat<T> => ({
  value,
  provenance,
  ...(note ? { note } : {}),
  ...(atLeast ? { atLeast: true } : {}),
})

export const exact = <T>(value: T, note?: string): RepoStat<T> => make('exact', value, note)
export const sampled = <T>(value: T, note?: string): RepoStat<T> => make('sampled', value, note)
export const estimated = <T>(value: T, note?: string): RepoStat<T> => make('estimated', value, note)
export const unavailable = <T>(value: T, note: string = UNAVAILABLE_NOTE): RepoStat<T> => make('unavailable', value, note)
/** A lower bound: "at least `value`". */
export const atLeast = <T>(value: T, note?: string): RepoStat<T> => make('sampled', value, note, true)

export const median = (values: number[]): number | null => {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2
}
