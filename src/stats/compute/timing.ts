/** "When do you commit?" — derived from the author-local hour of sampled commits. */
import type { RawCommit } from '../../data/types.ts'
import type { TimingStats } from '../types.ts'

const LOCAL_HOUR = /^\d{4}-\d{2}-\d{2}[T ](\d{2})/

/**
 * Local hour of day (0-23) of the commit author, read straight from characters 11-13 of the ISO string.
 * The author's UTC offset is deliberately ignored: "11pm for the author" must stay 11pm for every viewer.
 */
export function localAuthorHour(authoredAt: string): number | null {
  const m = LOCAL_HOUR.exec(authoredAt)
  if (!m) return null
  const hour = Number(m[1])
  return hour >= 0 && hour <= 23 ? hour : null
}

export const MIN_CHRONOTYPE_SAMPLE = 20
export const CHRONOTYPE_THRESHOLD = 0.25

const isNightHour = (h: number): boolean => h >= 22 || h <= 4
const isMorningHour = (h: number): boolean => h >= 5 && h <= 8

export function computeTiming(commits: readonly RawCommit[]): TimingStats {
  const hourly = new Array<number>(24).fill(0)
  for (const commit of commits) {
    const hour = localAuthorHour(commit.authoredAt)
    if (hour !== null) hourly[hour] = (hourly[hour] as number) + 1
  }
  const sampleSize = hourly.reduce((a, b) => a + b, 0)

  let peakHour: number | null = null
  let peak = 0
  let night = 0
  let morning = 0
  for (let h = 0; h < 24; h++) {
    const n = hourly[h] as number
    if (n > peak) {
      peak = n
      peakHour = h
    }
    if (isNightHour(h)) night += n
    if (isMorningHour(h)) morning += n
  }

  const nightShare = sampleSize > 0 ? night / sampleSize : 0
  const morningShare = sampleSize > 0 ? morning / sampleSize : 0

  let chronotype: TimingStats['chronotype'] = 'daytime'
  if (sampleSize < MIN_CHRONOTYPE_SAMPLE) chronotype = 'unknown'
  else if (nightShare >= CHRONOTYPE_THRESHOLD && nightShare > morningShare) chronotype = 'night-owl'
  else if (morningShare >= CHRONOTYPE_THRESHOLD && morningShare > nightShare) chronotype = 'early-bird'

  return { hourly, sampleSize, peakHour, nightShare, morningShare, chronotype }
}
